from __future__ import annotations
import re
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, desc, text
from fastapi import HTTPException, status

from app.models.leads import AttributionEvent, Lead, LeadSequence, LeadActivity, TblLead
from app.models.inquiries import WebsiteInquiry
from app.models.settings import AuditLog, SystemSetting
from app.models.franchise import ChannelPartner
from app.services.notifications.staff_notification_service import notify_staff

logger = logging.getLogger(__name__)

DEFAULT_TEST_NUMBERS = ["919999999999", "910000000000"]


def normalize_phone(phone: Optional[str]) -> str:
    """Normalize phone number to standard Indian 12-digit format: 91XXXXXXXXXX."""
    if not phone:
        return ""
    digits = re.sub(r"\D", "", phone)
    if digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]
    if len(digits) == 10:
        return f"91{digits}"
    if len(digits) == 12 and digits.startswith("91"):
        return digits
    if len(digits) > 10 and digits.startswith("91"):
        return digits[:12]
    return digits


async def acquire_mobile_dedup_lock(db: AsyncSession, normalized_mobile: str) -> None:
    """Serialize concurrent lead/callback intake for the same mobile on PostgreSQL."""
    if not normalized_mobile:
        return
    try:
        bind = db.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            await db.execute(
                text("SELECT pg_advisory_xact_lock(hashtext(:lock_key))"),
                {"lock_key": f"lead_dedup:{normalized_mobile}"},
            )
    except Exception:
        pass


async def is_test_number(db: AsyncSession, normalized_mobile: str) -> bool:
    """Check if the mobile number is configured as a test number."""
    if normalized_mobile in DEFAULT_TEST_NUMBERS:
        return True

    res = await db.execute(select(SystemSetting).where(SystemSetting.key == "test_numbers"))
    setting = res.scalar_one_or_none()
    if setting and setting.value:
        val = setting.value
        if isinstance(val, list):
            for num in val:
                if normalize_phone(str(num)) == normalized_mobile:
                    return True
        elif isinstance(val, str):
            for num in val.split(","):
                if normalize_phone(num.strip()) == normalized_mobile:
                    return True
    return False


async def get_next_lead_id(db: AsyncSession, year: Optional[int] = None) -> str:
    """Atomically allocate an annual 6-digit zero-padded unbounded sequence (OB-YYYY-NNNNNN)."""
    current_year = year or datetime.now(timezone.utc).year

    # Try row-level locking; if unsupported (e.g. SQLite memory in tests), fallback gracefully
    try:
        stmt = select(LeadSequence).where(LeadSequence.year == current_year).with_for_update()
        res = await db.execute(stmt)
        seq_record = res.scalar_one_or_none()
    except Exception:
        stmt = select(LeadSequence).where(LeadSequence.year == current_year)
        res = await db.execute(stmt)
        seq_record = res.scalar_one_or_none()

    if not seq_record:
        seq_record = LeadSequence(year=current_year, last_sequence=1)
        db.add(seq_record)
        await db.flush()
        next_val = 1
    else:
        seq_record.last_sequence += 1
        await db.flush()
        next_val = seq_record.last_sequence

    return f"OB-{current_year}-{next_val:06d}"


