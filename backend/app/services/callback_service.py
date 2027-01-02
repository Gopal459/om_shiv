from __future__ import annotations

import html
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import and_, asc, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.callbacks import (
    CALLBACK_STATUSES,
    DISQUALIFIED_REASONS,
    CallbackActivity,
    CallbackRescheduleLog,
    TblCallback,
)
from app.models.identity import Employee, Role
from app.models.inquiries import WebsiteInquiry
from app.models.leads import Lead, LeadActivity, TblLead
from app.models.properties import Property, TblProperty
from app.services.intake_service import acquire_mobile_dedup_lock, get_next_lead_id, normalize_phone
from app.services.notifications.staff_notification_service import notify_staff

logger = logging.getLogger(__name__)

IST = timezone(timedelta(hours=5, minutes=30))
VIEW_ALL_ROLES = {"SUPER_ADMIN", "MD", "SALES_MANAGER"}
CLOSED_TERMINAL_STATUSES = (5, 6)
LOCKING_STATUSES = (2, 3, 5, 6)


def _ensure_utc(dt: datetime) -> datetime:
    """Normalize a naive or timezone-aware datetime to UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _iso_utc(dt: Optional[datetime]) -> Optional[str]:
    """Serialize an optional datetime as a UTC-aware ISO-8601 string."""
    if dt is None:
        return None
    return _ensure_utc(dt).isoformat()


def _parse_agg_datetime(value: Any) -> Optional[datetime]:
    """Normalize aggregate datetime values returned by SQLite or PostgreSQL."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return _ensure_utc(value)
    if isinstance(value, str):
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return _ensure_utc(parsed)
    return None


def _ist_today_bounds_utc(now_utc: Optional[datetime] = None) -> Tuple[datetime, datetime]:
    """Compute IST day start/end converted to UTC for consistent SQL filtering."""
    now = _ensure_utc(now_utc or datetime.now(timezone.utc))
    now_ist = now.astimezone(IST)
    start_ist = now_ist.replace(hour=0, minute=0, second=0, microsecond=0)
    end_ist = now_ist.replace(hour=23, minute=59, second=59, microsecond=999999)
    return start_ist.astimezone(timezone.utc), end_ist.astimezone(timezone.utc)


def _extract_mobile_digits(raw_mobile: str) -> str:
    """Extract digits from a mobile string and enforce 7..15 digit bounds."""
    digits = re.sub(r"\D", "", (raw_mobile or "").strip())
    if not (7 <= len(digits) <= 15):
        raise ValueError("Mobile number must contain between 7 and 15 digits.")
    return digits


def validate_mobile_input(value: str) -> str:
    """Validate incoming mobile strings in request schemas (7..15 digits)."""
    cleaned = (value or "").strip()
    _extract_mobile_digits(cleaned)
    return cleaned


def validate_non_blank_input(value: str, label: str) -> str:
    """Validate that a required string field is non-blank after stripping."""
    cleaned = (value or "").strip()
    if not cleaned:
        raise ValueError(f"{label} must not be blank.")
    return cleaned


def _clean_mobile_digits(raw_mobile: str) -> str:
    try:
        return _extract_mobile_digits(raw_mobile)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


