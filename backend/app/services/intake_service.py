from __future__ import annotations
import re
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, desc
from fastapi import HTTPException, status

from app.models.leads import Lead, LeadSequence, LeadActivity, TblLead
from app.models.inquiries import WebsiteInquiry
from app.models.settings import SystemSetting
from app.models.franchise import ChannelPartner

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
    ) -> Dict[str, Any]:
        """Ingest an inbound lead with normalization, test suppression, and 24h deduplication."""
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

        # 3. 24-Hour Same-Property Deduplication
        # Same customer + same property within 24h = update existing request + log activity.
        # Same customer + different property = create a new request under the same mobile group.
        cutoff_time = datetime.now(timezone.utc) - timedelta(hours=24)
        stmt_dedup = (
            select(Lead)
            .where(
                and_(
                    Lead.mobile == normalized_mobile,
                    Lead.created_at >= cutoff_time,
                    Lead.deleted_at.is_(None),
                )
            )
            .order_by(desc(Lead.created_at))
        )
        res_dedup = await db.execute(stmt_dedup)
        recent_leads = list(res_dedup.scalars().all())

        incoming_property = (related_listing_id or "").strip() or None
        existing_lead: Optional[Lead] = None
        for candidate in recent_leads:
            candidate_property = (candidate.related_listing_id or "").strip() or None
            if candidate_property == incoming_property:
                existing_lead = candidate
                break

        if existing_lead:
            # Refresh the existing request with the latest submitted details.
            if full_name and full_name.strip():
                existing_lead.full_name = full_name.strip()[:255]
            if email and email.strip():
                existing_lead.email = email.strip()[:255]
            if budget_min is not None:
                existing_lead.budget_min = budget_min
            if budget_max is not None:
                existing_lead.budget_max = budget_max
            if preferred_city:
                existing_lead.preferred_city = preferred_city
            if preferred_locality:
                existing_lead.preferred_locality = preferred_locality
            if assigned_to:
                existing_lead.assigned_to = assigned_to
            existing_lead.updated_at = datetime.now(timezone.utc)

            property_label = incoming_property or "general requirement"
            activity = LeadActivity(
                lead_id=existing_lead.lead_id,
                action_type="REPEAT_INQUIRY",
                outcome="Existing Request Updated",
                note=f"Repeat inquiry for {property_label} via source {source}; existing request updated",
                logged_by="SYSTEM",
            )
            db.add(activity)
            await db.commit()

            return {
                "lead_id": existing_lead.lead_id,
                "is_duplicate": True,
                "is_test": existing_lead.is_test,
                "status": "duplicate",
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

        new_lead = Lead(
            lead_id=lead_id,
            idempotency_key=idempotency_key,
            full_name=full_name,
            mobile=normalized_mobile,
            email=email,
            lead_type=lead_type,
            source=source,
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

        # Log intake activity
        activity = LeadActivity(
            lead_id=new_lead.lead_id,
            action_type="INTAKE",
            outcome="Lead Ingested",
            note=f"New inbound lead created via {source}",
            logged_by="SYSTEM",
        )
        db.add(activity)
        await db.commit()
        await db.refresh(new_lead)

        return {
            "lead_id": new_lead.lead_id,
            "is_duplicate": False,
            "is_test": False,
            "status": "created",
            "full_name": new_lead.full_name,
            "mobile": new_lead.mobile,
            "stage": new_lead.stage,
            "is_untouched": new_lead.is_untouched,
        }

    async def create_website_inquiry(
        self,
        db: AsyncSession,
        inquiry_type: str,
        full_name: str,
        mobile: str,
        email: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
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
            stmt = stmt.where(WebsiteInquiry.inquiry_type == inquiry_type.strip().upper())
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

        # Allocate new lead_id
        lead_id = await get_next_lead_id(db)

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
        return new_lead


intake_service = IntakeService()