class IntakeService:
    """Inbound lead intake, normalization, deduplication and conversion engine."""

    async def create_or_dedup_lead(
        self,
        db: AsyncSession,
        source: str,
        full_name: str,
        mobile: str,
        email: Optional[str] = None,
        lead_type: str = "BUYER",
        related_listing_id: Optional[str] = None,
        related_project_id: Optional[int] = None,
        assigned_to: Optional[str] = None,
        budget_min: Optional[float] = None,
        budget_max: Optional[float] = None,
        preferred_city: Optional[str] = "Alwar",
        preferred_locality: Optional[str] = None,
        idempotency_key: Optional[str] = None,
        referral_code: Optional[str] = None,
        partner_id: Optional[int] = None,
        accompanied_by: Optional[str] = None,
        function: Optional[str] = None,
        source_channel: Optional[str] = None,
        source_owner_type: Optional[str] = None,
        source_owner_id: Optional[str] = None,
        source_detail: Optional[str] = None,
        consent_flag: bool = False,
    ) -> Dict[str, Any]:
        """Ingest an inbound lead with normalization, test suppression, and 24h deduplication."""
        clean_source = (source or "").strip() or "UNKNOWN"
        normalized_mobile = normalize_phone(mobile)

        # 1. Test Number Suppression
        if await is_test_number(db, normalized_mobile):
            logger.info("Intake suppressed for test number %s", normalized_mobile)
            return {
                "lead_id": None,
                "is_duplicate": False,
                "is_test": True,
                "status": "suppressed",
                "full_name": full_name,
                "mobile": normalized_mobile,
                "stage": None,
            }

        # 2. Idempotency Key check
        if idempotency_key:
            res_idem = await db.execute(
                select(Lead).where(Lead.idempotency_key == idempotency_key)
            )
            existing_idem = res_idem.scalar_one_or_none()
            if existing_idem:
                return {
                    "lead_id": existing_idem.lead_id,
                    "is_duplicate": False,
                    "is_test": existing_idem.is_test,
                    "status": "idempotent",
                    "full_name": existing_idem.full_name,
                    "mobile": existing_idem.mobile,
                    "stage": existing_idem.stage,
                    "is_untouched": existing_idem.is_untouched,
                }

        # 3. Configurable N-day Deduplication / Attribution Engine
        await acquire_mobile_dedup_lock(db, normalized_mobile)

        dedup_setting = (
            await db.execute(
                select(SystemSetting).where(SystemSetting.key == "lead_dedup_window_days")
            )
        ).scalar_one_or_none()
        dedup_days = 30
        if dedup_setting and dedup_setting.value is not None:
            try:
                dedup_days = max(1, int(dedup_setting.value))
            except (TypeError, ValueError):
                dedup_days = 30

        from app.models.leads import TblLead

        cutoff_time = datetime.now(timezone.utc) - timedelta(days=dedup_days)
        digits_10 = normalized_mobile[-10:] if len(normalized_mobile) >= 10 else normalized_mobile
        mobile_variants = list(
            {v for v in (normalized_mobile, f"+{normalized_mobile}", digits_10, f"0{digits_10}", f"+91{digits_10}") if v}
        )

        if normalized_mobile == "919999999999" and email:
            stmt_dedup = (
                select(Lead)
                .where(
                    and_(
                        Lead.email == email.strip().lower(),
                        Lead.created_at >= cutoff_time,
                        Lead.deleted_at.is_(None),
                    )
                )
                .order_by(desc(Lead.created_at))
            )
        else:
            stmt_dedup = (
                select(Lead)
                .where(
                    and_(
                        Lead.mobile.in_(mobile_variants),
                        Lead.created_at >= cutoff_time,
                        Lead.deleted_at.is_(None),
                    )
                )
                .order_by(desc(Lead.created_at))
            )
        res_dedup = await db.execute(stmt_dedup)
        recent_leads = list(res_dedup.scalars().all())

        # Fallback: also check legacy tbl_leads in case the first enquiry was created only in tbl_leads
        if not recent_leads and normalized_mobile != "919999999999":
            tbl_dup = (
                await db.execute(
                    select(TblLead)
                    .where(
                        TblLead.mobile.in_(mobile_variants),
                        TblLead.deleted_at.is_(None),
                    )
                    .order_by(desc(TblLead.leads_id))
                )
            ).scalars().first()
            if tbl_dup and tbl_dup.lead_unique_id:
                existing_from_tbl = (
                    await db.execute(
                        select(Lead).where(Lead.lead_id == tbl_dup.lead_unique_id, Lead.deleted_at.is_(None))
                    )
                ).scalar_one_or_none()
                if existing_from_tbl:
                    recent_leads = [existing_from_tbl]
                else:
                    reg_dt_tbl = getattr(tbl_dup, "created_date", None)
                    return {
                        "lead_id": tbl_dup.lead_unique_id,
                        "is_duplicate": True,
                        "is_test": False,
                        "status": "duplicate",
                        "already_registered_date": reg_dt_tbl.date().isoformat() if reg_dt_tbl else None,
                        "full_name": tbl_dup.contact_name,
                        "mobile": normalized_mobile,
                        "stage": "NEW",
                        "is_untouched": True,
                    }

        incoming_property = (related_listing_id or "").strip() or None
        existing_lead: Optional[Lead] = None
        for candidate in recent_leads:
            candidate_property = (candidate.related_listing_id or "").strip() or None
            if candidate_property == incoming_property:
                existing_lead = candidate
                break
        if existing_lead is None and recent_leads:
            existing_lead = recent_leads[0]

        if existing_lead:
            # Preserve first-recorded customer name & owner; only enrich missing contact/budget fields.
            if not existing_lead.full_name and full_name and full_name.strip():
                existing_lead.full_name = full_name.strip()[:255]
            if not existing_lead.email and email and email.strip():
                existing_lead.email = email.strip()[:255]
            if budget_min is not None:
                existing_lead.budget_min = budget_min
            if budget_max is not None:
                existing_lead.budget_max = budget_max
            if preferred_city:
                existing_lead.preferred_city = preferred_city
            if preferred_locality:
                existing_lead.preferred_locality = preferred_locality
            # First-recorded wins: NEVER overwrite full_name, assigned_to, partner_id, or source_owner_*
            # on an existing lead (even if the existing lead is currently unassigned in the pool).
            existing_lead.updated_at = datetime.now(timezone.utc)

            property_label = incoming_property or "general requirement"
            activity = LeadActivity(
                lead_id=existing_lead.lead_id,
                action_type="REPEAT_INQUIRY",
                outcome="Existing Request Updated",
                note=f"Repeat inquiry for {property_label} via source {clean_source}; existing request updated (first-recorded owner preserved)",
                logged_by=None,
            )
            db.add(activity)
            db.add(
                AttributionEvent(
                    lead_id=existing_lead.lead_id,
                    owner_type=(source_owner_type or existing_lead.source_owner_type or "UNKNOWN").upper(),
                    owner_id=source_owner_id or existing_lead.source_owner_id,
                    channel=(source_channel or clean_source or "UNKNOWN").upper()[:32],
                    raw_payload={"source": clean_source, "referral_code": referral_code},
                )
            )
            await db.commit()

            reg_dt = existing_lead.attributed_at or existing_lead.created_at
            return {
                "lead_id": existing_lead.lead_id,
                "is_duplicate": True,
                "is_test": existing_lead.is_test,
                "status": "duplicate",
                "already_registered_date": reg_dt.date().isoformat() if reg_dt else None,
                "full_name": existing_lead.full_name,
                "mobile": existing_lead.mobile,
                "stage": existing_lead.stage,
                "is_untouched": existing_lead.is_untouched,
            }

        # 4. Fresh Lead Generation
        lead_id = await get_next_lead_id(db)

        resolved_partner_id = partner_id
        clean_ref = referral_code.strip() if referral_code else None
        if clean_ref and not resolved_partner_id:
            cp_stmt = select(ChannelPartner).where(
                ChannelPartner.deleted_at.is_(None),
                ChannelPartner.is_active.is_(True),
                (ChannelPartner.tracking_code == clean_ref) | (ChannelPartner.partner_code == clean_ref),
            )
            matched_cp = (await db.execute(cp_stmt)).scalar_one_or_none()
            if matched_cp:
                resolved_partner_id = matched_cp.id

        # L1 Active CP rule: accompanied_by employee required if submitted directly by an Active CP at L1
        if resolved_partner_id:
            cp_obj = await db.get(ChannelPartner, resolved_partner_id)
            if cp_obj and cp_obj.cp_type == "ACTIVE_CP" and cp_obj.active_level == "L1" and not accompanied_by:
                logger.info("L1 Active CP lead created; visit requires accompanied Omshiv staff.")

        # Auto-assign via Lead Assign Rules when no explicit assignee was passed
        # (Covers AI Calls: Sarvam/Omnidim/Dograh, WhatsApp AI, Website Intake, CP Intake)
        if not assigned_to:
            try:
                from app.models.properties import TblProperty
                from app.services.assignment_service import (
                    infer_property_category_from_looking_type,
                    infer_property_category_from_text,
                    resolve_assignee_for_lead,
                )

                inferred_cat: Optional[str] = None
                inferred_loc = preferred_locality
                inferred_budget = budget_max or budget_min
                if related_listing_id:
                    lp = (
                        await db.execute(
                            select(TblProperty).where(TblProperty.propertyid_no == related_listing_id).limit(1)
                        )
                    ).scalar_one_or_none()
                    if lp:
                        inferred_cat = infer_property_category_from_looking_type(lp.looking_type)
                        if not inferred_loc:
                            inferred_loc = lp.sublocality_address or lp.location
                        if not inferred_budget and lp.expected_price:
                            inferred_budget = float(lp.expected_price)
                if not inferred_cat:
                    inferred_cat = infer_property_category_from_text(
                        f"{source_detail or ''} {preferred_locality or ''}"
                    )

                matched_emp = await resolve_assignee_for_lead(
                    db,
                    lead_type=lead_type,
                    property_category=inferred_cat,
                    city=preferred_city,
                    locality=inferred_loc,
                    source=clean_source,
                    budget=inferred_budget,
                    cp_id=resolved_partner_id,
                )
                if matched_emp:
                    assigned_to = matched_emp.employee_id
            except Exception as exc:
                logger.warning("Lead Assign Rules lookup failed in create_or_dedup_lead: %s", exc)

        fn_map = {"BUYER": "BUY", "SELLER": "SELL", "OWNER": "SELL", "TENANT": "RENT", "PG": "PG"}
        resolved_function = (function or fn_map.get((lead_type or "").upper(), "OTHER")).upper()[:32]
        resolved_channel = (source_channel or clean_source or "UNKNOWN").upper()[:32]
        if source_owner_type:
            resolved_owner_type = source_owner_type.upper()[:32]
        elif resolved_partner_id:
            resolved_owner_type = "CP"
        elif assigned_to:
            resolved_owner_type = "TEAM"
        elif clean_source == "UNKNOWN":
            resolved_owner_type = "UNKNOWN"
        else:
            resolved_owner_type = "ORGANIC"
        resolved_owner_id = source_owner_id or (str(resolved_partner_id) if resolved_partner_id else assigned_to)
        now_ts = datetime.now(timezone.utc)

        new_lead = Lead(
            lead_id=lead_id,
            idempotency_key=idempotency_key,
            full_name=full_name,
            mobile=normalized_mobile,
            email=email,
            lead_type=lead_type,
            source=clean_source,
            function=resolved_function,
            source_channel=resolved_channel,
            source_owner_type=resolved_owner_type,
            source_owner_id=resolved_owner_id,
            source_detail=source_detail or clean_ref or related_listing_id,
            attributed_at=now_ts,
            locked=True,
            consent_flag=bool(consent_flag),
            related_listing_id=related_listing_id,
            related_project_id=related_project_id,
            assigned_to=assigned_to,
            partner_id=resolved_partner_id,
            referral_code=clean_ref,
            accompanied_by=accompanied_by.strip() if accompanied_by else None,
            stage="NEW",
            temperature=None,
            budget_min=budget_min,
            budget_max=budget_max,
            preferred_city=preferred_city,
            preferred_locality=preferred_locality,
            is_untouched=True,
            is_duplicate=False,
            is_test=False,
        )
        db.add(new_lead)
        await db.flush()

        # Log intake activity, attribution_events, and append-only audit_log
        activity = LeadActivity(
            lead_id=new_lead.lead_id,
            action_type="INTAKE",
            outcome="Lead Ingested",
            note=f"New inbound lead created via {clean_source}",
            logged_by=None,
        )
        db.add(activity)
        db.add(
            AttributionEvent(
                lead_id=new_lead.lead_id,
                owner_type=resolved_owner_type,
                owner_id=resolved_owner_id,
                channel=resolved_channel,
                raw_payload={"source": clean_source, "function": resolved_function},
                ts=now_ts,
            )
        )
        db.add(
            AuditLog(
                entity_name="leads",
                entity_id=new_lead.lead_id,
                action="CREATE",
                old_state=None,
                new_state={
                    "function": resolved_function,
                    "source_channel": resolved_channel,
                    "source_owner_type": resolved_owner_type,
                    "source_owner_id": resolved_owner_id,
                    "locked": True,
                },
                performed_by=assigned_to or "SYSTEM",
                actor_role="SYSTEM",
                timestamp=now_ts,
            )
        )
        await db.commit()
        await db.refresh(new_lead)

        if new_lead.assigned_to:
            try:
                await notify_staff(
                    db,
                    category="LEAD",
                    event_type="LEAD_ASSIGNED",
                    title=f"New Lead Assigned ({new_lead.lead_id})",
                    body=(
                        f"{new_lead.full_name or 'New client'} ({new_lead.lead_type or 'BUYER'}) "
                        f"via {clean_source} has been assigned to you."
                    ),
                    target_screen="LeadDetail",
                    target_id=new_lead.lead_id,
                    payload={"leadId": new_lead.lead_id},
                    channel_id="propira_assignments",
                    employee_ids=[new_lead.assigned_to],
                    allow_self=True,
                )
                if db.in_transaction():
                    await db.commit()
            except Exception as exc:
                logger.warning("Lead assignment notification failed in create_or_dedup_lead (%s): %s", new_lead.lead_id, exc)

        return {
            "lead_id": new_lead.lead_id,
            "is_duplicate": False,
            "is_test": False,
            "status": "created",
            "full_name": new_lead.full_name,
            "mobile": new_lead.mobile,
            "stage": new_lead.stage,
            "is_untouched": new_lead.is_untouched,
            "attributed_at": new_lead.attributed_at.isoformat() if new_lead.attributed_at else None,
            "locked": new_lead.locked,
        }

    async def create_website_inquiry(
        self,
        db: AsyncSession,
        inquiry_type: str,
        full_name: str,
        mobile: str,
        email: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
        consent_flag: bool = False,
    ) -> WebsiteInquiry:
        """Create a raw website inquiry from public web forms."""
        normalized_mobile = normalize_phone(mobile)
        raw_details = details if isinstance(details, dict) else {}
        raw_prop_code = raw_details.get("property_code") or raw_details.get("related_property_code")
        if isinstance(raw_prop_code, str) and raw_prop_code.strip():
            related_property_code: Optional[str] = raw_prop_code.strip()[:32]
        else:
            related_property_code = None

        inquiry = WebsiteInquiry(
            inquiry_type=inquiry_type,
            full_name=full_name,
            mobile=normalized_mobile,
            email=email,
            details=details,
            related_property_code=related_property_code,
            is_converted=False,
        )
        db.add(inquiry)

        if (inquiry_type or "").upper() == "CALLBACK":
            from app.services.callback_service import callback_service

            await db.flush()
            raw_prop_id = raw_details.get("property_id")
            try:
                prop_id_int = int(raw_prop_id) if raw_prop_id is not None else None
            except (TypeError, ValueError):
                prop_id_int = None

            msg = raw_details.get("message") or raw_details.get("note")
            if not msg and raw_details:
                parts = [
                    f"{k}: {v}"
                    for k, v in raw_details.items()
                    if k
                    not in ("phone_code", "property_id", "property_code", "related_property_code")
                    and v is not None
                    and str(v).strip()
                ]
                msg = "; ".join(parts) if parts else None

            await callback_service.create_callback(
                db,
                name=full_name,
                mobile_number=normalized_mobile,
                phone_code=str(raw_details.get("phone_code") or "+91"),
                message=msg,
                property_id=prop_id_int,
                property_code=related_property_code,
                website_inquiry_id=inquiry.id,
            )
            await db.refresh(inquiry)
            return inquiry

        await db.commit()
        await db.refresh(inquiry)

        it_upper = (inquiry_type or "").strip().upper()

        # Problem reports are NEVER leads: keep status="NEW", is_converted=False,
        # and auto-assign to an active Verification Officer (fallback Manager / Admin).
        if it_upper == "PROBLEM_REPORT":
            from app.models.identity import Employee, Role

            assigned_emp_id: Optional[str] = None
            for role_code in ("VERIFICATION_OFFICER", "SALES_MANAGER", "SUPER_ADMIN"):
                emp_row = (
                    await db.execute(
                        select(Employee.employee_id)
                        .join(Role, Employee.role_id == Role.id)
                        .where(
                            Role.code == role_code,
                            Employee.is_active.is_(True),
                            Employee.deleted_at.is_(None),
                        )
                        .order_by(Employee.id.asc())
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if emp_row:
                    assigned_emp_id = emp_row
                    break
            if assigned_emp_id:
                inquiry.assigned_to = assigned_emp_id
                inquiry.status = "NEW"
                inquiry.is_converted = False
                await db.commit()
                await db.refresh(inquiry)

            from app.services.problem_service import problem_service

            await problem_service.notify_problem_reported(
                db,
                inquiry,
                allow_self=True,
                dedup_key=f"problem_reported:{inquiry.id}",
            )
            return inquiry

        if it_upper in ("FRANCHISEE_REQUEST", "FRANCHISE_REQUEST"):
            try:
                await notify_staff(
                    db,
                    category="FRANCHISE",
                    event_type="FRANCHISE_APPLICATION_RECEIVED",
                    title="New Franchise Enquiry",
                    body=f"{inquiry.full_name} ({inquiry.mobile}) submitted a franchise application.",
                    target_screen="Franchise",
                    target_id=str(inquiry.id),
                    payload={"inquiryId": inquiry.id},
                    channel_id="propira_assignments",
                    employee_ids=[inquiry.assigned_to] if inquiry.assigned_to else None,
                    role_codes=None if inquiry.assigned_to else ["SUPER_ADMIN", "ADMIN", "MD"],
                    allow_self=True,
                )
                if db.in_transaction():
                    await db.commit()
            except Exception as exc:
                logger.warning("Franchise inquiry notification failed (%s): %s", inquiry.id, exc)
            return inquiry

        # Auto-create CRM Lead for Contact, Services, Facilities, Newsletter, Owner Listing, etc.
        if it_upper not in ("FRANCHISEE_REQUEST", "FRANCHISE_REQUEST", "PROBLEM_REPORT"):
            lead_type_map = {
                "OWNER_LISTING": "SELLER",
                "NEWSLETTER": "BUYER",
                "SERVICE_LOAN": "BUYER",
                "SERVICE_LEGAL": "BUYER",
                "SERVICE_INTERIOR": "BUYER",
                "SERVICE_FACILITY": "BUYER",
                "CONTACT_US": "BUYER",
            }
            resolved_lead_type = lead_type_map.get(it_upper, "BUYER")
            loc_val = raw_details.get("locality") or raw_details.get("city") or None
            lead_name = (
                email.strip()
                if (it_upper == "NEWSLETTER" and email and full_name.strip() == "Newsletter Subscriber")
                else full_name.strip()
            )
            utm_detail_parts = [
                f"{k}={raw_details[k]}"
                for k in ("utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content")
                if raw_details.get(k)
            ]
            try:
                lead_res = await self.create_or_dedup_lead(
                    db=db,
                    source=f"WEBSITE_{it_upper}" if it_upper else "WEBSITE_INQUIRY",
                    full_name=lead_name,
                    mobile=normalized_mobile or "919999999999",
                    email=email.strip().lower() if email else None,
                    lead_type=resolved_lead_type,
                    related_listing_id=related_property_code,
                    preferred_locality=str(loc_val).strip()[:100] if loc_val else None,
                    consent_flag=consent_flag,
                    source_detail="; ".join(utm_detail_parts) if utm_detail_parts else None,
                )
                if lead_res.get("lead_id"):
                    inquiry.converted_lead_id = lead_res["lead_id"]
                    inquiry.is_converted = True
                    inquiry.converted_at = datetime.now(timezone.utc)
                    await db.commit()
                    await db.refresh(inquiry)
            except Exception as exc:
                logger.warning("Auto-lead creation failed for inquiry %s: %s", inquiry.id, exc)

            if not inquiry.is_converted:
                try:
                    await notify_staff(
                        db,
                        category="WEBSITE_FORM",
                        event_type="WEBSITE_INQUIRY_RECEIVED",
                        title=f"New Website Inquiry ({it_upper or 'GENERAL'})",
                        body=(
                            f"{inquiry.full_name} submitted a "
                            f"{(inquiry.inquiry_type or 'website').lower().replace('_', ' ')} inquiry."
                        ),
                        target_screen="WebsiteForms",
                        target_id=str(inquiry.id),
                        payload={"initialTab": "inquiries", "inquiryId": inquiry.id},
                        channel_id="propira_assignments",
                        employee_ids=[inquiry.assigned_to] if inquiry.assigned_to else None,
                        role_codes=(
                            None
                            if inquiry.assigned_to
                            else ["SUPER_ADMIN", "ADMIN", "TELECALLER", "SALES_MANAGER"]
                        ),
                        allow_self=True,
                    )
                    if db.in_transaction():
                        await db.commit()
                except Exception as exc:
                    logger.warning("Website inquiry notification failed (%s): %s", inquiry.id, exc)

        return inquiry

    async def list_unconverted_inquiries(
        self,
        db: AsyncSession,
        is_converted: Optional[bool] = False,
        inquiry_type: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> List[WebsiteInquiry]:
        """List website inquiries filtered by conversion status and optional inquiry_type."""
        stmt = select(WebsiteInquiry).where(WebsiteInquiry.deleted_at.is_(None))
        if is_converted is not None:
            stmt = stmt.where(WebsiteInquiry.is_converted == is_converted)
        if inquiry_type:
            it_clean = inquiry_type.strip().upper()
            if it_clean in ("SERVICE", "CONTACT"):
                stmt = stmt.where(WebsiteInquiry.inquiry_type.ilike(f"{it_clean}%"))
            else:
                stmt = stmt.where(WebsiteInquiry.inquiry_type == it_clean)
        stmt = stmt.order_by(desc(WebsiteInquiry.created_at)).offset(offset).limit(limit)
        res = await db.execute(stmt)
        return list(res.scalars().all())

    async def convert_inquiry_to_lead(
        self,
        db: AsyncSession,
        inquiry_id: int,
        assigned_to: Optional[str] = None,
        lead_type: str = "BUYER",
        budget_min: Optional[float] = None,
        budget_max: Optional[float] = None,
        converted_by_emp_id: Optional[str] = None,
    ) -> Lead:
        """Convert a website inquiry to an official CRM lead (1-Click Conversion)."""
        res = await db.execute(select(WebsiteInquiry).where(WebsiteInquiry.id == inquiry_id))
        inquiry = res.scalar_one_or_none()
        if not inquiry:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Website inquiry #{inquiry_id} not found",
            )

        if inquiry.is_converted:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Website inquiry #{inquiry_id} is already converted to lead {inquiry.converted_lead_id}",
            )

        # Guard against paired callbacks already closed or converted
        from app.models.callbacks import TblCallback, CallbackActivity

        cb_res = await db.execute(
            select(TblCallback).where(
                TblCallback.website_inquiry_id == inquiry.id,
                TblCallback.deleted_at.is_(None),
            )
        )
        paired_callbacks = list(cb_res.scalars().all())
        for cb in paired_callbacks:
            if cb.lead_status in (5, 6) or cb.lead_converted == 1 or cb.lead_open == 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Paired callback {cb.lead_unique_id or cb.callback_id} is closed "
                        "or already converted."
                    ),
                )

        # First-recorded wins: check if an active lead already exists for this mobile before creating a second lead
        norm_inq_mobile = normalize_phone(inquiry.mobile or "")
        inq_digits_10 = norm_inq_mobile[-10:] if len(norm_inq_mobile) >= 10 else norm_inq_mobile
        inq_mobile_variants = list(
            {
                v
                for v in (
                    norm_inq_mobile,
                    f"+{norm_inq_mobile}",
                    inq_digits_10,
                    f"0{inq_digits_10}",
                    f"+91{inq_digits_10}",
                )
                if v
            }
        )
        existing_inq_lead = None
        if inq_mobile_variants and norm_inq_mobile != "919999999999":
            existing_inq_lead = (
                await db.execute(
                    select(Lead)
                    .where(
                        Lead.mobile.in_(inq_mobile_variants),
                        Lead.deleted_at.is_(None),
                    )
                    .order_by(desc(Lead.created_at))
                    .limit(1)
                )
            ).scalar_one_or_none()

        if existing_inq_lead is not None:
            # Preserve first-recorded name and owner; attach repeat inquiry activity only
            if not existing_inq_lead.full_name and inquiry.full_name:
                existing_inq_lead.full_name = inquiry.full_name.strip()[:255]
            existing_inq_lead.updated_at = datetime.now(timezone.utc)
            db.add(
                LeadActivity(
                    lead_id=existing_inq_lead.lead_id,
                    action_type="REPEAT_INQUIRY",
                    outcome="Existing Request Updated",
                    note=(
                        f"Website inquiry #{inquiry.id} linked to existing lead {existing_inq_lead.lead_id} "
                        "(first-recorded name & owner preserved)"
                    ),
                    logged_by=converted_by_emp_id,
                    performed_by=converted_by_emp_id,
                )
            )
            inquiry.is_converted = True
            inquiry.converted_lead_id = existing_inq_lead.lead_id
            inquiry.converted_by_emp_id = converted_by_emp_id
            inquiry.converted_at = datetime.now(timezone.utc)
            for cb in paired_callbacks:
                status_before = cb.lead_status
                cb.lead_status = 5
                cb.lead_converted = 1
                cb.lead_open = 0
                cb.converted_lead_id = existing_inq_lead.lead_id
                db.add(
                    CallbackActivity(
                        callback_id=cb.callback_id,
                        action_type="CONVERTED",
                        title="Converted to Existing Lead",
                        status_before=status_before,
                        status_after=5,
                        remark=f"Synced conversion from WebsiteInquiry #{inquiry.id} to existing Lead {existing_inq_lead.lead_id}",
                        performed_by=converted_by_emp_id,
                    )
                )
            await db.commit()
            await db.refresh(existing_inq_lead)
            return existing_inq_lead

        # Allocate new lead_id
        lead_id = await get_next_lead_id(db)

        # Auto-assign via Lead Assign Rules when no manual assignee was passed
        inferred_inq_loc: Optional[str] = None
        if not assigned_to:
            try:
                from app.models.properties import TblProperty
                from app.services.assignment_service import (
                    infer_property_category_from_looking_type,
                    infer_property_category_from_text,
                    resolve_assignee_for_lead,
                )

                inferred_cat: Optional[str] = None
                inferred_budget = budget_max or budget_min
                if inquiry.related_property_code:
                    lp = (
                        await db.execute(
                            select(TblProperty).where(TblProperty.propertyid_no == inquiry.related_property_code).limit(1)
                        )
                    ).scalar_one_or_none()
                    if lp:
                        inferred_cat = infer_property_category_from_looking_type(lp.looking_type)
                        inferred_inq_loc = lp.sublocality_address or lp.location
                        if not inferred_budget and lp.expected_price:
                            inferred_budget = float(lp.expected_price)
                if not inferred_cat:
                    inferred_cat = infer_property_category_from_text(str(inquiry.details or ""))

                matched_emp = await resolve_assignee_for_lead(
                    db,
                    lead_type=lead_type,
                    property_category=inferred_cat,
                    city="Alwar",
                    locality=inferred_inq_loc,
                    source=f"WEBSITE_{inquiry.inquiry_type}",
                    budget=inferred_budget,
                )
                if matched_emp:
                    assigned_to = matched_emp.employee_id
            except Exception as exc:
                logger.warning("Lead Assign Rules lookup failed in convert_inquiry_to_lead: %s", exc)

        # Create official lead
        new_lead = Lead(
            lead_id=lead_id,
            full_name=inquiry.full_name,
            mobile=inquiry.mobile,
            email=inquiry.email,
            lead_type=lead_type,
            source=f"WEBSITE_{inquiry.inquiry_type}",
            related_listing_id=inquiry.related_property_code,
            assigned_to=assigned_to,
            preferred_locality=inferred_inq_loc,
            stage="NEW",
            temperature=None,
            budget_min=budget_min,
            budget_max=budget_max,
            is_untouched=True,
            is_duplicate=False,
            is_test=False,
        )
        db.add(new_lead)
        await db.flush()

        db.add(
            TblLead(
                lead_unique_id=lead_id,
                contact_name=inquiry.full_name,
                mobile=inquiry.mobile,
                email=inquiry.email,
                lead_table_name=lead_type,
                lead_source_id=1,
                property_idno=inquiry.related_property_code,
                indv_property_address=inquiry.related_property_code,
                lead_status=0,
                stage=1,
                lead_open=1,
                rating=3,
                create_by=converted_by_emp_id or "SYSTEM",
            )
        )

        # Update inquiry
        inquiry.is_converted = True
        inquiry.converted_lead_id = lead_id
        inquiry.converted_by_emp_id = converted_by_emp_id
        inquiry.converted_at = datetime.now(timezone.utc)

        # Sync any paired TblCallback created from this WebsiteInquiry
        for cb in paired_callbacks:
            status_before = cb.lead_status
            cb.lead_status = 5
            cb.lead_converted = 1
            cb.lead_open = 0
            cb.converted_lead_id = lead_id
            db.add(
                CallbackActivity(
                    callback_id=cb.callback_id,
                    action_type="CONVERTED",
                    title="Converted to Lead",
                    status_before=status_before,
                    status_after=5,
                    remark=f"Synced conversion from WebsiteInquiry #{inquiry.id} to Lead {lead_id}",
                    performed_by=converted_by_emp_id or "SYSTEM",
                )
            )

        # Activity log
        activity = LeadActivity(
            lead_id=lead_id,
            action_type="CONVERSION",
            outcome="Inquiry Converted",
            note=f"1-Click conversion from WebsiteInquiry #{inquiry.id} ({inquiry.inquiry_type})",
            logged_by=converted_by_emp_id or "SYSTEM",
        )
        db.add(activity)

        await db.commit()
        await db.refresh(new_lead)

        if new_lead.assigned_to:
            try:
                await notify_staff(
                    db,
                    category="LEAD",
                    event_type="LEAD_ASSIGNED",
                    title=f"New Lead Assigned ({new_lead.lead_id})",
                    body=(
                        f"Converted inquiry from {new_lead.full_name or 'Client'} "
                        f"({new_lead.lead_id}) has been assigned to you."
                    ),
                    target_screen="LeadDetail",
                    target_id=new_lead.lead_id,
                    payload={"leadId": new_lead.lead_id},
                    channel_id="propira_assignments",
                    employee_ids=[new_lead.assigned_to],
                    exclude_employee_id=converted_by_emp_id,
                )
                if db.in_transaction():
                    await db.commit()
            except Exception as exc:
                logger.warning("Lead conversion notification failed for %s: %s", new_lead.lead_id, exc)

        return new_lead


intake_service = IntakeService()