class CallbackService:
    """Service managing Request A Callback intake, round-robin routing, state machine & conversion."""

    def has_view_all(self, emp: Optional[Employee]) -> bool:
        """Return True if employee holds SUPER_ADMIN/MD/SALES_MANAGER or leads.view_all / all.*."""
        if not emp or not emp.role:
            return False
        role_code = (emp.role.code or "").upper()
        if role_code in VIEW_ALL_ROLES:
            return True

        perms = emp.role.permissions or {}
        if isinstance(perms, dict):
            all_perms = perms.get("all") or []
            lead_perms = perms.get("leads") or []
            if "*" in all_perms or "all.*" in all_perms:
                return True
            if "view_all" in lead_perms or "*" in lead_perms or "leads.view_all" in lead_perms:
                return True
            if perms.get("leads.view_all") is True or perms.get("all.*") is True:
                return True
        elif isinstance(perms, (list, tuple, set)):
            if "leads.view_all" in perms or "all.*" in perms or "*" in perms:
                return True
        return False

    async def _pick_round_robin_telecaller(self, db: AsyncSession) -> Optional[str]:
        """Select next active TELECALLER deterministically by fewest callbacks & oldest last assignment."""
        emp_stmt = (
            select(Employee.employee_id)
            .join(Role, Employee.role_id == Role.id)
            .where(
                Role.code == "TELECALLER",
                Role.is_active.is_(True),
                Role.deleted_at.is_(None),
                Employee.is_active.is_(True),
                Employee.is_on_leave.is_(False),
                Employee.deleted_at.is_(None),
            )
        )
        candidate_ids = list((await db.execute(emp_stmt)).scalars().all())
        if not candidate_ids:
            return None

        stats_stmt = (
            select(
                TblCallback.assigned_user_id,
                func.count(TblCallback.callback_id),
                func.max(TblCallback.created_date),
            )
            .where(
                TblCallback.deleted_at.is_(None),
                TblCallback.assigned_user_id.in_(candidate_ids),
            )
            .group_by(TblCallback.assigned_user_id)
        )
        stats: Dict[str, Tuple[int, Optional[datetime]]] = {cid: (0, None) for cid in candidate_ids}
        for emp_id, total_count, latest_dt in (await db.execute(stats_stmt)).all():
            if emp_id in stats:
                stats[emp_id] = (int(total_count or 0), _parse_agg_datetime(latest_dt))

        epoch_min = datetime.min.replace(tzinfo=timezone.utc)

        def _sort_key(emp_id: str) -> Tuple[int, int, datetime, str]:
            count, latest = stats[emp_id]
            return (count, 0 if latest is None else 1, latest or epoch_min, emp_id)

        return min(candidate_ids, key=_sort_key)

    def _serialize_callback(
        self,
        cb: TblCallback,
        *,
        assigned_user_name: Optional[str] = None,
        property_title: Optional[str] = None,
        repeat_count: int = 1,
    ) -> Dict[str, Any]:
        return {
            "callback_id": cb.callback_id,
            "lead_unique_id": cb.lead_unique_id,
            "name": cb.name,
            "mobile_number": cb.mobile_number,
            "phone_code": cb.phone_code,
            "message": cb.message,
            "property_id": cb.property_id,
            "property_code": cb.property_code,
            "property_title": property_title,
            "assigned_user_id": cb.assigned_user_id,
            "assigned_user_name": assigned_user_name,
            "lead_status": cb.lead_status,
            "status_label": CALLBACK_STATUSES.get(cb.lead_status, "Unknown"),
            "calls_status": cb.calls_status,
            "lead_open": cb.lead_open,
            "disqualified_reason": cb.disqualified_reason,
            "disqualified_reason_label": DISQUALIFIED_REASONS.get(cb.disqualified_reason),
            "current_update": cb.current_update,
            "last_remark": cb.last_remark,
            "followup_datetime": _iso_utc(cb.followup_datetime),
            "opportunity_converted": cb.opportunity_converted,
            "lead_converted": cb.lead_converted,
            "converted_lead_id": cb.converted_lead_id,
            "website_inquiry_id": cb.website_inquiry_id,
            "repeat_count": repeat_count,
            "is_repeat": repeat_count > 1,
            "created_date": _iso_utc(cb.created_date),
            "modified_date": _iso_utc(cb.modified_date),
        }

    def _scope_filters(self, actor: Employee) -> List[Any]:
        filters: List[Any] = [TblCallback.deleted_at.is_(None)]
        if not self.has_view_all(actor):
            filters.append(TblCallback.assigned_user_id == actor.employee_id)
        return filters

    def _tab_filters(self, tab: str, now_utc: datetime) -> List[Any]:
        today_start_utc, today_end_utc = _ist_today_bounds_utc(now_utc)
        normalized_tab = (tab or "new").strip().lower()
        if normalized_tab == "new":
            return [TblCallback.lead_status == 0]
        if normalized_tab == "today":
            return [
                TblCallback.followup_datetime.is_not(None),
                TblCallback.followup_datetime >= today_start_utc,
                TblCallback.followup_datetime <= today_end_utc,
                TblCallback.lead_open == 1,
            ]
        if normalized_tab == "open":
            return [TblCallback.lead_open == 1]
        if normalized_tab == "missing":
            return [
                TblCallback.followup_datetime.is_not(None),
                TblCallback.followup_datetime < now_utc,
                TblCallback.lead_open == 1,
                TblCallback.lead_status.notin_(list(LOCKING_STATUSES)),
            ]
        if normalized_tab == "converted":
            return [TblCallback.lead_status == 5]
        if normalized_tab == "converted_property":
            return [TblCallback.lead_status == 6]
        return []

    async def _get_scoped_callback(
        self, db: AsyncSession, actor: Employee, callback_id: int
    ) -> TblCallback:
        stmt = select(TblCallback).where(
            TblCallback.callback_id == callback_id,
            TblCallback.deleted_at.is_(None),
        )
        cb = (await db.execute(stmt)).scalar_one_or_none()
        if not cb:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Callback #{callback_id} not found",
            )
        if not self.has_view_all(actor) and cb.assigned_user_id != actor.employee_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this callback.",
            )
        return cb

    def _ensure_open_for_mutation(self, cb: TblCallback, action_phrase: str) -> None:
        if cb.lead_open == 0 or cb.lead_status in CLOSED_TERMINAL_STATUSES or cb.lead_converted == 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"This Callback is closed so you cannot {action_phrase}.",
            )

    async def _employee_name_map(
        self, db: AsyncSession, employee_ids: List[Optional[str]]
    ) -> Dict[str, str]:
        clean_ids = sorted({eid for eid in employee_ids if eid})
        if not clean_ids:
            return {}
        res = await db.execute(
            select(Employee.employee_id, Employee.name).where(Employee.employee_id.in_(clean_ids))
        )
        return {emp_id: emp_name for emp_id, emp_name in res.all()}

    async def _get_active_employee(
        self, db: AsyncSession, employee_id: str, *, label: str = "Target assignee"
    ) -> Employee:
        clean_id = (employee_id or "").strip()
        emp = (
            await db.execute(
                select(Employee).where(
                    Employee.employee_id == clean_id,
                    Employee.is_active.is_(True),
                    Employee.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if not emp:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"{label} '{clean_id}' not found or inactive.",
            )
        return emp

    async def create_callback(
        self,
        db: AsyncSession,
        *,
        name: str,
        mobile_number: str,
        phone_code: str = "+91",
        message: Optional[str] = None,
        property_id: Optional[int] = None,
        property_code: Optional[str] = None,
        assigned_user_id: Optional[str] = None,
        website_inquiry_id: Optional[int] = None,
        actor_emp_id: Optional[str] = None,
        enforce_caller_scope: bool = False,
    ) -> TblCallback:
        clean_name = (name or "").strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Customer name is required.",
            )
        clean_mobile = _clean_mobile_digits(mobile_number)
        clean_code = (phone_code or "+91").strip() or "+91"

        target_assignee = assigned_user_id.strip() if isinstance(assigned_user_id, str) and assigned_user_id.strip() else None

        if enforce_caller_scope and actor_emp_id:
            actor_res = await db.execute(
                select(Employee).where(
                    Employee.employee_id == actor_emp_id,
                    Employee.deleted_at.is_(None),
                )
            )
            actor = actor_res.scalar_one_or_none()
            if actor and not self.has_view_all(actor):
                target_assignee = actor.employee_id

        if target_assignee is not None:
            valid_assignee = await self._get_active_employee(
                db, target_assignee, label="Assigned telecaller"
            )
            target_assignee = valid_assignee.employee_id
        else:
            target_assignee = await self._pick_round_robin_telecaller(db)

        cb = TblCallback(
            name=clean_name,
            mobile_number=clean_mobile,
            phone_code=clean_code,
            message=message.strip() if isinstance(message, str) and message.strip() else None,
            property_id=property_id,
            property_code=property_code.strip() if isinstance(property_code, str) and property_code.strip() else None,
            assigned_user_id=target_assignee,
            website_inquiry_id=website_inquiry_id,
        )
        db.add(cb)
        await db.flush()

        cb.lead_unique_id = f"WEB{cb.callback_id}"

        activity = CallbackActivity(
            callback_id=cb.callback_id,
            action_type="RECEIVED",
            title="Received",
            status_before=None,
            status_after=0,
            remark=cb.message or "Inbound callback request received",
            performed_by=actor_emp_id or "SYSTEM",
        )
        db.add(activity)

        # Auto-create or link a CRM Lead for property-linked website enquiries
        # (Buy / Rent / PG inferred from the linked property so Rent enquiries land in Leads -> Rent).
        auto_created_lead_id: Optional[str] = None
        auto_created_lead_assignee: Optional[str] = None
        recently_notified_lead_assignee: Optional[str] = None

        if cb.property_id or cb.property_code:
            inferred_type = "BUY"
            inferred_locality: Optional[str] = None
            linked_prop_id = cb.property_id or 0
            linked_prop_code = cb.property_code

            tbl_prop = None
            if cb.property_id:
                tbl_prop = (
                    await db.execute(
                        select(TblProperty).where(TblProperty.property_id == cb.property_id).limit(1)
                    )
                ).scalar_one_or_none()
            if tbl_prop is None and cb.property_code:
                tbl_prop = (
                    await db.execute(
                        select(TblProperty).where(TblProperty.propertyid_no == cb.property_code).limit(1)
                    )
                ).scalar_one_or_none()

            if tbl_prop is not None:
                linked_prop_id = tbl_prop.property_id
                linked_prop_code = tbl_prop.propertyid_no or linked_prop_code
                if tbl_prop.property_type == 1:
                    inferred_type = "RENT"
                elif tbl_prop.property_type == 3:
                    inferred_type = "PG"
                else:
                    inferred_type = "BUY"
                inferred_locality = (tbl_prop.sublocality_address or tbl_prop.location or "")[:100] or None
                inferred_cat_int = tbl_prop.looking_type
                inferred_budget_val = float(tbl_prop.expected_price or 0.0) or None
            else:
                inferred_cat_int = None
                inferred_budget_val = None
                mod_prop = None
                if cb.property_code:
                    mod_prop = (
                        await db.execute(
                            select(Property).where(Property.property_id == cb.property_code).limit(1)
                        )
                    ).scalar_one_or_none()
                elif cb.property_id:
                    mod_prop = (
                        await db.execute(
                            select(Property).where(Property.id == cb.property_id).limit(1)
                        )
                    ).scalar_one_or_none()
                if mod_prop is not None:
                    if mod_prop.listing_type == 1:
                        inferred_type = "RENT"
                    elif mod_prop.listing_type == 3:
                        inferred_type = "PG"
                    else:
                        inferred_type = "BUY"
                    inferred_locality = (mod_prop.locality or "")[:100] or None
                    inferred_cat_int = mod_prop.category_code
                    inferred_budget_val = float(mod_prop.expected_price or 0.0) or None

            # Auto-assign Website Property Enquiry via Lead Assign Rules when no manual assignee was set
            if not target_assignee:
                try:
                    from app.services.assignment_service import (
                        infer_property_category_from_looking_type,
                        infer_property_category_from_text,
                        resolve_assignee_for_lead,
                    )

                    rule_cat = infer_property_category_from_looking_type(inferred_cat_int) or infer_property_category_from_text(cb.message)
                    matched_emp = await resolve_assignee_for_lead(
                        db,
                        lead_type=inferred_type,
                        property_category=rule_cat,
                        city="Alwar",
                        locality=inferred_locality,
                        source="WEBSITE_PROPERTY_ENQUIRY",
                        budget=inferred_budget_val,
                    )
                    if matched_emp:
                        target_assignee = matched_emp.employee_id
                        cb.assigned_user_id = target_assignee
                except Exception as exc:
                    logger.warning("Lead Assign Rules lookup failed in create_callback: %s", exc)

            norm_mobile = normalize_phone(clean_mobile)
            await acquire_mobile_dedup_lock(db, norm_mobile)
            last10 = clean_mobile[-10:] if len(clean_mobile) >= 10 else clean_mobile
            mobile_variants = list({norm_mobile, clean_mobile, last10, f"91{last10}", f"+91{last10}", f"0{last10}"})

            existing_lead = (
                await db.execute(
                    select(Lead)
                    .where(
                        Lead.mobile.in_(mobile_variants),
                        Lead.deleted_at.is_(None),
                        Lead.stage.notin_(["LOST", "DISQUALIFIED"]),
                    )
                    .order_by(Lead.created_at.asc())
                    .limit(1)
                )
            ).scalar_one_or_none()

            if existing_lead is not None:
                if (
                    existing_lead.assigned_to
                    and existing_lead.created_at
                    and (datetime.now(timezone.utc) - _ensure_utc(existing_lead.created_at)).total_seconds() < 60
                ):
                    recently_notified_lead_assignee = existing_lead.assigned_to
                cb.converted_lead_id = existing_lead.lead_id
                db.add(
                    LeadActivity(
                        lead_id=existing_lead.lead_id,
                        action_type="REPEAT_INQUIRY",
                        outcome="Website Property Enquiry",
                        note=f"Repeat {inferred_type} enquiry via {cb.lead_unique_id} for {linked_prop_code or 'property'}: {cb.message or ''}".strip(),
                        performed_by=actor_emp_id,
                    )
                )
                tbl_existing = (
                    await db.execute(
                        select(TblLead).where(
                            TblLead.lead_unique_id == existing_lead.lead_id,
                            TblLead.deleted_at.is_(None),
                        ).limit(1)
                    )
                ).scalar_one_or_none()
                if tbl_existing is None:
                    db.add(
                        TblLead(
                            lead_unique_id=existing_lead.lead_id,
                            contact_name=existing_lead.full_name or clean_name,
                            mobile=norm_mobile,
                            email=existing_lead.email,
                            address=inferred_locality or existing_lead.preferred_locality,
                            lead_table_name=inferred_type,
                            lead_source_id=4,
                            property_id=linked_prop_id,
                            property_idno=linked_prop_code,
                            indv_property_address=inferred_locality or existing_lead.preferred_locality,
                            lead_remark=cb.message,
                            lead_status=0,
                            stage=1,
                            lead_open=1,
                            rating=3,
                            create_by=actor_emp_id or "SYSTEM",
                        )
                    )
            else:
                new_lead_id = await get_next_lead_id(db)
                new_lead = Lead(
                    lead_id=new_lead_id,
                    full_name=clean_name,
                    mobile=norm_mobile,
                    lead_type=inferred_type,
                    function=inferred_type,
                    source="Website Property Enquiry",
                    related_listing_id=linked_prop_code,
                    assigned_to=target_assignee,
                    stage="NEW",
                    preferred_locality=inferred_locality,
                    is_untouched=True,
                    is_duplicate=False,
                    is_test=False,
                )
                db.add(new_lead)
                db.add(
                    TblLead(
                        lead_unique_id=new_lead_id,
                        contact_name=clean_name,
                        mobile=norm_mobile,
                        address=inferred_locality,
                        lead_table_name=inferred_type,
                        lead_source_id=4,
                        property_id=linked_prop_id,
                        property_idno=linked_prop_code,
                        indv_property_address=inferred_locality,
                        lead_remark=cb.message,
                        lead_status=0,
                        stage=1,
                        lead_open=1,
                        rating=3,
                        create_by=actor_emp_id or "SYSTEM",
                    )
                )
                await db.flush()
                db.add(
                    LeadActivity(
                        lead_id=new_lead_id,
                        action_type="WEBSITE_ENQUIRY",
                        outcome="Website Property Enquiry",
                        note=f"Auto-linked from {cb.lead_unique_id} ({inferred_type}) for {linked_prop_code or 'property'}: {cb.message or ''}".strip(),
                        performed_by=actor_emp_id,
                    )
                )
                cb.converted_lead_id = new_lead_id
                auto_created_lead_id = new_lead_id
                auto_created_lead_assignee = target_assignee

        await db.commit()
        await db.refresh(cb)

        is_public = actor_emp_id is None
        try:
            if auto_created_lead_id and auto_created_lead_assignee:
                await notify_staff(
                    db,
                    category="LEAD",
                    event_type="LEAD_ASSIGNED",
                    title=f"New Lead Assigned ({auto_created_lead_id})",
                    body=(
                        f"{clean_name} (Website Property Enquiry) has been assigned to you."
                    ),
                    target_screen="LeadDetail",
                    target_id=auto_created_lead_id,
                    payload={"leadId": auto_created_lead_id},
                    channel_id="propira_assignments",
                    employee_ids=[auto_created_lead_assignee],
                    exclude_employee_id=actor_emp_id,
                    allow_self=is_public,
                )
            elif not (
                cb.assigned_user_id
                and recently_notified_lead_assignee
                and cb.assigned_user_id == recently_notified_lead_assignee
            ):
                await notify_staff(
                    db,
                    category="WEBSITE_FORM",
                    event_type="CALLBACK_RECEIVED",
                    title=f"New Callback Request ({cb.lead_unique_id or cb.callback_id})",
                    body=f"{cb.name} ({cb.mobile_number}) requested a callback.",
                    target_screen="WebsiteForms",
                    target_id=str(cb.callback_id),
                    payload={"initialTab": "callbacks", "callbackId": cb.callback_id},
                    channel_id="propira_assignments",
                    employee_ids=[cb.assigned_user_id] if cb.assigned_user_id else None,
                    role_codes=(
                        None
                        if cb.assigned_user_id
                        else ["SUPER_ADMIN", "ADMIN", "TELECALLER", "SALES_MANAGER"]
                    ),
                    exclude_employee_id=actor_emp_id,
                    allow_self=is_public,
                )
            if db.in_transaction():
                await db.commit()
        except Exception as exc:
            logger.warning("Callback intake notification failed (%s): %s", cb.callback_id, exc)

        return cb

    async def get_dashboard_counts(self, db: AsyncSession, actor: Employee) -> Dict[str, int]:
        now_utc = datetime.now(timezone.utc)
        base = self._scope_filters(actor)

        async def _count(extra: List[Any]) -> int:
            stmt = select(func.count(TblCallback.callback_id)).where(and_(*base, *extra))
            return int((await db.execute(stmt)).scalar() or 0)

        return {
            "new_calls": await _count(self._tab_filters("new", now_utc)),
            "today_calls": await _count(self._tab_filters("today", now_utc)),
            "open_calls": await _count(self._tab_filters("open", now_utc)),
            "missing_calls": await _count(self._tab_filters("missing", now_utc)),
            "converted_leads": await _count(self._tab_filters("converted", now_utc)),
            "all_calls": await _count([]),
            "converted_property": await _count(self._tab_filters("converted_property", now_utc)),
        }

    async def list_callbacks(
        self,
        db: AsyncSession,
        actor: Employee,
        *,
        tab: str = "new",
        search: Optional[str] = None,
        sort_by: str = "created_date",
        order_by: str = "desc",
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[int, List[Dict[str, Any]]]:
        now_utc = datetime.now(timezone.utc)
        conditions = self._scope_filters(actor) + self._tab_filters(tab, now_utc)

        if search and search.strip():
            term = f"%{search.strip()}%"
            conditions.append(
                or_(
                    TblCallback.name.ilike(term),
                    TblCallback.mobile_number.ilike(term),
                    TblCallback.lead_unique_id.ilike(term),
                    TblCallback.property_code.ilike(term),
                    TblCallback.message.ilike(term),
                )
            )

        sort_map = {
            "created_date": TblCallback.created_date,
            "followup_datetime": TblCallback.followup_datetime,
            "name": TblCallback.name,
            "callback_id": TblCallback.callback_id,
        }
        sort_col = sort_map.get(sort_by, TblCallback.created_date)
        order_fn = asc if (order_by or "desc").lower() == "asc" else desc
        order_expr = order_fn(sort_col)
        if sort_by == "followup_datetime":
            order_expr = order_expr.nullslast()

        where_clause = and_(*conditions)
        total_stmt = select(func.count(TblCallback.callback_id)).where(where_clause)
        total = int((await db.execute(total_stmt)).scalar() or 0)

        rows_stmt = (
            select(TblCallback)
            .where(where_clause)
            .order_by(order_expr, desc(TblCallback.callback_id))
            .offset(offset)
            .limit(limit)
        )
        rows = list((await db.execute(rows_stmt)).scalars().all())
        name_map = await self._employee_name_map(db, [r.assigned_user_id for r in rows])

        mobiles = list({r.mobile_number for r in rows if r.mobile_number})
        mobile_counts: Dict[str, int] = {}
        if mobiles:
            cnt_stmt = (
                select(TblCallback.mobile_number, func.count(TblCallback.callback_id))
                .where(
                    TblCallback.deleted_at.is_(None),
                    TblCallback.mobile_number.in_(mobiles),
                )
                .group_by(TblCallback.mobile_number)
            )
            for mob, cnt in (await db.execute(cnt_stmt)).all():
                mobile_counts[mob] = int(cnt or 1)

        items = [
            self._serialize_callback(
                r,
                assigned_user_name=name_map.get(r.assigned_user_id or ""),
                repeat_count=mobile_counts.get(r.mobile_number, 1),
            )
            for r in rows
        ]
        return total, items

    async def get_callback_detail(
        self, db: AsyncSession, actor: Employee, callback_id: int
    ) -> Dict[str, Any]:
        cb = await self._get_scoped_callback(db, actor, callback_id)

        resched_stmt = (
            select(CallbackRescheduleLog)
            .where(CallbackRescheduleLog.callback_id == cb.callback_id)
            .order_by(desc(CallbackRescheduleLog.created_at), desc(CallbackRescheduleLog.id))
        )
        resched_rows = list((await db.execute(resched_stmt)).scalars().all())

        act_stmt = (
            select(CallbackActivity)
            .where(CallbackActivity.callback_id == cb.callback_id)
            .order_by(desc(CallbackActivity.created_at), desc(CallbackActivity.id))
        )
        act_rows = list((await db.execute(act_stmt)).scalars().all())

        emp_ids = [cb.assigned_user_id] + [r.rescheduled_by for r in resched_rows] + [
            a.performed_by for a in act_rows
        ]
        name_map = await self._employee_name_map(db, emp_ids)

        from app.core.rbac import has_permission, is_super_admin
        from app.services.property_service import resolve_linked_property

        linked_property = await resolve_linked_property(
            db,
            property_id=cb.property_id,
            property_code=cb.property_code,
            show_owner_phone=is_super_admin(actor) or has_permission(actor, "properties", "view_all"),
        )
        property_title: Optional[str] = linked_property["title"] if linked_property else None
        if not property_title and cb.property_id:
            prop = (
                await db.execute(select(Property).where(Property.id == cb.property_id))
            ).scalar_one_or_none()
            if prop:
                property_title = prop.title
        elif not property_title and cb.property_code:
            prop = (
                await db.execute(select(Property).where(Property.property_id == cb.property_code))
            ).scalar_one_or_none()
            if prop:
                property_title = prop.title

        detail = self._serialize_callback(
            cb,
            assigned_user_name=name_map.get(cb.assigned_user_id or ""),
            property_title=property_title,
        )
        detail["linked_property"] = linked_property
        detail["reschedule_history"] = [
            {
                "id": r.id,
                "callback_id": r.callback_id,
                "old_followup_datetime": _iso_utc(r.old_followup_datetime),
                "new_followup_datetime": _iso_utc(r.new_followup_datetime),
                "current_update": r.current_update,
                "remark": r.remark,
                "rescheduled_by": r.rescheduled_by,
                "rescheduled_by_name": name_map.get(r.rescheduled_by or "") or r.rescheduled_by,
                "created_at": _iso_utc(r.created_at),
            }
            for r in resched_rows
        ]
        detail["activities"] = [
            {
                "id": a.id,
                "callback_id": a.callback_id,
                "action_type": a.action_type,
                "title": a.title,
                "status_before": a.status_before,
                "status_after": a.status_after,
                "remark": a.remark,
                "performed_by": a.performed_by,
                "performed_by_name": name_map.get(a.performed_by or "") or a.performed_by,
                "created_at": _iso_utc(a.created_at),
            }
            for a in act_rows
        ]
        return detail

    async def log_callback_call(
        self,
        db: AsyncSession,
        actor: Employee,
        callback_id: int,
        *,
        remark: Optional[str] = None,
    ) -> Dict[str, Any]:
        cb = await self._get_scoped_callback(db, actor, callback_id)
        cb.calls_status = 1
        clean_remark = remark.strip() if isinstance(remark, str) and remark.strip() else None
        if clean_remark:
            cb.last_remark = clean_remark

        activity = CallbackActivity(
            callback_id=cb.callback_id,
            action_type="CALL_LOG",
            title="Call Logged",
            status_before=cb.lead_status,
            status_after=cb.lead_status,
            remark=clean_remark or "Call connected",
            performed_by=actor.employee_id,
        )
        db.add(activity)
        await db.commit()
        await db.refresh(cb)

        name_map = await self._employee_name_map(db, [cb.assigned_user_id])
        return self._serialize_callback(cb, assigned_user_name=name_map.get(cb.assigned_user_id or ""))

    async def reschedule_callback(
        self,
        db: AsyncSession,
        actor: Employee,
        callback_id: int,
        *,
        current_update: str,
        remark: str,
        followup_datetime: datetime,
    ) -> Dict[str, Any]:
        cb = await self._get_scoped_callback(db, actor, callback_id)
        self._ensure_open_for_mutation(cb, "reschedule it")

        clean_remark = (remark or "").strip()
        if not clean_remark:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Remark is required for rescheduling.",
            )

        new_dt = _ensure_utc(followup_datetime)
        if new_dt <= datetime.now(timezone.utc):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Schedule Date and Time should be greater than the current date and time.",
            )

        old_dt = _ensure_utc(cb.followup_datetime) if cb.followup_datetime else None
        clean_update = (current_update or "").strip() or None

        log_entry = CallbackRescheduleLog(
            callback_id=cb.callback_id,
            old_followup_datetime=old_dt,
            new_followup_datetime=new_dt,
            current_update=clean_update,
            remark=clean_remark,
            rescheduled_by=actor.employee_id,
        )
        db.add(log_entry)

        cb.followup_datetime = new_dt
        cb.current_update = clean_update
        cb.last_remark = clean_remark

        activity = CallbackActivity(
            callback_id=cb.callback_id,
            action_type="RESCHEDULED",
            title="Rescheduled",
            status_before=cb.lead_status,
            status_after=cb.lead_status,
            remark=f"{clean_update}: {clean_remark}" if clean_update else clean_remark,
            performed_by=actor.employee_id,
        )
        db.add(activity)
        await db.commit()
        await db.refresh(cb)

        name_map = await self._employee_name_map(db, [cb.assigned_user_id])
        return self._serialize_callback(cb, assigned_user_name=name_map.get(cb.assigned_user_id or ""))

    async def change_callback_status(
        self,
        db: AsyncSession,
        actor: Employee,
        callback_id: int,
        *,
        lead_status: int,
        remark: str,
        disqualified_reason: Optional[int] = None,
        calls_status: Optional[int] = None,
    ) -> Dict[str, Any]:
        cb = await self._get_scoped_callback(db, actor, callback_id)
        self._ensure_open_for_mutation(cb, "change its status")

        if lead_status == 5:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Use Convert to Lead to mark a callback as Converted to Lead.",
            )
        if lead_status not in CALLBACK_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid callback status: {lead_status}",
            )

        clean_remark = (remark or "").strip()
        if not clean_remark:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Remark is required when changing callback status.",
            )

        if lead_status == 2:
            if disqualified_reason is None or disqualified_reason not in DISQUALIFIED_REASONS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="A valid disqualified_reason (1..7) is required when marking Disqualified.",
                )
            cb.disqualified_reason = disqualified_reason
        else:
            cb.disqualified_reason = 0

        status_before = cb.lead_status
        cb.lead_status = lead_status
        cb.last_remark = clean_remark
        if calls_status is not None:
            cb.calls_status = calls_status

        if lead_status in (2, 3, 6):
            cb.lead_open = 0
        if lead_status == 6:
            cb.lead_converted = 1

        activity = CallbackActivity(
            callback_id=cb.callback_id,
            action_type="STATUS_CHANGED",
            title=f"Status Changed to {CALLBACK_STATUSES[lead_status]}",
            status_before=status_before,
            status_after=lead_status,
            remark=clean_remark,
            performed_by=actor.employee_id,
        )
        db.add(activity)
        await db.commit()
        await db.refresh(cb)

        name_map = await self._employee_name_map(db, [cb.assigned_user_id])
        return self._serialize_callback(cb, assigned_user_name=name_map.get(cb.assigned_user_id or ""))

    async def transfer_callback(
        self,
        db: AsyncSession,
        actor: Employee,
        callback_id: int,
        *,
        assigned_user_id: str,
        remark: str,
    ) -> Dict[str, Any]:
        cb = await self._get_scoped_callback(db, actor, callback_id)
        self._ensure_open_for_mutation(cb, "transfer it")

        target_emp = await self._get_active_employee(
            db, assigned_user_id, label="Target assignee"
        )

        clean_remark = (remark or "").strip()
        if not clean_remark:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Remark is required for transferring a callback.",
            )

        prev_assignee = cb.assigned_user_id
        status_before = cb.lead_status
        cb.assigned_user_id = target_emp.employee_id
        cb.lead_status = 0
        cb.calls_status = 0
        cb.last_remark = clean_remark

        activity = CallbackActivity(
            callback_id=cb.callback_id,
            action_type="TRANSFERRED",
            title="Transferred",
            status_before=status_before,
            status_after=0,
            remark=f"Transferred to {target_emp.name} ({target_emp.employee_id}): {clean_remark}",
            performed_by=actor.employee_id,
        )
        db.add(activity)
        await db.commit()
        await db.refresh(cb)

        if cb.assigned_user_id and cb.assigned_user_id != prev_assignee:
            try:
                await notify_staff(
                    db,
                    category="WEBSITE_FORM",
                    event_type="CALLBACK_TRANSFERRED",
                    title=f"Callback Transferred ({cb.lead_unique_id or cb.callback_id})",
                    body=f"Callback from {cb.name} ({cb.mobile_number}) has been transferred to you.",
                    target_screen="WebsiteForms",
                    target_id=str(cb.callback_id),
                    payload={"initialTab": "callbacks", "callbackId": cb.callback_id},
                    channel_id="propira_assignments",
                    employee_ids=[cb.assigned_user_id],
                    exclude_employee_id=actor.employee_id,
                )
                if db.in_transaction():
                    await db.commit()
            except Exception as exc:
                logger.warning("Callback transfer notification failed (%s): %s", cb.callback_id, exc)

        return self._serialize_callback(cb, assigned_user_name=target_emp.name)

    async def reopen_callback(
        self,
        db: AsyncSession,
        actor: Employee,
        callback_id: int,
        *,
        remark: Optional[str] = None,
    ) -> Dict[str, Any]:
        cb = await self._get_scoped_callback(db, actor, callback_id)
        if cb.lead_status in CLOSED_TERMINAL_STATUSES or cb.lead_converted == 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Converted callbacks cannot be reopened.",
            )
        if cb.lead_open == 1 or cb.lead_status not in (2, 3):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only closed Disqualified or Solved callbacks can be reopened.",
            )

        status_before = cb.lead_status
        cb.lead_open = 1
        cb.lead_status = 1
        cb.disqualified_reason = 0
        clean_remark = remark.strip() if isinstance(remark, str) and remark.strip() else None
        if clean_remark:
            cb.last_remark = clean_remark

        activity = CallbackActivity(
            callback_id=cb.callback_id,
            action_type="REOPENED",
            title="Reopened",
            status_before=status_before,
            status_after=1,
            remark=clean_remark or "Callback reopened",
            performed_by=actor.employee_id,
        )
        db.add(activity)
        await db.commit()
        await db.refresh(cb)

        name_map = await self._employee_name_map(db, [cb.assigned_user_id])
        return self._serialize_callback(cb, assigned_user_name=name_map.get(cb.assigned_user_id or ""))

    async def convert_callback_to_lead(
        self,
        db: AsyncSession,
        actor: Employee,
        callback_id: int,
        *,
        customer_type: str,
        name: str,
        email: Optional[str],
        mobile: str,
        alternate_mobile: Optional[str],
        address: str,
        refer_by_relation: Optional[str],
        refer_by_name: Optional[str],
        refer_by_mobile: Optional[str],
        source: str,
        assigned_to: Optional[str],
    ) -> Dict[str, Any]:
        cb = await self._get_scoped_callback(db, actor, callback_id)
        self._ensure_open_for_mutation(cb, "convert it to a lead")

        linked_inquiry: Optional[WebsiteInquiry] = None
        if cb.website_inquiry_id:
            linked_inquiry = (
                await db.execute(
                    select(WebsiteInquiry).where(WebsiteInquiry.id == cb.website_inquiry_id)
                )
            ).scalar_one_or_none()
            if linked_inquiry and linked_inquiry.is_converted:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Website inquiry #{linked_inquiry.id} is already converted to lead {linked_inquiry.converted_lead_id}",
                )

        explicit_assignee = (
            assigned_to.strip()
            if isinstance(assigned_to, str) and assigned_to.strip()
            else None
        )
        if explicit_assignee is not None:
            valid_assignee = await self._get_active_employee(
                db, explicit_assignee, label="Assignee"
            )
            final_assignee = valid_assignee.employee_id
        else:
            final_assignee = cb.assigned_user_id or actor.employee_id

        lead_id = await get_next_lead_id(db)
        clean_digits = _clean_mobile_digits(mobile or cb.mobile_number)
        norm_mobile = normalize_phone(clean_digits)[:15]
        clean_name = (name or cb.name).strip()[:255]
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Customer name is required.",
            )
        lead_type = ((customer_type or "BUY").strip().upper() or "BUY")[:32]
        clean_source = ((source or "Website Callback").strip() or "Website Callback")[:64]
        clean_address = address.strip() if isinstance(address, str) and address.strip() else None
        clean_email = email.strip()[:255] if isinstance(email, str) and email.strip() else None

        # First-recorded wins: match any active lead by mobile variants (never overwrite name or owner)
        cb_digits_10 = norm_mobile[-10:] if len(norm_mobile) >= 10 else norm_mobile
        cb_mobile_variants = list(
            {
                v
                for v in (
                    norm_mobile,
                    f"+{norm_mobile}",
                    cb_digits_10,
                    f"0{cb_digits_10}",
                    f"+91{cb_digits_10}",
                )
                if v
            }
        )
        existing_res = await db.execute(
            select(Lead)
            .where(
                Lead.mobile.in_(cb_mobile_variants),
                Lead.deleted_at.is_(None),
            )
            .order_by(desc(Lead.created_at))
        )
        existing_lead = existing_res.scalars().first()
        if existing_lead:
            # Preserve first-recorded customer name & owner; only enrich missing contact fields.
            if not existing_lead.full_name and clean_name:
                existing_lead.full_name = clean_name
            if not existing_lead.email and clean_email:
                existing_lead.email = clean_email
            if clean_address and not existing_lead.preferred_locality:
                existing_lead.preferred_locality = clean_address[:100]
            existing_lead.updated_at = datetime.now(timezone.utc)
            db.add(
                LeadActivity(
                    lead_id=existing_lead.lead_id,
                    action_type="REPEAT_INQUIRY",
                    outcome="Existing Request Updated",
                    note=(
                        f"Repeat inquiry for {cb.property_code or 'general requirement'} "
                        f"via callback {cb.lead_unique_id or cb.callback_id}; "
                        f"linked to existing lead (first-recorded name & owner preserved)"
                    ),
                    logged_by=actor.employee_id,
                    performed_by=actor.employee_id,
                )
            )

            status_before = cb.lead_status
            cb.lead_status = 5
            cb.lead_converted = 1
            cb.lead_open = 0
            cb.converted_lead_id = existing_lead.lead_id
            db.add(
                CallbackActivity(
                    callback_id=cb.callback_id,
                    action_type="CONVERTED",
                    title="Converted to Existing Lead",
                    status_before=status_before,
                    status_after=5,
                    remark=f"Linked to existing lead {existing_lead.lead_id}",
                    performed_by=actor.employee_id,
                )
            )

            if linked_inquiry:
                linked_inquiry.is_converted = True
                linked_inquiry.converted_lead_id = existing_lead.lead_id
                linked_inquiry.converted_by_emp_id = actor.employee_id
                linked_inquiry.converted_at = datetime.now(timezone.utc)

            tbl_existing = (
                await db.execute(
                    select(TblLead).where(
                        TblLead.lead_unique_id == existing_lead.lead_id,
                        TblLead.deleted_at.is_(None),
                    )
                )
            ).scalars().first()
            if tbl_existing is None:
                tbl_existing = TblLead(
                    lead_unique_id=existing_lead.lead_id,
                    contact_name=clean_name,
                    mobile=norm_mobile,
                    email=existing_lead.email,
                    address=clean_address or existing_lead.preferred_locality,
                    lead_table_name=lead_type,
                    lead_source_id=4,
                    property_id=cb.property_id or 0,
                    property_idno=cb.property_code or existing_lead.related_listing_id,
                    indv_property_address=clean_address or existing_lead.preferred_locality,
                    reference_relation_by=refer_by_relation,
                    refer_by_name=refer_by_name,
                    refer_by_mobile=refer_by_mobile,
                    alternate_contact_mobile=alternate_mobile,
                    lead_remark=cb.last_remark or cb.message,
                    calls_status=cb.calls_status,
                    lead_status=0,
                    stage=1,
                    lead_open=1,
                    rating=3,
                    create_by=actor.employee_id,
                )
                db.add(tbl_existing)

            await db.commit()
            await db.refresh(cb)
            name_map = await self._employee_name_map(db, [cb.assigned_user_id])
            return {
                "lead_id": existing_lead.lead_id,
                "is_duplicate": True,
                "warning": (
                    f"Customer already exists as {existing_lead.lead_id}. "
                    "First-recorded name and owner have been preserved."
                ),
                "tbl_lead_id": tbl_existing.leads_id if tbl_existing else None,
                "callback": self._serialize_callback(
                    cb, assigned_user_name=name_map.get(cb.assigned_user_id or "")
                ),
            }

        new_lead = Lead(
            lead_id=lead_id,
            full_name=clean_name,
            mobile=norm_mobile,
            email=clean_email,
            lead_type=lead_type,
            source=clean_source,
            related_listing_id=cb.property_code,
            assigned_to=final_assignee,
            stage="NEW",
            preferred_locality=clean_address[:100] if clean_address else None,
            is_untouched=True,
            is_duplicate=False,
            is_test=False,
        )
        db.add(new_lead)

        tbl_lead = TblLead(
            lead_unique_id=lead_id,
            contact_name=clean_name,
            mobile=norm_mobile,
            email=new_lead.email,
            address=clean_address,
            lead_table_name=lead_type,
            lead_source_id=4,
            property_id=cb.property_id or 0,
            property_idno=cb.property_code,
            indv_property_address=clean_address,
            reference_relation_by=refer_by_relation,
            refer_by_name=refer_by_name,
            refer_by_mobile=refer_by_mobile,
            alternate_contact_mobile=alternate_mobile,
            lead_remark=cb.last_remark or cb.message,
            calls_status=cb.calls_status,
            lead_status=0,
            stage=1,
            lead_open=1,
            rating=3,
            create_by=actor.employee_id,
        )
        db.add(tbl_lead)
        await db.flush()

        lead_activity = LeadActivity(
            lead_id=lead_id,
            action_type="CONVERSION",
            outcome="Callback Converted",
            note=f"Converted from Callback {cb.lead_unique_id}",
            logged_by=actor.employee_id,
            performed_by=actor.employee_id,
        )
        db.add(lead_activity)

        status_before = cb.lead_status
        cb.lead_status = 5
        cb.lead_converted = 1
        cb.lead_open = 0
        cb.converted_lead_id = lead_id

        cb_activity = CallbackActivity(
            callback_id=cb.callback_id,
            action_type="CONVERTED",
            title="Converted to Lead",
            status_before=status_before,
            status_after=5,
            remark=f"Converted to Lead {lead_id}",
            performed_by=actor.employee_id,
        )
        db.add(cb_activity)

        if linked_inquiry:
            linked_inquiry.is_converted = True
            linked_inquiry.converted_lead_id = lead_id
            linked_inquiry.converted_by_emp_id = actor.employee_id
            linked_inquiry.converted_at = datetime.now(timezone.utc)

        await db.commit()
        await db.refresh(cb)

        name_map = await self._employee_name_map(db, [cb.assigned_user_id])
        return {
            "lead_id": lead_id,
            "tbl_lead_id": tbl_lead.leads_id,
            "callback": self._serialize_callback(
                cb, assigned_user_name=name_map.get(cb.assigned_user_id or "")
            ),
        }

    async def export_callbacks_xls(
        self,
        db: AsyncSession,
        actor: Employee,
        *,
        tab: str = "all",
        search: Optional[str] = None,
        sort_by: str = "created_date",
        order_by: str = "desc",
    ) -> str:
        _, items = await self.list_callbacks(
            db,
            actor,
            tab=tab,
            search=search,
            sort_by=sort_by,
            order_by=order_by,
            limit=5000,
            offset=0,
        )
        headers = [
            "Request ID",
            "Customer Name",
            "Phone Code",
            "Mobile Number",
            "Status",
            "Call Connected",
            "Open State",
            "Assigned To",
            "Current Update",
            "Last Remark",
            "Follow-up Datetime",
            "Property Code",
            "Converted Lead ID",
            "Created Date",
        ]
        header_cells = "".join(f"<th>{html.escape(h)}</th>" for h in headers)
        rows_html: List[str] = []
        for item in items:
            vals = [
                item.get("lead_unique_id") or "",
                item.get("name") or "",
                item.get("phone_code") or "+91",
                item.get("mobile_number") or "",
                item.get("status_label") or "",
                "Yes" if item.get("calls_status") == 1 else "No",
                "Open" if item.get("lead_open") == 1 else "Closed",
                item.get("assigned_user_name") or item.get("assigned_user_id") or "Unassigned",
                item.get("current_update") or "",
                item.get("last_remark") or "",
                item.get("followup_datetime") or "",
                item.get("property_code") or "",
                item.get("converted_lead_id") or "",
                item.get("created_date") or "",
            ]
            cells = "".join(f"<td>{html.escape(str(v))}</td>" for v in vals)
            rows_html.append(f"<tr>{cells}</tr>")

        return (
            "<html><head><meta charset='UTF-8'></head><body>"
            "<table border='1'>"
            f"<thead><tr>{header_cells}</tr></thead>"
            f"<tbody>{''.join(rows_html)}</tbody>"
            "</table></body></html>"
        )


callback_service = CallbackService()
