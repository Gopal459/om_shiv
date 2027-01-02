from __future__ import annotations
import re
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any, Tuple, Union
from fastapi import APIRouter, Depends, Query, Request, status, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy import select, and_, or_, desc, asc, text

from app.core.database import get_db
from app.core.rbac import (
    can_view_all_leads,
    get_current_employee,
    has_permission,
    is_restricted_lead_viewer,
    is_super_admin,
    mask_phone,
    require_permission,
)
from app.core.security import decode_access_token
from app.models.leads import Lead, LeadActivity, LeadActionLog, TblLead, LeadSequence
from app.models.identity import Employee, Team
from app.models.franchise import ChannelPartner
from app.models.properties import Property
from app.models.callbacks import TblCallback
from app.models.inquiries import WebsiteInquiry
from app.schemas.tbl_property_schemas import TblPropertyCreateRequest
from app.services.assignment_service import resolve_assignee_for_lead
from app.services.callback_service import _iso_utc
from app.services.property_service import create_tbl_property
from app.services.notifications.staff_notification_service import notify_staff
from app.repositories import lead_repo
from app.services.pipeline_service import pipeline_service

router = APIRouter()
security = HTTPBearer(auto_error=False)


LEAD_SOURCES_MAP = {
    1: "Website Inbound Inquiry",
    2: "Builder Project Landing",
    3: "Franchisee / Agent Direct",
    4: "Request a Callback Form",
    5: "Report a Problem Form",
    6: "Bulk CSV / Portal Import",
    7: "Newspaper Advertisement",
    8: "Facebook Ad Campaign",
    9: "Google Search Ad",
    10: "Poster & Hoarding",
    11: "Direct Incoming Call",
    12: "Office Walk-in",
    13: "YouTube Channel",
    14: "Instagram Reel / Post",
    15: "WhatsApp Business",
    16: "Referral / Channel Partner",
    17: "MagicBricks Sync",
    18: "99acres Sync",
    19: "Housing.com Sync",
    20: "SMS Marketing Blast",
    21: "Email Newsletter",
    22: "Property Expo / Exhibition",
    23: "Telecaller Cold Outreach",
    24: "Other Inbound Source",
}


# --- Pydantic Schemas ---

class LeadActionCreate(BaseModel):
    action_type: str = Field(..., description="CALL, WHATSAPP, VISIT, MEETING, NOTE, TRANSFER, REQUIREMENT")
    outcome: Optional[str] = Field(None, description="Action outcome (e.g. Connected, Ringing, Visited)")
    note: Optional[str] = Field(None, description="Notes on the action")
    next_action: Optional[str] = Field(None, description="Recommended next step")
    stage: Optional[str] = Field(None, description="Target stage (e.g. CONNECTED, QUALIFIED, LOST)")
    temperature: Optional[str] = Field(None, description="Lead temperature: HOT, WARM, COLD")
    follow_up_date: Optional[datetime] = Field(None, description="Follow-up scheduled datetime (UTC)")
    lost_reason: Optional[str] = Field(None, description="Mandatory reason if transitioning to LOST")
    deal_final_price: Optional[float] = Field(None, ge=0, description="Optional updated customer budget in INR")


class LeadActivityResponse(BaseModel):
    id: int
    lead_id: str
    action_type: str
    outcome: Optional[str] = None
    note: Optional[str] = None
    next_action: Optional[str] = None
    follow_up_date: Optional[datetime] = None
    stage_before: Optional[str] = None
    stage_after: Optional[str] = None
    temperature: Optional[str] = None
    logged_by: Optional[str] = None
    performed_by: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class LeadDetailResponse(BaseModel):
    id: int
    lead_id: str
    full_name: str
    mobile: str
    email: Optional[str] = None
    lead_type: str
    source: str
    assigned_to: Optional[str] = None
    assigned_to_name: Optional[str] = None
    stage: str
    temperature: Optional[str] = None
    follow_up_date: Optional[datetime] = None
    last_contacted_at: Optional[datetime] = None
    lost_reason: Optional[str] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    preferred_city: Optional[str] = None
    preferred_locality: Optional[str] = None
    is_untouched: bool = False
    is_duplicate: bool = False
    is_test: bool = False
    created_at: datetime
    updated_at: datetime
    activities: List[LeadActivityResponse] = []

    # Dynamic & tbl_leads integrated fields
    property_id: Optional[int] = 0
    property_idno: Optional[str] = None
    related_listing_id: Optional[str] = None
    indv_property_address: Optional[str] = None
    deal_final_price: Optional[float] = 0.0
    dealer_have: Optional[int] = 0
    customer_type: Optional[str] = "USER"
    lead_status_num: Optional[int] = 0
    stage_num: Optional[int] = 1
    rating_num: Optional[int] = 3
    lead_source_id: Optional[int] = 1
    lead_source_name: Optional[str] = None
    alternate_contact_mobile: Optional[str] = None
    reference_relation_by: Optional[str] = None
    refer_by_name: Optional[str] = None
    refer_by_mobile: Optional[str] = None
    assign_franch_id: Optional[int] = 0
    assign_franchstaff_id: Optional[int] = 0
    lead_remark: Optional[str] = None
    registry_date: Optional[datetime] = None
    deal_date: Optional[datetime] = None
    opportunity_converted: Optional[int] = 0
    opportunity_id: Optional[int] = 0
    linked_property: Optional[Dict[str, Any]] = None

    model_config = {"from_attributes": True}


def get_actor_from_token(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> str:
    """Require authenticated employee_id from Bearer JWT token."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    try:
        payload = decode_access_token(credentials.credentials)
        sub = payload.get("sub") or payload.get("employee_id")
        if sub:
            return str(sub)
    except Exception:
        pass
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token",
    )


async def find_lead_by_id_or_lead_id(db: AsyncSession, lead_identifier: str) -> Optional[Lead]:
    """Helper delegating to LeadRepository."""
    return await lead_repo.get_by_id_or_lead_id(db, lead_identifier)


ALLOWED_CUSTOMER_TYPES = {"USER", "INVESTOR", "BROKER"}
ALLOWED_REFERENCE_TYPES = {
    "CLIENT": "Client",
    "RELATIVE": "Relative",
    "EMPLOYEE": "Employee",
}


class LeadCreateManual(BaseModel):
    contact_name: str = Field(..., description="Lead contact name")
    mobile: str = Field(..., description="Mobile number")
    email: Optional[str] = None
    address: Optional[str] = None
    lead_type: Optional[str] = "BUY"
    customer_type: str = Field(default="USER", description="USER, INVESTOR, or BROKER")
    assigned_to: Optional[str] = Field(default=None, description="Optional Employee ID to assign lead")
    lead_source_id: Optional[int] = 1
    source: Optional[str] = None
    city: Optional[str] = None
    budget: Optional[float] = None
    cp_id: Optional[int] = None
    rating: Optional[int] = 3
    indv_property_address: Optional[str] = None
    lead_remark: Optional[str] = None
    deal_final_price: Optional[float] = 0.0
    reference_type: Optional[str] = Field(default=None, description="Client, Relative, or Employee")
    refer_by_name: Optional[str] = None
    refer_by_mobile: Optional[str] = None
    allow_duplicate: bool = Field(default=False, description="Allow creating lead even if mobile already exists")

    @field_validator("mobile", mode="before")
    @classmethod
    def validate_mobile_digits(cls, v: Any) -> str:
        digits = "".join(filter(str.isdigit, str(v or "")))
        if digits.startswith("0") and len(digits) == 11:
            digits = digits[1:]
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        if len(digits) != 10:
            raise ValueError("Mobile number must be a valid 10-digit number")
        return digits

    @field_validator("customer_type", mode="before")
    @classmethod
    def validate_customer_type(cls, v: Any) -> str:
        if v is None or (isinstance(v, str) and not v.strip()):
            return "USER"
        norm = str(v).strip().upper()
        if norm not in ALLOWED_CUSTOMER_TYPES:
            raise ValueError("customer_type must be USER, INVESTOR, or BROKER")
        return norm

    @field_validator("reference_type", mode="before")
    @classmethod
    def validate_reference_type(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        if not s:
            return None
        norm = ALLOWED_REFERENCE_TYPES.get(s.upper())
        if not norm:
            raise ValueError("reference_type must be Client, Relative, or Employee")
        return norm

    @field_validator("mobile", mode="before")
    @classmethod
    def validate_mobile(cls, v: Any) -> str:
        if v is None:
            raise ValueError("Mobile number is required")
        digits = "".join(filter(str.isdigit, str(v)))
        if digits.startswith("0") and len(digits) == 11:
            digits = digits[1:]
        if digits.startswith("91") and len(digits) == 12:
            digits = digits[2:]
        if len(digits) != 10 or digits[0] not in "6789":
            raise ValueError("Mobile number must be a valid 10-digit Indian mobile number starting with 6-9")
        return f"91{digits}"

    @field_validator("assigned_to", "refer_by_name", "refer_by_mobile", mode="before")
    @classmethod
    def clean_optional_strings(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        return s or None


class LeadBulkReassign(BaseModel):
    lead_ids: List[str] = Field(..., min_length=1)
    assigned_to: str = Field(..., min_length=1)
    remark: Optional[str] = None


@router.post(
    "/bulk-reassign",
    status_code=status.HTTP_200_OK,
    summary="Bulk reassign multiple leads to a staff member with audit logging",
)
async def bulk_reassign_leads(
    payload: LeadBulkReassign,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "reassign")),
) -> Dict[str, Any]:
    target_emp = (
        await db.execute(
            select(Employee).where(
                Employee.employee_id == payload.assigned_to.strip(),
                Employee.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if not target_emp:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Target employee {payload.assigned_to} not found.",
        )
    if not target_emp.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Target employee {target_emp.name} is inactive.",
        )

    from app.models import AuditLog

    now = datetime.now(timezone.utc)
    updated_ids: List[str] = []
    reassigned_notifications: List[Tuple[str, str]] = []
    seen_codes: set[str] = set()
    for raw_lid in payload.lead_ids:
        lid = str(raw_lid).strip()
        if not lid:
            continue
        modern_lead, tbl_lead = await _resolve_lead_pair(db, lid)
        if not tbl_lead and not modern_lead:
            continue
        lead_code = modern_lead.lead_id if modern_lead else (tbl_lead.lead_unique_id or lid)
        if lead_code in seen_codes:
            continue
        seen_codes.add(lead_code)

        prev_assigned = modern_lead.assigned_to if modern_lead else None
        prev_staff_pk = int(tbl_lead.assign_franchstaff_id or 0) if tbl_lead else 0
        did_change = (
            prev_assigned != target_emp.employee_id
            if modern_lead
            else prev_staff_pk != target_emp.id
        )

        if tbl_lead:
            tbl_lead.assign_franchstaff_id = target_emp.id
            tbl_lead.assignfranchiseestaff_date = _to_naive_utc(now)
        if modern_lead:
            modern_lead.assigned_to = target_emp.employee_id
            modern_lead.updated_at = now
            db.add(
                LeadActivity(
                    lead_id=modern_lead.lead_id,
                    action_type="TRANSFER",
                    outcome="Bulk Reassigned",
                    note=payload.remark or f"Bulk reassigned to {target_emp.name} ({target_emp.employee_id})",
                    logged_by=actor.employee_id,
                    performed_by=actor.employee_id,
                )
            )
        updated_ids.append(lead_code)
        if did_change:
            lead_name = (
                (modern_lead.full_name if modern_lead else None)
                or (tbl_lead.contact_name if tbl_lead else None)
                or "Client"
            )
            reassigned_notifications.append((lead_code, lead_name))

    db.add(
        AuditLog(
            entity_name="leads",
            entity_id=",".join(updated_ids[:20]),
            action="BULK_REASSIGN",
            performed_by=actor.employee_id,
            new_state={
                "lead_ids": updated_ids,
                "assigned_to": target_emp.employee_id,
                "assigned_to_name": target_emp.name,
                "remark": payload.remark,
            },
        )
    )
    await db.commit()

    if reassigned_notifications:
        try:
            reassigned_by_emp: Dict[str, List[Tuple[str, str]]] = {
                target_emp.employee_id: reassigned_notifications
            }
            for emp_id, emp_leads in reassigned_by_emp.items():
                count = len(emp_leads)
                if count <= 3:
                    for lead_code, lead_name in emp_leads:
                        await notify_staff(
                            db,
                            category="LEAD",
                            event_type="LEAD_REASSIGNED",
                            title=f"Lead Reassigned ({lead_code})",
                            body=f"{lead_name} ({lead_code}) has been reassigned to you.",
                            target_screen="LeadDetail",
                            target_id=lead_code,
                            payload={"leadId": lead_code},
                            channel_id="propira_assignments",
                            employee_ids=[emp_id],
                            exclude_employee_id=actor.employee_id,
                        )
                else:
                    preview = ", ".join(f"{name} ({code})" for code, name in emp_leads[:3])
                    remaining = count - 3
                    await notify_staff(
                        db,
                        category="LEAD",
                        event_type="LEAD_BULK_ASSIGNED",
                        title=f"{count} Leads Assigned to You",
                        body=f"{count} leads have been reassigned to you ({preview}, and {remaining} more).",
                        target_screen="LeadsTab",
                        target_id=None,
                        payload={
                            "count": count,
                            "leadIds": [code for code, _ in emp_leads[:20]],
                        },
                        channel_id="propira_assignments",
                        employee_ids=[emp_id],
                        exclude_employee_id=actor.employee_id,
                    )
            if db.in_transaction():
                await db.commit()
        except Exception:
            pass

    return {
        "status": "success",
        "updated_count": len(updated_ids),
        "updated_lead_ids": updated_ids,
        "assigned_to": target_emp.employee_id,
        "assigned_to_name": target_emp.name,
    }


class LeadImportBulk(BaseModel):
    leads: List[Dict[str, Any]]


class LeadStagePatch(BaseModel):
    lead_status: Optional[int] = None
    stage: Optional[Union[int, str]] = None
    remark: Optional[str] = None


class LeadAssignPatch(BaseModel):
    assigned_to: Optional[str] = None
    assign_franch_id: Optional[int] = None
    assign_franchstaff_id: Optional[int] = None
    remark: Optional[str] = None


def normalize_phone(phone: str) -> str:
    cleaned = "".join(filter(str.isdigit, str(phone)))
    if cleaned.startswith("0") and len(cleaned) == 11:
        cleaned = cleaned[1:]
    if len(cleaned) == 10:
        return f"91{cleaned}"
    if cleaned.startswith("91") and len(cleaned) == 12:
        return cleaned
    return cleaned or "919999999999"


async def generate_lead_id(db: AsyncSession) -> str:
    year = datetime.now(timezone.utc).year
    res = await db.execute(select(LeadSequence).where(LeadSequence.year == year))
    seq = res.scalar_one_or_none()
    if not seq:
        seq = LeadSequence(year=year, last_sequence=1)
        db.add(seq)
    else:
        seq.last_sequence += 1
    await db.flush()
    return f"OB-{year}-{seq.last_sequence:06d}"


async def find_tbl_lead_by_id_or_unique_id(db: AsyncSession, identifier: str) -> Optional[TblLead]:
    stmt = select(TblLead).where(TblLead.lead_unique_id == identifier, TblLead.deleted_at.is_(None))
    res = await db.execute(stmt)
    lead = res.scalar_one_or_none()
    if lead:
        return lead
    m = re.match(r"^(?:LEAD-|PR)?(\d+)$", str(identifier).strip(), flags=re.IGNORECASE)
    if m:
        stmt_pk = select(TblLead).where(TblLead.leads_id == int(m.group(1)), TblLead.deleted_at.is_(None))
        res_pk = await db.execute(stmt_pk)
        return res_pk.scalar_one_or_none()
    return None


async def _resolve_lead_pair(db: AsyncSession, identifier: str) -> Tuple[Optional[Lead], Optional[TblLead]]:
    """Resolve paired (Lead, TblLead) without cross-linking colliding numeric PKs."""
    ident = str(identifier).strip()

    # 1. Exact string-key match first (never collides on numeric PKs)
    m_res = await db.execute(
        select(Lead)
        .options(selectinload(Lead.activities))
        .execution_options(populate_existing=True)
        .where(Lead.lead_id == ident, Lead.deleted_at.is_(None))
    )
    lead = m_res.scalar_one_or_none()

    t_res = await db.execute(
        select(TblLead).where(TblLead.lead_unique_id == ident, TblLead.deleted_at.is_(None))
    )
    tbl_lead = t_res.scalar_one_or_none()

    # 2. Synthetic prefix (LEAD-<pk>, PR<pk>) or numeric PK lookup on a single canonical row
    if not lead and not tbl_lead:
        m_pref = re.match(r"^(?:LEAD-|PR)(\d+)$", ident, flags=re.IGNORECASE)
        if m_pref:
            pk = int(m_pref.group(1))
            t_res = await db.execute(select(TblLead).where(TblLead.leads_id == pk, TblLead.deleted_at.is_(None)))
            tbl_lead = t_res.scalar_one_or_none()
        elif ident.isdigit():
            pk = int(ident)
            t_res = await db.execute(select(TblLead).where(TblLead.leads_id == pk, TblLead.deleted_at.is_(None)))
            tbl_lead = t_res.scalar_one_or_none()
            if not tbl_lead:
                m_res = await db.execute(
                    select(Lead)
                    .options(selectinload(Lead.activities))
                    .execution_options(populate_existing=True)
                    .where(Lead.id == pk, Lead.deleted_at.is_(None))
                )
                lead = m_res.scalar_one_or_none()

    # 3. Pair strictly via shared string business key
    if not lead and tbl_lead and tbl_lead.lead_unique_id:
        p_res = await db.execute(
            select(Lead)
            .options(selectinload(Lead.activities))
            .execution_options(populate_existing=True)
            .where(Lead.lead_id == tbl_lead.lead_unique_id, Lead.deleted_at.is_(None))
        )
        lead = p_res.scalar_one_or_none()
    if not tbl_lead and lead and lead.lead_id:
        tp_res = await db.execute(
            select(TblLead).where(TblLead.lead_unique_id == lead.lead_id, TblLead.deleted_at.is_(None))
        )
        tbl_lead = tp_res.scalar_one_or_none()

    return lead, tbl_lead


async def _get_actor_scope(
    db: AsyncSession,
    actor: Employee,
) -> Tuple[bool, set[str], set[int], Optional[int], bool]:
    """
    Returns (view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, restricted_viewer).
    """
    view_all = can_view_all_leads(actor)
    restricted = is_restricted_lead_viewer(actor)
    allowed_emp_ids = {actor.employee_id}
    allowed_emp_int_ids = {actor.id}

    if not view_all:
        team_res = await db.execute(
            select(Team.id).where(
                Team.leader_employee_id == actor.employee_id,
                Team.deleted_at.is_(None),
                Team.is_active.is_(True),
            )
        )
        led_team_ids = [r[0] for r in team_res.all()]
        if led_team_ids:
            m_res = await db.execute(
                select(Employee.employee_id, Employee.id).where(
                    Employee.team_id.in_(led_team_ids),
                    Employee.deleted_at.is_(None),
                )
            )
            for eid, int_id in m_res.all():
                allowed_emp_ids.add(eid)
                allowed_emp_int_ids.add(int_id)

    cp_id = (
        await db.execute(
            select(ChannelPartner.id).where(
                ChannelPartner.employee_id == actor.employee_id,
                ChannelPartner.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()

    return view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, restricted


_DEAD_LEAD_STAGES = {"DEAD", "LOST", "DISQUALIFIED"}


def _is_dead_lead(lead: Optional[Lead], tbl_lead: Optional[TblLead]) -> bool:
    """True if a lead has been marked Dead / Lost / Disqualified."""
    if tbl_lead is not None and int(getattr(tbl_lead, "lead_status", 0) or 0) == 2:
        return True
    if lead is not None and (lead.stage or "").strip().upper() in _DEAD_LEAD_STAGES:
        return True
    return False


def _is_lead_visible(
    lead: Optional[Lead],
    tbl_lead: Optional[TblLead],
    actor: Employee,
    view_all: bool,
    allowed_emp_ids: set[str],
    allowed_emp_int_ids: set[int],
    cp_id: Optional[int],
) -> bool:
    if view_all:
        return True
    # Dead / Disqualified leads are removed from salesperson views (retained for Super Admin / Managers)
    if _is_dead_lead(lead, tbl_lead):
        return False
    if lead:
        if lead.assigned_to and lead.assigned_to in allowed_emp_ids:
            return True
        if cp_id is not None and lead.partner_id == cp_id:
            return True
    if tbl_lead:
        if tbl_lead.assign_franchstaff_id and tbl_lead.assign_franchstaff_id in allowed_emp_int_ids:
            return True
        if tbl_lead.create_by and tbl_lead.create_by in allowed_emp_ids:
            return True
    return False


def _redact_lead_dict(d: Dict[str, Any], restricted: bool) -> Dict[str, Any]:
    """Mask buyer phones and strip internal notes for CP / restricted viewers."""
    if not restricted:
        return d
    if d.get("mobile"):
        d["mobile"] = mask_phone(d["mobile"])
    if d.get("alternate_contact_mobile"):
        d["alternate_contact_mobile"] = mask_phone(d["alternate_contact_mobile"])
    if d.get("refer_by_mobile"):
        d["refer_by_mobile"] = mask_phone(d["refer_by_mobile"])
    d["mobile_masked"] = True
    if "lead_remark" in d:
        d["lead_remark"] = None
    if "internal_notes" in d:
        d["internal_notes"] = None
    if "lost_reason" in d:
        d["lost_reason"] = None
    if isinstance(d.get("activities"), list):
        d["activities"] = [
            {
                **a,
                "note": None,
            }
            for a in d["activities"]
        ]
    return d


@router.get(
    "/duplicates",
    status_code=status.HTTP_200_OK,
    summary="Admin duplicate lead report (leads with blocked REPEAT_INQUIRY submissions)",
)
async def list_duplicate_leads_report(
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "view_all")),
) -> Dict[str, Any]:
    rows = (
        await db.execute(
            select(LeadActivity)
            .where(LeadActivity.action_type == "REPEAT_INQUIRY")
            .order_by(desc(LeadActivity.created_at), desc(LeadActivity.id))
            .limit(limit * 5)
        )
    ).scalars().all()
    lead_ids = list({r.lead_id for r in rows if r.lead_id})
    leads_by_id: Dict[str, Lead] = {}
    if lead_ids:
        l_rows = (
            await db.execute(select(Lead).where(Lead.lead_id.in_(lead_ids), Lead.deleted_at.is_(None)))
        ).scalars().all()
        leads_by_id = {l.lead_id: l for l in l_rows}
    emp_ids = {l.assigned_to for l in leads_by_id.values() if l.assigned_to}
    emp_names: Dict[str, str] = {}
    if emp_ids:
        e_rows = (
            await db.execute(select(Employee.employee_id, Employee.name).where(Employee.employee_id.in_(emp_ids)))
        ).all()
        emp_names = {eid: name for eid, name in e_rows}

    grouped: Dict[str, Dict[str, Any]] = {}
    for act in rows:
        lid = act.lead_id
        lead_obj = leads_by_id.get(lid)
        if not lead_obj:
            continue
        if lid not in grouped:
            grouped[lid] = {
                "lead_id": lid,
                "full_name": lead_obj.full_name,
                "mobile": lead_obj.mobile,
                "first_owner_id": lead_obj.assigned_to,
                "first_owner_name": emp_names.get(lead_obj.assigned_to or "", lead_obj.assigned_to or "Unassigned"),
                "stage": lead_obj.stage,
                "repeat_count": 0,
                "latest_repeat_at": act.created_at.isoformat() if act.created_at else None,
                "latest_note": act.note,
            }
        grouped[lid]["repeat_count"] += 1

    items = list(grouped.values())[:limit]
    return {"total_duplicate_events": len(rows), "unique_leads_count": len(items), "items": items}


@router.get(
    "/check-duplicate",
    status_code=status.HTTP_200_OK,
    summary="Check whether a mobile number already exists in active leads",
)
async def check_duplicate_lead(
    mobile: str = Query(..., min_length=6),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads")),
) -> Dict[str, Any]:
    norm_mobile = normalize_phone(mobile)
    modern_rows = (
        await db.execute(
            select(Lead.lead_id, Lead.full_name, Lead.stage, Lead.assigned_to, Lead.created_at)
            .where(Lead.mobile == norm_mobile, Lead.deleted_at.is_(None))
            .order_by(desc(Lead.created_at))
            .limit(5)
        )
    ).all()
    tbl_rows = (
        await db.execute(
            select(TblLead.leads_id, TblLead.lead_unique_id, TblLead.contact_name, TblLead.lead_table_name)
            .where(TblLead.mobile == norm_mobile, TblLead.deleted_at.is_(None))
            .order_by(desc(TblLead.leads_id))
            .limit(5)
        )
    ).all()

    matches: List[Dict[str, Any]] = []
    seen_ids = set()
    for lid, fname, stg, assigned_to, cat in modern_rows:
        seen_ids.add(lid)
        matches.append({
            "lead_id": lid,
            "name": fname,
            "stage": stg,
            "assigned_to": assigned_to,
            "created_at": cat.isoformat() if cat else None,
        })
    for tid, uid, cname, ltype in tbl_rows:
        key = uid or f"LEAD-{tid}"
        if key not in seen_ids:
            matches.append({
                "lead_id": key,
                "name": cname,
                "stage": ltype or "BUY",
                "assigned_to": None,
                "created_at": None,
            })

    return {
        "is_duplicate": len(matches) > 0,
        "mobile": norm_mobile,
        "count": len(matches),
        "matches": matches,
    }


# --- Lead Inflows, Kanban & Stage Endpoints ---

@router.post(
    "/create",
    status_code=status.HTTP_201_CREATED,
    summary="Manual lead creation with 24 sources and property type",
)
async def create_manual_lead(
    payload: LeadCreateManual,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "create")),
) -> Dict[str, Any]:
    actor_id = actor.employee_id
    assigned_emp: Optional[Employee] = None
    if payload.assigned_to:
        emp_res = await db.execute(
            select(Employee).where(
                Employee.employee_id == payload.assigned_to,
                Employee.is_active.is_(True),
                Employee.deleted_at.is_(None),
            )
        )
        assigned_emp = emp_res.scalar_one_or_none()
        if not assigned_emp:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Assignee '{payload.assigned_to}' is invalid or inactive",
            )

    norm_mobile = normalize_phone(payload.mobile)
    lead_type = (payload.lead_type or "BUY").upper()

    digits_10 = norm_mobile[-10:] if len(norm_mobile) >= 10 else norm_mobile
    mobile_variants = list(
        {v for v in (norm_mobile, f"+{norm_mobile}", digits_10, f"0{digits_10}", f"+91{digits_10}") if v}
    )

    try:
        if db.bind and db.bind.dialect.name == "postgresql" and digits_10.isdigit():
            await db.execute(
                text("SELECT pg_advisory_xact_lock(:k)"),
                {"k": int(digits_10) % 2147483647},
            )
    except Exception:
        pass

    existing_modern = (
        await db.execute(
            select(Lead)
            .where(Lead.mobile.in_(mobile_variants), Lead.deleted_at.is_(None))
            .order_by(desc(Lead.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    existing_tbl = (
        await db.execute(
            select(TblLead)
            .where(TblLead.mobile.in_(mobile_variants), TblLead.deleted_at.is_(None))
            .order_by(desc(TblLead.leads_id))
            .limit(1)
        )
    ).scalar_one_or_none()

    is_dup = bool(existing_modern or existing_tbl)
    if is_dup:
        dup_id = (
            existing_modern.lead_id
            if existing_modern
            else (existing_tbl.lead_unique_id or f"LEAD-{existing_tbl.leads_id}")
        )
        first_owner = existing_modern.assigned_to if existing_modern else None
        first_owner_name = None
        if first_owner:
            owner_row = (
                await db.execute(
                    select(Employee.name).where(Employee.employee_id == first_owner)
                )
            ).scalar_one_or_none()
            first_owner_name = owner_row or first_owner
        if existing_modern:
            db.add(
                LeadActivity(
                    lead_id=existing_modern.lead_id,
                    action_type="REPEAT_INQUIRY",
                    outcome="Attached to First Owner",
                    note=(
                        f"Duplicate submission by {actor.employee_id} for {payload.contact_name} "
                        f"({payload.indv_property_address or 'general requirement'}). "
                        f"Attached to first owner {first_owner_name or 'Unassigned'}."
                    ),
                    logged_by=actor_id,
                    performed_by=actor_id,
                )
            )
            await db.commit()
        owner_msg = f" ({first_owner_name})" if first_owner_name else ""
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"This customer already exists with another owner{owner_msg}. "
                f"Mobile {norm_mobile} is already registered as {dup_id}; repeat inquiry attached to the first owner."
            ),
        )

    if not assigned_emp:
        from app.services.assignment_service import infer_property_category_from_text

        inferred_manual_cat = infer_property_category_from_text(
            f"{payload.indv_property_address or ''} {payload.lead_remark or ''}"
        )
        assigned_emp = await resolve_assignee_for_lead(
            db,
            lead_type=lead_type,
            property_category=inferred_manual_cat,
            city=payload.city or payload.address,
            locality=payload.indv_property_address,
            source=payload.source or f"SOURCE_{payload.lead_source_id or 1}",
            customer_type=payload.customer_type,
            budget=payload.budget if payload.budget is not None else payload.deal_final_price,
            cp_id=payload.cp_id,
        )

    lead_uid = await generate_lead_id(db)
    now = datetime.now(timezone.utc)

    tbl_lead = TblLead(
        lead_unique_id=lead_uid,
        contact_name=payload.contact_name,
        mobile=norm_mobile,
        email=payload.email,
        address=payload.address,
        lead_table_name=lead_type,
        customer_type=payload.customer_type,
        dealer_have=1 if payload.customer_type == "BROKER" else 2,
        assign_franchstaff_id=assigned_emp.id if assigned_emp else 0,
        assignfranchiseestaff_date=now.replace(tzinfo=None) if assigned_emp else None,
        lead_source_id=payload.lead_source_id or 1,
        rating=payload.rating or 3,
        indv_property_address=payload.indv_property_address,
        lead_remark=payload.lead_remark,
        deal_final_price=payload.deal_final_price or 0.0,
        reference_relation_by=payload.reference_type,
        refer_by_name=payload.refer_by_name,
        refer_by_mobile=payload.refer_by_mobile,
        lead_status=0,
        stage=1,
        lead_open=1,
        create_by=actor_id,
    )
    db.add(tbl_lead)

    # Sync modern Lead entity so standard queries & activities work
    lead_entity = Lead(
        lead_id=lead_uid,
        full_name=payload.contact_name,
        mobile=norm_mobile,
        email=payload.email,
        lead_type=lead_type,
        customer_type=payload.customer_type,
        assigned_to=assigned_emp.employee_id if assigned_emp else None,
        source=f"SOURCE_{payload.lead_source_id or 1}",
        source_channel="ADMIN",
        stage="NEW",
        temperature="HOT" if payload.rating == 1 else "WARM" if payload.rating == 2 else "COLD",
        preferred_locality=payload.indv_property_address,
        is_duplicate=is_dup,
    )
    db.add(lead_entity)

    # Auto-close any open callback on the same mobile when converted/created as a lead (R4-35)
    open_cbs = (
        await db.execute(
            select(TblCallback).where(
                TblCallback.deleted_at.is_(None),
                TblCallback.lead_open == 1,
                or_(
                    TblCallback.mobile_number == norm_mobile,
                    TblCallback.mobile_number == norm_mobile[-10:],
                ),
            )
        )
    ).scalars().all()
    for cb in open_cbs:
        cb.lead_status = 5
        cb.lead_open = 0
        cb.lead_converted = 1
        cb.converted_lead_id = lead_uid

    await db.commit()
    await db.refresh(tbl_lead)

    if lead_entity.assigned_to:
        was_auto_assigned = payload.assigned_to is None
        try:
            await notify_staff(
                db,
                category="LEAD",
                event_type="LEAD_ASSIGNED",
                title=f"New Lead Assigned ({lead_entity.lead_id})",
                body=(
                    f"{lead_entity.full_name or 'New client'} ({lead_entity.lead_type or 'BUY'}) "
                    f"has been assigned to you."
                ),
                target_screen="LeadDetail",
                target_id=lead_entity.lead_id,
                payload={"leadId": lead_entity.lead_id},
                channel_id="propira_assignments",
                employee_ids=[lead_entity.assigned_to],
                exclude_employee_id=None if was_auto_assigned else actor_id,
                allow_self=was_auto_assigned,
            )
            if db.in_transaction():
                await db.commit()
        except Exception:
            pass

    return {
        "status": "success",
        "leads_id": tbl_lead.leads_id,
        "lead_unique_id": tbl_lead.lead_unique_id,
        "contact_name": tbl_lead.contact_name,
        "mobile": tbl_lead.mobile,
        "lead_type": tbl_lead.lead_table_name,
        "customer_type": tbl_lead.customer_type,
        "assigned_to": lead_entity.assigned_to,
        "reference_relation_by": tbl_lead.reference_relation_by,
        "refer_by_name": tbl_lead.refer_by_name,
        "refer_by_mobile": tbl_lead.refer_by_mobile,
        "lead_status": tbl_lead.lead_status,
        "stage": tbl_lead.stage,
        "rating": tbl_lead.rating,
        "is_duplicate": is_dup,
    }


@router.post(
    "/import-bulk",
    status_code=status.HTTP_201_CREATED,
    summary="Bulk CSV / Excel lead import with duplicate protection",
)
async def import_bulk_leads(
    payload: LeadImportBulk,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "create")),
) -> Dict[str, Any]:
    actor_id = actor.employee_id
    existing_modern_mobiles = set(
        (await db.execute(select(Lead.mobile).where(Lead.deleted_at.is_(None)))).scalars().all()
    )
    existing_tbl_mobiles = {
        normalize_phone(m)
        for m in (await db.execute(select(TblLead.mobile).where(TblLead.deleted_at.is_(None)))).scalars().all()
        if m
    }
    known_mobiles = existing_modern_mobiles | existing_tbl_mobiles

    imported = []
    imported_assigned: List[Tuple[str, str, str, str]] = []
    duplicate_mobiles = []
    for item in payload.leads:
        name = item.get("contact_name") or item.get("name") or "Imported Lead"
        raw_phone = item.get("mobile") or item.get("phone") or "9999999999"
        norm_phone = normalize_phone(raw_phone)
        if norm_phone in known_mobiles:
            duplicate_mobiles.append(norm_phone)
            continue
        known_mobiles.add(norm_phone)

        lead_type = (item.get("lead_type") or item.get("type") or "BUY").upper()
        lead_uid = await generate_lead_id(db)
        from app.services.assignment_service import infer_property_category_from_text

        inferred_imp_cat = infer_property_category_from_text(
            f"{item.get('indv_property_address') or ''} {item.get('location') or ''} {item.get('lead_remark') or ''}"
        )
        assigned_emp = await resolve_assignee_for_lead(
            db,
            lead_type=lead_type,
            property_category=inferred_imp_cat,
            city=item.get("address"),
            locality=item.get("indv_property_address") or item.get("location"),
            source="BULK_IMPORT",
            budget=float(item.get("deal_final_price") or item.get("budget") or 0) or None,
        )

        tbl = TblLead(
            lead_unique_id=lead_uid,
            contact_name=name,
            mobile=norm_phone,
            email=item.get("email"),
            address=item.get("address"),
            lead_table_name=lead_type,
            lead_source_id=int(item.get("lead_source_id") or 6),
            rating=int(item.get("rating") or 3),
            indv_property_address=item.get("indv_property_address") or item.get("location"),
            lead_remark=item.get("lead_remark") or item.get("remarks"),
            assign_franchstaff_id=assigned_emp.id if assigned_emp else 0,
            lead_status=0,
            stage=1,
            lead_open=1,
            create_by=actor_id,
        )
        db.add(tbl)

        lead_ent = Lead(
            lead_id=lead_uid,
            full_name=name,
            mobile=norm_phone,
            email=item.get("email"),
            lead_type=lead_type,
            assigned_to=assigned_emp.employee_id if assigned_emp else None,
            source="BULK_IMPORT",
            source_channel="ADMIN",
            stage="NEW",
            temperature="HOT" if tbl.rating == 1 else "WARM" if tbl.rating == 2 else "COLD",
        )
        db.add(lead_ent)
        imported.append(lead_uid)
        if assigned_emp:
            imported_assigned.append((lead_uid, name, lead_type, assigned_emp.employee_id))

    await db.commit()

    if imported_assigned:
        try:
            imported_by_emp: Dict[str, List[Tuple[str, str, str]]] = {}
            for imp_uid, imp_name, imp_type, imp_emp_id in imported_assigned:
                imported_by_emp.setdefault(imp_emp_id, []).append((imp_uid, imp_name, imp_type))

            for imp_emp_id, emp_leads in imported_by_emp.items():
                count = len(emp_leads)
                if count <= 3:
                    for imp_uid, imp_name, imp_type in emp_leads:
                        await notify_staff(
                            db,
                            category="LEAD",
                            event_type="LEAD_ASSIGNED",
                            title=f"New Lead Assigned ({imp_uid})",
                            body=f"{imp_name} ({imp_type}) from bulk import has been assigned to you.",
                            target_screen="LeadDetail",
                            target_id=imp_uid,
                            payload={"leadId": imp_uid},
                            channel_id="propira_assignments",
                            employee_ids=[imp_emp_id],
                            allow_self=True,
                        )
                else:
                    preview = ", ".join(f"{name} ({uid})" for uid, name, _ in emp_leads[:3])
                    remaining = count - 3
                    await notify_staff(
                        db,
                        category="LEAD",
                        event_type="LEAD_BULK_ASSIGNED",
                        title=f"{count} Leads Assigned to You",
                        body=f"{count} leads from bulk import have been assigned to you ({preview}, and {remaining} more).",
                        target_screen="LeadsTab",
                        target_id=None,
                        payload={
                            "count": count,
                            "leadIds": [uid for uid, _, _ in emp_leads[:20]],
                        },
                        channel_id="propira_assignments",
                        employee_ids=[imp_emp_id],
                        allow_self=True,
                    )
            if db.in_transaction():
                await db.commit()
        except Exception:
            pass

    return {
        "status": "success",
        "imported_count": len(imported),
        "skipped_duplicates": len(duplicate_mobiles),
        "duplicate_mobiles": duplicate_mobiles,
        "lead_ids": imported,
    }


def _normalize_lead_type(raw: Optional[str]) -> str:
    """Normalize BUY/BUYER, RENT/RENTAL/TENANT, PG/CO-LIVING, SELL/SELLER/OWNER consistently."""
    val = (raw or "BUY").strip().upper()
    if val in ("BUY", "BUYER", "PURCHASE", "SALE"):
        return "BUY"
    if val in ("RENT", "RENTAL", "TENANT"):
        return "RENT"
    if val in ("PG", "CO-LIVING", "COLIVING", "PAYING GUEST"):
        return "PG"
    if val in ("SELL", "SELLER", "OWNER"):
        return "SELL"
    return val or "BUY"


@router.get(
    "/kanban",
    status_code=status.HTTP_200_OK,
    summary="Fetch leads grouped into Kanban pipeline columns",
)
async def get_kanban_board(
    type: Optional[str] = Query(None, description="Optional property type filter: buy, rent, pg, all"),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads")),
) -> Dict[str, List[Dict[str, Any]]]:
    view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, restricted = await _get_actor_scope(db, actor)
    target_type = _normalize_lead_type(type) if (type and type.strip().lower() not in ("all", "")) else None

    stmt = select(TblLead).where(TblLead.deleted_at.is_(None))
    res = await db.execute(stmt.order_by(TblLead.leads_id.desc()))
    all_leads = res.scalars().all()

    unique_ids = [l.lead_unique_id for l in all_leads if l.lead_unique_id]
    modern_map: Dict[str, Lead] = {}
    if unique_ids:
        m_res = await db.execute(
            select(Lead)
            .options(selectinload(Lead.activities))
            .where(Lead.lead_id.in_(unique_ids), Lead.deleted_at.is_(None))
        )
        for ml in m_res.scalars().all():
            ml.activities.sort(key=lambda a: (a.created_at, a.id or 0), reverse=True)
            modern_map[ml.lead_id] = ml

    assignee_ids = {ml.assigned_to for ml in modern_map.values() if ml.assigned_to}
    emp_map: Dict[str, str] = {}
    if assignee_ids:
        e_res = await db.execute(
            select(Employee.employee_id, Employee.name).where(Employee.employee_id.in_(assignee_ids))
        )
        emp_map = {row[0]: row[1] for row in e_res.all()}

    prop_int_ids = {l.property_id for l in all_leads if l.property_id and l.property_id > 0}
    prop_codes = {
        c
        for c in (
            [l.property_idno for l in all_leads if l.property_idno]
            + [ml.related_listing_id for ml in modern_map.values() if ml.related_listing_id]
        )
        if c
    }
    from app.services.property_service import resolve_linked_property_maps

    prop_by_id: Dict[int, str] = {}
    prop_by_code: Dict[str, str] = {}
    tbl_prop_by_id, tbl_prop_by_code = await resolve_linked_property_maps(
        db, property_ids=prop_int_ids, property_codes=prop_codes
    )
    for pid, psummary in tbl_prop_by_id.items():
        prop_by_id[pid] = psummary["title"]
    for pcode, psummary in tbl_prop_by_code.items():
        prop_by_code[pcode] = psummary["title"]

    if prop_int_ids or prop_codes:
        conds = []
        if prop_int_ids:
            conds.append(Property.id.in_(prop_int_ids))
        if prop_codes:
            conds.append(Property.property_id.in_(prop_codes))
        p_res = await db.execute(select(Property.id, Property.property_id, Property.title).where(or_(*conds)))
        for pid, pcode, ptitle in p_res.all():
            prop_by_id.setdefault(pid, ptitle)
            prop_by_code.setdefault(pcode, ptitle)

    board: Dict[str, List[Dict[str, Any]]] = {
        "new": [],
        "in_progress": [],
        "site_visit": [],
        "qualified": [],
        "converted": [],
        "disqualified": [],
    }

    def _status_label(lead_status_val: int, stage_val: int) -> str:
        if lead_status_val == 2:
            return "Dead"
        if lead_status_val == 5:
            return "Converted"
        if lead_status_val == 4:
            return "Qualified"
        if stage_val == 3:
            return "Re-Site Visit"
        if stage_val == 2:
            return "Site Visit"
        if lead_status_val == 1:
            return "In Progress"
        return "New"

    for l in all_leads:
        uid = l.lead_unique_id or f"PR{l.leads_id}"
        ml = modern_map.get(uid)
        if not _is_lead_visible(ml, l, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
            continue
        lead_type_upper = _normalize_lead_type(l.lead_table_name or (ml.lead_type if ml else None))
        if target_type and lead_type_upper != target_type:
            continue
        linked_prop_summary = (
            tbl_prop_by_id.get(l.property_id)
            or (tbl_prop_by_code.get(l.property_idno) if l.property_idno else None)
            or (tbl_prop_by_code.get(ml.related_listing_id) if (ml and ml.related_listing_id) else None)
        )
        prop_title = (
            (linked_prop_summary["title"] if linked_prop_summary else None)
            or prop_by_id.get(l.property_id)
            or (prop_by_code.get(l.property_idno) if l.property_idno else None)
            or (prop_by_code.get(ml.related_listing_id) if (ml and ml.related_listing_id) else None)
        )
        clean_remark = l.lead_remark.strip() if l.lead_remark and l.lead_remark.strip() not in ("", "N/A") else ""
        requirement_title = prop_title or clean_remark or f"Interested For {lead_type_upper} Property"

        assigned_emp_id = (
            ml.assigned_to
            if (ml and ml.assigned_to)
            else (f"Staff #{l.assign_franchstaff_id}" if l.assign_franchstaff_id else None)
        )
        assigned_to_name = (
            emp_map.get(assigned_emp_id, assigned_emp_id)
            if assigned_emp_id
            else "Propira Central Desk"
        )
        source_name = LEAD_SOURCES_MAP.get(l.lead_source_id or 1, (ml.source if ml else "Website Inbound Inquiry"))
        followup_dt = (
            (ml.follow_up_date if ml and ml.follow_up_date else None)
            or l.nextfollowup_datetime
        )
        latest_outcome = (
            ml.activities[0].outcome
            if (ml and ml.activities and ml.activities[0].outcome)
            else None
        )
        current_update = latest_outcome or "General Follow-Up"

        card = {
            "leads_id": l.leads_id,
            "lead_unique_id": uid,
            "contact_name": l.contact_name,
            "mobile": l.mobile,
            "email": l.email,
            "address": l.address,
            "lead_type": lead_type_upper,
            "rating": l.rating,
            "lead_status": l.lead_status,
            "stage": l.stage,
            "property_address": l.indv_property_address or l.address or (ml.preferred_locality if ml else None) or "Alwar, Rajasthan",
            "deal_final_price": float(l.deal_final_price or 0.0),
            "lead_remark": l.lead_remark or "N/A",
            "lost_reason": ml.lost_reason if ml else (l.lead_remark if l.lead_status == 2 else None),
            "created_date": _iso_utc(l.created_date),
            "requirement_title": requirement_title,
            "source_name": source_name,
            "assigned_to": assigned_emp_id,
            "assigned_to_name": assigned_to_name,
            "followup_datetime": _iso_utc(followup_dt),
            "current_update": current_update,
            "status_label": _status_label(l.lead_status, l.stage),
            "linked_property": linked_prop_summary,
        }
        _redact_lead_dict(card, restricted)

        # Deterministic column grouping:
        # 1. Disqualified (lead_status == 2)
        if l.lead_status == 2:
            board["disqualified"].append(card)
        # 2. Converted (lead_status == 5)
        elif l.lead_status == 5:
            board["converted"].append(card)
        # 3. Qualified (lead_status == 4)
        elif l.lead_status == 4:
            board["qualified"].append(card)
        # 4. Site Visit / Inspection (stage in [2, 3])
        elif l.stage in [2, 3]:
            board["site_visit"].append(card)
        # 5. In Progress (lead_status == 1)
        elif l.lead_status == 1:
            board["in_progress"].append(card)
        # 6. Default to New (lead_status == 0)
        else:
            board["new"].append(card)

    # Include modern Lead records (e.g. website inquiries or converted callbacks)
    # that do not yet have a corresponding TblLead row.
    modern_only_stmt = (
        select(Lead)
        .options(selectinload(Lead.activities))
        .where(Lead.deleted_at.is_(None), Lead.is_test.is_(False))
        .order_by(Lead.created_at.desc())
    )
    if unique_ids:
        modern_only_stmt = modern_only_stmt.where(Lead.lead_id.notin_(unique_ids))

    modern_only_leads = (await db.execute(modern_only_stmt)).scalars().all()
    if modern_only_leads:
        extra_emp_ids = {ml.assigned_to for ml in modern_only_leads if ml.assigned_to and ml.assigned_to not in emp_map}
        if extra_emp_ids:
            e2_res = await db.execute(
                select(Employee.employee_id, Employee.name).where(Employee.employee_id.in_(extra_emp_ids))
            )
            for eid, ename in e2_res.all():
                emp_map[eid] = ename

        extra_codes = {ml.related_listing_id for ml in modern_only_leads if ml.related_listing_id and ml.related_listing_id not in prop_by_code}
        if extra_codes:
            _, extra_tbl_by_code = await resolve_linked_property_maps(db, property_codes=extra_codes)
            for pcode, psummary in extra_tbl_by_code.items():
                tbl_prop_by_code[pcode] = psummary
                prop_by_code[pcode] = psummary["title"]
            p2_res = await db.execute(
                select(Property.property_id, Property.title).where(Property.property_id.in_(extra_codes))
            )
            for pcode, ptitle in p2_res.all():
                prop_by_code.setdefault(pcode, ptitle)

        stage_to_col = {
            "NEW": ("new", "New", 0, 1),
            "CONTACTED": ("in_progress", "In Progress", 1, 1),
            "IN_PROGRESS": ("in_progress", "In Progress", 1, 1),
            "IN_DISCUSSION": ("in_progress", "In Progress", 1, 1),
            "IN DISCUSSION": ("in_progress", "In Progress", 1, 1),
            "CONNECTED": ("in_progress", "In Progress", 1, 1),
            "FOLLOW_UP": ("in_progress", "In Progress", 1, 1),
            "FOLLOWUP": ("in_progress", "In Progress", 1, 1),
            "NEGOTIATION": ("in_progress", "In Progress", 1, 1),
            "PROPOSAL": ("in_progress", "In Progress", 1, 1),
            "SITE_VISIT": ("site_visit", "Site Visit", 1, 2),
            "RESITE_VISIT": ("site_visit", "Re-Site Visit", 1, 3),
            "RE_SITE_VISIT": ("site_visit", "Re-Site Visit", 1, 3),
            "QUALIFIED": ("qualified", "Qualified", 4, 2),
            "CONVERTED": ("converted", "Converted", 5, 4),
            "WON": ("converted", "Converted", 5, 4),
            "DEAD": ("disqualified", "Dead", 2, 1),
            "LOST": ("disqualified", "Dead", 2, 1),
            "DISQUALIFIED": ("disqualified", "Dead", 2, 1),
        }

        for ml in modern_only_leads:
            if not _is_lead_visible(ml, None, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
                continue
            lead_type_upper = _normalize_lead_type(ml.lead_type)
            if target_type and lead_type_upper != target_type:
                continue
            ml.activities.sort(key=lambda a: (a.created_at, a.id or 0), reverse=True)
            col_key, status_lbl, lstatus_num, stage_num = stage_to_col.get(
                (ml.stage or "NEW").upper(), ("new", "New", 0, 1)
            )
            linked_prop_summary = tbl_prop_by_code.get(ml.related_listing_id) if ml.related_listing_id else None
            prop_title = (linked_prop_summary["title"] if linked_prop_summary else None) or (
                prop_by_code.get(ml.related_listing_id) if ml.related_listing_id else None
            )
            latest_outcome = ml.activities[0].outcome if (ml.activities and ml.activities[0].outcome) else None
            assigned_to_name = emp_map.get(ml.assigned_to, ml.assigned_to) if ml.assigned_to else "Propira Central Desk"
            card = {
                "leads_id": ml.id,
                "lead_unique_id": ml.lead_id,
                "contact_name": ml.full_name,
                "mobile": ml.mobile,
                "email": ml.email,
                "address": ml.preferred_locality,
                "lead_type": lead_type_upper,
                "rating": 3,
                "lead_status": lstatus_num,
                "stage": stage_num,
                "property_address": ml.preferred_locality or ml.preferred_city or "Alwar, Rajasthan",
                "deal_final_price": float(ml.budget_max or ml.budget_min or 0.0),
                "lead_remark": ml.lost_reason or (ml.activities[0].note if (ml.activities and ml.activities[0].note) else "N/A"),
                "lost_reason": ml.lost_reason,
                "created_date": _iso_utc(ml.created_at),
                "requirement_title": prop_title or f"Interested For {lead_type_upper} Property",
                "source_name": ml.source or "Website Inbound Inquiry",
                "assigned_to": ml.assigned_to,
                "assigned_to_name": assigned_to_name,
                "followup_datetime": _iso_utc(ml.follow_up_date or ml.created_at),
                "current_update": latest_outcome or "General Follow-Up",
                "status_label": status_lbl,
                "linked_property": linked_prop_summary,
            }
            _redact_lead_dict(card, restricted)
            board[col_key].append(card)

    return board


def _to_naive_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Strip tzinfo (converting to UTC first) for naive TIMESTAMP WITHOUT TIME ZONE columns."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


async def _valid_emp_id(db: AsyncSession, emp_id: Optional[str]) -> Optional[str]:
    """Return emp_id only if it exists in employees table (avoids FK violation on LeadActivity)."""
    if not emp_id or emp_id == "SYSTEM":
        return None
    clean = emp_id.strip()
    if not clean:
        return None
    exists = (
        await db.execute(select(Employee.employee_id).where(Employee.employee_id == clean))
    ).scalar_one_or_none()
    return exists


@router.patch(
    "/{id}/stage",
    status_code=status.HTTP_200_OK,
    summary="1-click stage and lead_status transition for Kanban moves",
)
async def update_lead_stage(
    id: str,
    payload: LeadStagePatch,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "edit_stage")),
) -> Dict[str, Any]:
    modern_lead, tbl_lead = await _resolve_lead_pair(db, id)
    if not tbl_lead and not modern_lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead '{id}' not found",
        )

    view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, _ = await _get_actor_scope(db, actor)
    if not _is_lead_visible(modern_lead, tbl_lead, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: you can only update leads assigned to you",
        )

    now = datetime.now(timezone.utc)
    now_naive = _to_naive_utc(now)

    # Support both numeric (lead_status + stage) and string stage payloads cleanly
    str_to_nums = {
        "NEW": (0, 1),
        "CONTACTED": (1, 1),
        "IN_PROGRESS": (1, 1),
        "IN_DISCUSSION": (1, 1),
        "IN DISCUSSION": (1, 1),
        "CONNECTED": (1, 1),
        "FOLLOW_UP": (1, 1),
        "FOLLOWUP": (1, 1),
        "NEGOTIATION": (1, 1),
        "PROPOSAL": (1, 1),
        "SITE_VISIT": (1, 2),
        "RESITE_VISIT": (1, 3),
        "RE_SITE_VISIT": (1, 3),
        "MEETING": (1, 3),
        "QUALIFIED": (4, 2),
        "CONVERTED": (5, 4),
        "WON": (5, 4),
        "DEAD": (2, 1),
        "DISQUALIFIED": (2, 1),
        "LOST": (2, 1),
    }
    stage_int: Optional[int] = None
    lead_status_val: int = payload.lead_status if payload.lead_status is not None else 0
    if isinstance(payload.stage, str):
        norm_stg = payload.stage.strip().upper()
        if norm_stg.isdigit():
            stage_int = int(norm_stg)
        elif norm_stg in str_to_nums:
            mapped_status, mapped_stage = str_to_nums[norm_stg]
            if payload.lead_status is None:
                lead_status_val = mapped_status
            stage_int = mapped_stage
    elif isinstance(payload.stage, int):
        stage_int = payload.stage

    is_dead_target = (lead_status_val == 2) or (
        isinstance(payload.stage, str) and payload.stage.strip().upper() in _DEAD_LEAD_STAGES
    )
    dead_remark_clean = (payload.remark or "").strip()
    if is_dead_target and not dead_remark_clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dead remark / reason is required when marking a lead as Dead.",
        )

    if tbl_lead:
        tbl_lead.lead_status = 2 if is_dead_target else lead_status_val
        if stage_int is not None:
            tbl_lead.stage = stage_int
        if dead_remark_clean:
            tbl_lead.lead_remark = dead_remark_clean
        tbl_lead.last_callstatus_updatetime = now_naive

    if modern_lead:
        stage_map = {0: "NEW", 1: "IN_PROGRESS", 2: "DEAD", 3: "SOLVED", 4: "QUALIFIED", 5: "CONVERTED"}
        if isinstance(payload.stage, str) and not payload.stage.strip().isdigit():
            modern_lead.stage = payload.stage.strip().upper()
        elif is_dead_target:
            modern_lead.stage = "DEAD"
        elif stage_int == 3 and lead_status_val == 1:
            modern_lead.stage = "RESITE_VISIT"
        elif stage_int == 2 and lead_status_val == 1:
            modern_lead.stage = "SITE_VISIT"
        else:
            modern_lead.stage = stage_map.get(lead_status_val, modern_lead.stage)
        if is_dead_target and dead_remark_clean:
            modern_lead.lost_reason = dead_remark_clean
        modern_lead.is_untouched = False
        modern_lead.updated_at = now

    # Auto-mark linked property as Sold when deal is Won / Converted
    is_won = (lead_status_val == 5) or (modern_lead and (modern_lead.stage or "").upper() in ("CONVERTED", "WON"))
    if is_won:
        from app.models.properties import TblProperty
        prop_id = tbl_lead.property_id if (tbl_lead and (tbl_lead.property_id or 0) > 0) else None
        prop_code = (tbl_lead.property_idno if tbl_lead else None) or (modern_lead.related_listing_id if modern_lead else None)
        linked_prop = None
        if prop_id:
            linked_prop = (await db.execute(select(TblProperty).where(TblProperty.property_id == prop_id))).scalar_one_or_none()
        elif prop_code:
            linked_prop = (await db.execute(select(TblProperty).where(TblProperty.propertyid_no == prop_code))).scalar_one_or_none()
        if linked_prop:
            linked_prop.sold_status = 1
            linked_prop.is_active = 0

    if modern_lead:
        stage_label = modern_lead.stage or str(payload.stage or lead_status_val)
        db.add(
            LeadActivity(
                lead_id=modern_lead.lead_id,
                action_type="STAGE_CHANGE",
                outcome=stage_label,
                note=payload.remark or f"Pipeline stage updated to {stage_label}",
                logged_by=actor.employee_id,
                performed_by=actor.employee_id,
            )
        )

    from app.models.settings import AuditLog
    lead_code_audit = tbl_lead.lead_unique_id if tbl_lead else (modern_lead.lead_id if modern_lead else id)
    audit_stage = str(payload.stage or payload.lead_status or "UPDATED")
    db.add(
        AuditLog(
            entity_name="leads",
            entity_id=str(lead_code_audit),
            action="STAGE_CHANGE",
            new_state={"stage": audit_stage, "reason": payload.remark or f"Stage updated to {audit_stage}"},
            performed_by=actor.employee_id,
        )
    )

    await db.commit()
    if tbl_lead:
        await db.refresh(tbl_lead)
    if modern_lead:
        await db.refresh(modern_lead)

    return {
        "status": "success",
        "leads_id": tbl_lead.leads_id if tbl_lead else (modern_lead.id if modern_lead else None),
        "lead_unique_id": (
            tbl_lead.lead_unique_id
            if tbl_lead
            else (modern_lead.lead_id if modern_lead else id)
        ),
        "lead_status": tbl_lead.lead_status if tbl_lead else lead_status_val,
        "stage": tbl_lead.stage if tbl_lead else (stage_int if stage_int is not None else 1),
        "lead_remark": tbl_lead.lead_remark if tbl_lead else payload.remark,
        "lost_reason": modern_lead.lost_reason if modern_lead else (dead_remark_clean if is_dead_target else None),
        "removed_from_queue": bool(is_dead_target and not view_all),
    }


@router.patch(
    "/{id}/assign",
    status_code=status.HTTP_200_OK,
    summary="Reassign lead to a sales rep or franchisee desk",
)
async def reassign_lead(
    id: str,
    payload: LeadAssignPatch,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "reassign")),
) -> Dict[str, Any]:
    modern_lead, tbl_lead = await _resolve_lead_pair(db, id)

    if not tbl_lead and not modern_lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead '{id}' not found",
        )

    view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, _ = await _get_actor_scope(db, actor)
    if not _is_lead_visible(modern_lead, tbl_lead, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: you can only reassign leads visible to you",
        )

    now = datetime.now(timezone.utc)
    now_naive = _to_naive_utc(now)
    raw_assigned = payload.assigned_to.strip() if payload.assigned_to else None
    target_emp: Optional[Employee] = None
    if raw_assigned:
        emp_cond = (
            Employee.id == int(raw_assigned)
            if raw_assigned.isdigit()
            else Employee.employee_id == raw_assigned
        )
        target_emp = (
            await db.execute(
                select(Employee).where(
                    emp_cond,
                    Employee.is_active.is_(True),
                    Employee.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if not target_emp:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Assignee '{raw_assigned}' is invalid or inactive",
            )

    assigned_to_val = target_emp.employee_id if target_emp else None
    actor_emp_id = actor.employee_id
    prev_assigned_emp_id = modern_lead.assigned_to if modern_lead else None
    prev_staff_pk = int(tbl_lead.assign_franchstaff_id or 0) if tbl_lead else 0

    if tbl_lead:
        if payload.assign_franch_id is not None:
            tbl_lead.assign_franch_id = payload.assign_franch_id
            tbl_lead.assignfranchisee_date = now_naive
        if target_emp:
            tbl_lead.assign_franchstaff_id = target_emp.id
            tbl_lead.assignfranchiseestaff_date = now_naive
        elif payload.assign_franchstaff_id is not None:
            tbl_lead.assign_franchstaff_id = payload.assign_franchstaff_id
            tbl_lead.assignfranchiseestaff_date = now_naive
        elif payload.assigned_to == "":
            tbl_lead.assign_franchstaff_id = 0
        if payload.remark:
            tbl_lead.lead_remark = payload.remark

    if modern_lead:
        modern_lead.assigned_to = assigned_to_val
        modern_lead.updated_at = now
        transfer_act = LeadActivity(
            lead_id=modern_lead.lead_id,
            action_type="TRANSFER",
            outcome="Reassigned",
            note=payload.remark or f"Reassigned to {assigned_to_val or 'Propira Central Desk'}",
            logged_by=actor_emp_id,
            performed_by=actor_emp_id,
            created_at=now,
        )
        db.add(transfer_act)

    from app.models.settings import AuditLog
    lead_code_audit = tbl_lead.lead_unique_id if tbl_lead else (modern_lead.lead_id if modern_lead else id)
    db.add(
        AuditLog(
            entity_name="leads",
            entity_id=str(lead_code_audit),
            action="REASSIGN",
            new_state={"assigned_to": assigned_to_val or "Propira Central Desk", "reason": payload.remark or "Lead reassigned"},
            performed_by=actor_emp_id,
        )
    )

    await db.commit()

    resolved_lead_id = (
        modern_lead.lead_id
        if modern_lead
        else (tbl_lead.lead_unique_id if (tbl_lead and tbl_lead.lead_unique_id) else str(id))
    )
    lead_name = (
        (modern_lead.full_name if modern_lead else None)
        or (tbl_lead.contact_name if tbl_lead else None)
        or "Client"
    )
    try:
        if assigned_to_val:
            did_change = (
                assigned_to_val != prev_assigned_emp_id
                if modern_lead
                else (bool(target_emp) and target_emp.id != prev_staff_pk)
            )
            if did_change:
                await notify_staff(
                    db,
                    category="LEAD",
                    event_type="LEAD_REASSIGNED",
                    title=f"Lead Reassigned ({resolved_lead_id})",
                    body=f"{lead_name} ({resolved_lead_id}) has been reassigned to you.",
                    target_screen="LeadDetail",
                    target_id=str(resolved_lead_id),
                    payload={"leadId": str(resolved_lead_id)},
                    channel_id="propira_assignments",
                    employee_ids=[assigned_to_val],
                    exclude_employee_id=actor_emp_id,
                )
                if db.in_transaction():
                    await db.commit()
        elif (
            payload.assign_franchstaff_id is not None
            and int(payload.assign_franchstaff_id) > 0
            and int(payload.assign_franchstaff_id) != prev_staff_pk
        ):
            await notify_staff(
                db,
                category="LEAD",
                event_type="LEAD_REASSIGNED",
                title=f"Lead Reassigned ({resolved_lead_id})",
                body=f"{lead_name} ({resolved_lead_id}) has been reassigned to you.",
                target_screen="LeadDetail",
                target_id=str(resolved_lead_id),
                payload={"leadId": str(resolved_lead_id)},
                channel_id="propira_assignments",
                employee_pks=[int(payload.assign_franchstaff_id)],
                exclude_employee_id=actor_emp_id,
            )
            if db.in_transaction():
                await db.commit()
    except Exception:
        pass

    return {
        "status": "success",
        "assigned_to": assigned_to_val,
        "assign_franch_id": tbl_lead.assign_franch_id if tbl_lead else (payload.assign_franch_id or 0),
        "assign_franchstaff_id": tbl_lead.assign_franchstaff_id if tbl_lead else (payload.assign_franchstaff_id or 0),
    }


# --- Sales Rep Queue & Leads Endpoints ---

@router.get(
    "/my-work",
    response_model=List[LeadDetailResponse],
    status_code=status.HTTP_200_OK,
    summary="Prioritized sales rep work queue",
)
async def get_my_work_queue(
    rep_id: Optional[str] = Query(None, description="Optional override for managerial views"),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads")),
):
    """
    Returns prioritized sales work queue:
    1. Overdue follow-ups (follow_up_date < now)
    2. Untouched leads (is_untouched == True)
    3. Today's calls/visits/follow-ups
    4. Upcoming future follow-ups
    5. Other active leads
    """
    if rep_id and rep_id != actor.employee_id and not can_view_all_leads(actor):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: cannot view another rep's work queue",
        )
    target_rep = rep_id or actor.employee_id
    restricted = is_restricted_lead_viewer(actor)
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = now.replace(hour=23, minute=59, second=59, microsecond=999999)

    # Fetch all active open leads assigned to this rep via Repository
    leads = await lead_repo.get_work_queue(db, target_rep)

    overdue: List[Lead] = []
    untouched: List[Lead] = []
    today: List[Lead] = []
    upcoming: List[Lead] = []
    other: List[Lead] = []

    for l in leads:
        if not can_view_all_leads(actor) and (l.stage or "").strip().upper() in _DEAD_LEAD_STAGES:
            continue
        # Sort activities descending by created_at and id
        l.activities.sort(key=lambda a: (a.created_at, a.id or 0), reverse=True)

        if l.follow_up_date and l.follow_up_date < now:
            overdue.append(l)
        elif l.is_untouched:
            untouched.append(l)
        elif l.follow_up_date and today_start <= l.follow_up_date <= today_end:
            today.append(l)
        elif l.follow_up_date and l.follow_up_date > today_end:
            upcoming.append(l)
        else:
            other.append(l)

    # Sort each bucket appropriately
    overdue.sort(key=lambda x: x.follow_up_date or now)
    untouched.sort(key=lambda x: x.untouched_timer_start or now)
    today.sort(key=lambda x: x.follow_up_date or now)
    upcoming.sort(key=lambda x: x.follow_up_date or now)
    other.sort(key=lambda x: x.created_at, reverse=True)

    prioritized = overdue + untouched + today + upcoming + other
    if restricted:
        return [_redact_lead_dict(build_lead_detail_dict(l, None), True) for l in prioritized]
    return prioritized


@router.get(
    "/my-leads",
    response_model=List[LeadDetailResponse],
    status_code=status.HTTP_200_OK,
    summary="Filterable list of leads assigned to rep",
)
async def get_my_leads(
    stage: Optional[str] = Query(None, description="Filter by stage"),
    temperature: Optional[str] = Query(None, description="Filter by temperature: HOT, WARM, COLD"),
    date_from: Optional[datetime] = Query(None, description="Filter created on or after date"),
    date_to: Optional[datetime] = Query(None, description="Filter created on or before date"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    rep_id: Optional[str] = Query(None, description="Optional override for managerial views"),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads")),
):
    """Query leads assigned to the sales rep with filtering by stage, temperature, and date range."""
    if rep_id and rep_id != actor.employee_id and not can_view_all_leads(actor):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: cannot view another rep's leads",
        )
    target_rep = rep_id or actor.employee_id
    restricted = is_restricted_lead_viewer(actor)

    conditions = [Lead.assigned_to == target_rep, Lead.deleted_at.is_(None)]
    if not can_view_all_leads(actor):
        conditions.append(or_(Lead.stage.is_(None), Lead.stage.notin_(list(_DEAD_LEAD_STAGES))))
    if stage:
        conditions.append(Lead.stage == stage.strip().upper())
    if temperature:
        conditions.append(Lead.temperature == temperature.strip().upper())
    if date_from:
        conditions.append(Lead.created_at >= date_from)
    if date_to:
        conditions.append(Lead.created_at <= date_to)

    stmt = (
        select(Lead)
        .options(selectinload(Lead.activities))
        .where(and_(*conditions))
        .order_by(desc(Lead.created_at))
        .limit(limit)
        .offset(offset)
    )
    res = await db.execute(stmt)
    leads = res.scalars().all()
    for l in leads:
        l.activities.sort(key=lambda a: (a.created_at, a.id or 0), reverse=True)
    if restricted:
        return [_redact_lead_dict(build_lead_detail_dict(l, None), True) for l in leads]
    return leads


def build_lead_detail_dict(lead: Optional[Lead], tbl_lead: Optional[TblLead]) -> Dict[str, Any]:
    lead_uid = lead.lead_id if lead else (tbl_lead.lead_unique_id if tbl_lead and tbl_lead.lead_unique_id else f"LEAD-{tbl_lead.leads_id if tbl_lead else 0}")
    source_id = tbl_lead.lead_source_id if (tbl_lead and tbl_lead.lead_source_id) else 1
    source_name = LEAD_SOURCES_MAP.get(source_id, "Website Inbound Inquiry")
    
    if tbl_lead and tbl_lead.rating:
        rating_num = tbl_lead.rating
        temp = "HOT" if rating_num == 1 else "WARM" if rating_num == 2 else "COLD"
    elif lead and lead.temperature:
        temp = lead.temperature
        rating_num = 1 if temp == "HOT" else 2 if temp == "WARM" else 3
    else:
        temp = "WARM"
        rating_num = 2

    if lead and lead.stage:
        stage_str = lead.stage
    elif tbl_lead:
        if tbl_lead.lead_status == 5:
            stage_str = "CONVERTED"
        elif tbl_lead.lead_status == 4:
            stage_str = "QUALIFIED"
        elif tbl_lead.lead_status == 2:
            stage_str = "LOST"
        elif tbl_lead.lead_status == 1 and tbl_lead.stage == 3:
            stage_str = "RESITE_VISIT"
        elif tbl_lead.lead_status == 1 and tbl_lead.stage == 2:
            stage_str = "SITE_VISIT"
        elif tbl_lead.lead_status == 1:
            stage_str = "CONNECTED"
        else:
            stage_str = "NEW"
    else:
        stage_str = "NEW"
    stage_num = tbl_lead.stage if (tbl_lead and tbl_lead.stage) else 1

    acts = []
    if lead and lead.activities:
        for a in lead.activities:
            acts.append({
                "id": a.id,
                "lead_id": a.lead_id,
                "action_type": a.action_type,
                "outcome": a.outcome,
                "note": a.note,
                "next_action": a.next_action,
                "follow_up_date": a.follow_up_date,
                "stage_before": a.stage_before,
                "stage_after": a.stage_after,
                "temperature": a.temperature,
                "logged_by": a.logged_by,
                "performed_by": a.performed_by,
                "created_at": a.created_at,
            })

    created_at = lead.created_at if lead else (tbl_lead.created_date if tbl_lead else datetime.now(timezone.utc))
    updated_at = lead.updated_at if lead else (tbl_lead.modified_date if tbl_lead else datetime.now(timezone.utc))

    return {
        "id": lead.id if lead else (tbl_lead.leads_id if tbl_lead else 0),
        "lead_id": lead_uid,
        "full_name": (lead.full_name if lead else tbl_lead.contact_name) if (lead or tbl_lead) else "Valued Client",
        "mobile": (lead.mobile if lead else tbl_lead.mobile) if (lead or tbl_lead) else "",
        "email": (lead.email if lead else tbl_lead.email) if (lead or tbl_lead) else None,
        "lead_type": (tbl_lead.lead_table_name if (tbl_lead and tbl_lead.lead_table_name) else (lead.lead_type if lead else "BUY")).upper(),
        "source": lead.source if (lead and lead.source) else f"SOURCE_{source_id}",
        "assigned_to": lead.assigned_to if (lead and lead.assigned_to) else (f"Staff #{tbl_lead.assign_franchstaff_id}" if (tbl_lead and tbl_lead.assign_franchstaff_id) else None),
        "stage": stage_str,
        "temperature": temp,
        "follow_up_date": lead.follow_up_date if (lead and lead.follow_up_date) else (tbl_lead.nextfollowup_datetime if tbl_lead else None),
        "last_contacted_at": lead.last_contacted_at if lead else (tbl_lead.last_callstatus_updatetime if tbl_lead else None),
        "lost_reason": lead.lost_reason if lead else None,
        "budget_min": lead.budget_min if lead else None,
        "budget_max": lead.budget_max if lead else None,
        "preferred_city": lead.preferred_city if (lead and lead.preferred_city) else (tbl_lead.address if tbl_lead else None),
        "preferred_locality": lead.preferred_locality if (lead and lead.preferred_locality) else (tbl_lead.indv_property_address if tbl_lead else None),
        "is_untouched": lead.is_untouched if lead else False,
        "is_duplicate": lead.is_duplicate if lead else False,
        "is_test": lead.is_test if lead else False,
        "created_at": created_at,
        "updated_at": updated_at,
        "activities": acts,
        "property_id": tbl_lead.property_id if tbl_lead else 0,
        "property_idno": tbl_lead.property_idno if tbl_lead else None,
        "related_listing_id": (lead.related_listing_id if lead else None) or (tbl_lead.property_idno if tbl_lead else None),
        "indv_property_address": tbl_lead.indv_property_address if (tbl_lead and tbl_lead.indv_property_address) else (lead.preferred_locality if lead else None),
        "deal_final_price": (
            float(tbl_lead.deal_final_price)
            if (tbl_lead and tbl_lead.deal_final_price)
            else (float(lead.budget_max) if (lead and lead.budget_max) else 0.0)
        ),
        "dealer_have": tbl_lead.dealer_have if tbl_lead else 0,
        "customer_type": (
            (lead.customer_type if (lead and getattr(lead, "customer_type", None)) else None)
            or (tbl_lead.customer_type if (tbl_lead and getattr(tbl_lead, "customer_type", None)) else None)
            or ("BROKER" if (tbl_lead and tbl_lead.dealer_have == 1) else "USER")
        ),
        "lead_status_num": tbl_lead.lead_status if tbl_lead else 0,
        "stage_num": stage_num,
        "rating_num": rating_num,
        "lead_source_id": source_id,
        "lead_source_name": source_name,
        "alternate_contact_mobile": tbl_lead.alternate_contact_mobile if tbl_lead else None,
        "reference_relation_by": tbl_lead.reference_relation_by if tbl_lead else None,
        "refer_by_name": tbl_lead.refer_by_name if tbl_lead else None,
        "refer_by_mobile": tbl_lead.refer_by_mobile if tbl_lead else None,
        "assign_franch_id": tbl_lead.assign_franch_id if tbl_lead else 0,
        "assign_franchstaff_id": tbl_lead.assign_franchstaff_id if tbl_lead else 0,
        "lead_remark": (tbl_lead.lead_remark if tbl_lead else None) or (acts[0]["note"] if acts else None),
        "registry_date": tbl_lead.registry_date if tbl_lead else None,
        "deal_date": tbl_lead.deal_date if tbl_lead else None,
        "opportunity_converted": tbl_lead.opportunity_converted if tbl_lead else 0,
        "opportunity_id": tbl_lead.opportunity_id if tbl_lead else 0,
    }


CALLBACK_STATUS_LABELS = {
    0: "New",
    1: "In Progress",
    2: "Disqualified",
    3: "Solved",
    4: "Qualified",
    5: "Converted to Lead",
    6: "Converted Property",
}


def _lead_status_label(lead_status: int, stage: int) -> str:
    if lead_status == 2:
        return "Dead"
    if lead_status == 5:
        return "Converted"
    if lead_status == 4:
        return "Qualified"
    if stage in (2, 3):
        return "Site Visit"
    if lead_status == 1:
        return "In Progress"
    return "New Intake"


def _temperature_from_rating(rating: Optional[int]) -> str:
    if rating == 1:
        return "HOT"
    if rating == 2:
        return "WARM"
    return "COLD"


async def _build_customer_groups(
    db: AsyncSession,
    type_filter: Optional[str] = None,
    search: Optional[str] = None,
    source_filter: Optional[str] = None,
    actor: Optional[Employee] = None,
) -> List[Dict[str, Any]]:
    """Aggregate leads, callbacks and website inquiries into mobile-number customer groups."""
    type_norm = (type_filter or "all").strip().lower()
    source_norm = (source_filter or "all").strip().lower()
    search_norm = (search or "").strip().lower()

    view_all = True
    allowed_emp_ids: set[str] = set()
    allowed_emp_int_ids: set[int] = set()
    cp_id: Optional[int] = None
    restricted = False
    if actor is not None:
        view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, restricted = await _get_actor_scope(db, actor)

    tbl_res = await db.execute(
        select(TblLead).where(TblLead.deleted_at.is_(None)).order_by(TblLead.leads_id.desc())
    )
    tbl_leads = list(tbl_res.scalars().all())

    modern_res = await db.execute(
        select(Lead)
        .options(selectinload(Lead.activities))
        .where(Lead.deleted_at.is_(None))
        .order_by(Lead.id.desc())
    )
    modern_leads = list(modern_res.scalars().all())
    modern_map: Dict[str, Lead] = {m.lead_id: m for m in modern_leads if m.lead_id}

    cb_res = await db.execute(
        select(TblCallback)
        .where(TblCallback.deleted_at.is_(None))
        .order_by(TblCallback.callback_id.desc())
    )
    callbacks = list(cb_res.scalars().all())

    inq_res = await db.execute(
        select(WebsiteInquiry)
        .where(WebsiteInquiry.deleted_at.is_(None))
        .order_by(WebsiteInquiry.id.desc())
    )
    inquiries = list(inq_res.scalars().all())

    linked_inquiry_ids = {cb.website_inquiry_id for cb in callbacks if cb.website_inquiry_id}

    prop_codes = set()
    for tbl in tbl_leads:
        if tbl.property_idno:
            prop_codes.add(tbl.property_idno)
    for modern in modern_leads:
        if modern.related_listing_id:
            prop_codes.add(modern.related_listing_id)
    for cb in callbacks:
        if cb.property_code:
            prop_codes.add(cb.property_code)
    for inq in inquiries:
        if inq.related_property_code:
            prop_codes.add(inq.related_property_code)

    prop_by_code: Dict[str, Dict[str, Any]] = {}
    if prop_codes:
        p_res = await db.execute(
            select(Property.property_id, Property.title, Property.locality, Property.city).where(
                Property.property_id.in_(prop_codes)
            )
        )
        for pcode, title, locality, city in p_res.all():
            prop_by_code[pcode] = {
                "title": title,
                "locality": locality,
                "city": city,
            }

    requests: List[Dict[str, Any]] = []
    lead_ids_seen = set()

    for tbl in tbl_leads:
        modern = modern_map.get(tbl.lead_unique_id or "")
        if actor is not None and not _is_lead_visible(modern, tbl, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
            continue
        lead_type = _normalize_lead_type(tbl.lead_table_name or (modern.lead_type if modern else None))
        if type_norm not in ("all", "") and lead_type != _normalize_lead_type(type_norm):
            continue
        if source_norm not in ("all", "lead"):
            continue

        prop_code = tbl.property_idno or (modern.related_listing_id if modern else None)
        prop_meta = prop_by_code.get(prop_code or "", {})
        activity_at = None
        if modern and modern.activities:
            activity_at = max((a.created_at for a in modern.activities), default=None)
        activity_at = activity_at or tbl.modified_date or tbl.created_date

        request = {
            "request_id": tbl.lead_unique_id or f"LEAD-{tbl.leads_id}",
            "source": "LEAD",
            "lead_id": tbl.lead_unique_id,
            "callback_id": None,
            "inquiry_id": None,
            "full_name": tbl.contact_name or (modern.full_name if modern else "Valued Client"),
            "mobile": normalize_phone(tbl.mobile or (modern.mobile if modern else "")),
            "lead_type": lead_type,
            "property_code": prop_code,
            "property_title": prop_meta.get("title"),
            "property_locality": prop_meta.get("locality") or tbl.indv_property_address or (
                modern.preferred_locality if modern else None
            ),
            "stage": "NEW" if tbl.lead_status == 0 else "IN_PROGRESS",
            "lead_status": tbl.lead_status,
            "status_label": _lead_status_label(tbl.lead_status, tbl.stage),
            "temperature": (modern.temperature if modern and modern.temperature else _temperature_from_rating(tbl.rating)),
            "rating": tbl.rating,
            "assigned_to": (modern.assigned_to if modern else None) or (
                f"Staff #{tbl.assign_franchstaff_id}" if tbl.assign_franchstaff_id else None
            ),
            "follow_up_date": _iso_utc(
                (modern.follow_up_date if modern else None) or tbl.nextfollowup_datetime
            ),
            "created_at": _iso_utc(tbl.created_date),
            "last_activity_at": _iso_utc(activity_at),
            "is_converted": tbl.lead_status == 5,
        }
        requests.append(request)
        if tbl.lead_unique_id:
            lead_ids_seen.add(tbl.lead_unique_id)

    for modern in modern_leads:
        if modern.lead_id in lead_ids_seen:
            continue
        if actor is not None and not _is_lead_visible(modern, None, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
            continue
        lead_type = _normalize_lead_type(modern.lead_type)
        if type_norm not in ("all", "") and lead_type != _normalize_lead_type(type_norm):
            continue
        if source_norm not in ("all", "lead"):
            continue

        prop_code = modern.related_listing_id
        prop_meta = prop_by_code.get(prop_code or "", {})
        activity_at = max((a.created_at for a in modern.activities), default=None) or modern.updated_at
        request = {
            "request_id": modern.lead_id,
            "source": "LEAD",
            "lead_id": modern.lead_id,
            "callback_id": None,
            "inquiry_id": None,
            "full_name": modern.full_name or "Valued Client",
            "mobile": normalize_phone(modern.mobile),
            "lead_type": lead_type,
            "property_code": prop_code,
            "property_title": prop_meta.get("title"),
            "property_locality": prop_meta.get("locality") or modern.preferred_locality,
            "stage": modern.stage,
            "lead_status": 5 if modern.stage == "CONVERTED" else (2 if modern.stage == "LOST" else 0),
            "status_label": modern.stage or "New Intake",
            "temperature": modern.temperature or "WARM",
            "rating": 1 if modern.temperature == "HOT" else 2 if modern.temperature == "WARM" else 3,
            "assigned_to": modern.assigned_to,
            "follow_up_date": _iso_utc(modern.follow_up_date),
            "created_at": _iso_utc(modern.created_at),
            "last_activity_at": _iso_utc(activity_at),
            "is_converted": modern.stage == "CONVERTED",
        }
        requests.append(request)
        lead_ids_seen.add(modern.lead_id)

    for cb in callbacks:
        if not view_all and cb.assigned_user_id not in allowed_emp_ids:
            continue
        if cb.converted_lead_id and cb.converted_lead_id in lead_ids_seen:
            continue
        if source_norm not in ("all", "callback"):
            continue
        if type_norm not in ("all", ""):
            continue

        prop_meta = prop_by_code.get(cb.property_code or "", {})
        request = {
            "request_id": cb.lead_unique_id or f"CB-{cb.callback_id}",
            "source": "CALLBACK",
            "lead_id": cb.converted_lead_id,
            "callback_id": cb.callback_id,
            "inquiry_id": cb.website_inquiry_id,
            "full_name": cb.name or "Valued Client",
            "mobile": normalize_phone(cb.mobile_number),
            "lead_type": None,
            "property_code": cb.property_code,
            "property_title": prop_meta.get("title"),
            "property_locality": prop_meta.get("locality"),
            "stage": "CALLBACK",
            "lead_status": cb.lead_status,
            "status_label": CALLBACK_STATUS_LABELS.get(cb.lead_status, "New"),
            "temperature": "WARM",
            "rating": 2,
            "assigned_to": cb.assigned_user_id,
            "follow_up_date": _iso_utc(cb.followup_datetime),
            "created_at": _iso_utc(cb.created_date),
            "last_activity_at": _iso_utc(cb.modified_date or cb.created_date),
            "is_converted": bool(cb.converted_lead_id),
        }
        requests.append(request)

    for inq in inquiries:
        if inq.id in linked_inquiry_ids:
            continue
        if not view_all and getattr(inq, "assigned_to", None) not in allowed_emp_ids:
            continue
        if inq.is_converted and inq.converted_lead_id in lead_ids_seen:
            continue
        if source_norm not in ("all", "inquiry"):
            continue
        if type_norm not in ("all", ""):
            continue

        prop_meta = prop_by_code.get(inq.related_property_code or "", {})
        request = {
            "request_id": f"INQ-{inq.id}",
            "source": "WEBSITE_INQUIRY",
            "lead_id": inq.converted_lead_id,
            "callback_id": None,
            "inquiry_id": inq.id,
            "full_name": inq.full_name or "Valued Client",
            "mobile": normalize_phone(inq.mobile),
            "lead_type": None,
            "property_code": inq.related_property_code,
            "property_title": prop_meta.get("title"),
            "property_locality": prop_meta.get("locality"),
            "stage": "INQUIRY",
            "lead_status": 0,
            "status_label": inq.inquiry_type.replace("_", " ").title() if inq.inquiry_type else "Inquiry",
            "temperature": "WARM",
            "rating": 2,
            "assigned_to": inq.assigned_to,
            "follow_up_date": None,
            "created_at": _iso_utc(inq.created_at),
            "last_activity_at": _iso_utc(inq.updated_at or inq.created_at),
            "is_converted": bool(inq.is_converted),
        }
        requests.append(request)

    if search_norm:
        def _matches(req: Dict[str, Any]) -> bool:
            fields = [
                req.get("full_name"),
                req.get("property_code"),
                req.get("property_title"),
                req.get("property_locality"),
            ]
            if not restricted:
                fields.append(req.get("mobile"))
            haystack = " ".join(str(v or "") for v in fields).lower()
            return search_norm in haystack

        requests = [r for r in requests if _matches(r)]

    assignee_ids = {r["assigned_to"] for r in requests if r.get("assigned_to") and not str(r["assigned_to"]).startswith("Staff #")}
    emp_map: Dict[str, str] = {}
    if assignee_ids:
        e_res = await db.execute(
            select(Employee.employee_id, Employee.name).where(Employee.employee_id.in_(assignee_ids))
        )
        emp_map = {row[0]: row[1] for row in e_res.all()}

    groups_map: Dict[str, Dict[str, Any]] = {}
    for req in requests:
        key = req["mobile"]
        if not key:
            continue
        group = groups_map.setdefault(
            key,
            {
                "customer_key": key,
                "mobile": key,
                "full_name": req["full_name"],
                "requests": [],
                "sources": set(),
                "properties": {},
            },
        )
        group["requests"].append(req)
        group["sources"].add(req["source"])
        if req.get("property_code"):
            group["properties"][req["property_code"]] = {
                "property_code": req["property_code"],
                "title": req.get("property_title"),
                "locality": req.get("property_locality"),
            }

    groups: List[Dict[str, Any]] = []
    temp_rank = {"HOT": 3, "WARM": 2, "COLD": 1}
    for group in groups_map.values():
        reqs = sorted(
            group["requests"],
            key=lambda r: r.get("last_activity_at") or r.get("created_at") or "",
            reverse=True,
        )
        rep = reqs[0]
        temperatures = [r.get("temperature") for r in reqs if r.get("temperature")]
        temperature = max(temperatures, key=lambda t: temp_rank.get(t, 0)) if temperatures else "COLD"
        followups = [r.get("follow_up_date") for r in reqs if r.get("follow_up_date")]
        groups.append(
            {
                "customer_key": group["customer_key"],
                "mobile": group["mobile"],
                "full_name": rep.get("full_name") or "Valued Client",
                "request_count": len(reqs),
                "sources": sorted(group["sources"]),
                "properties": list(group["properties"].values()),
                "stage": rep.get("stage"),
                "status_label": rep.get("status_label"),
                "temperature": temperature,
                "rating": rep.get("rating"),
                "assigned_to": rep.get("assigned_to"),
                "assigned_to_name": emp_map.get(rep.get("assigned_to") or "", rep.get("assigned_to")),
                "follow_up_date": min(followups) if followups else None,
                "last_activity_at": rep.get("last_activity_at"),
                "created_at": min((r.get("created_at") or "" for r in reqs), default=None),
                "requests": reqs,
            }
        )

    groups.sort(key=lambda g: g.get("last_activity_at") or g.get("created_at") or "", reverse=True)
    if restricted:
        for g in groups:
            g["mobile"] = mask_phone(g.get("mobile"))
            g["mobile_masked"] = True
            for r in g.get("requests", []):
                r["mobile"] = mask_phone(r.get("mobile"))
                r["mobile_masked"] = True
    return groups


@router.get(
    "/grouped",
    status_code=status.HTTP_200_OK,
    summary="Customer groups aggregated by mobile number across all request sources",
)
async def list_grouped_leads(
    type: Optional[str] = Query(None, description="Optional property type filter: buy, rent, pg, all"),
    search: Optional[str] = Query(None, description="Search by name, mobile, property code or locality"),
    source: Optional[str] = Query(None, description="Filter source: lead, callback, inquiry, all"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads")),
) -> Dict[str, Any]:
    groups = await _build_customer_groups(
        db,
        type_filter=type,
        search=search,
        source_filter=source,
        actor=actor,
    )
    total = len(groups)
    return {
        "items": groups[offset : offset + limit],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get(
    "/grouped/{mobile}",
    status_code=status.HTTP_200_OK,
    summary="Single customer group with all property requests by mobile number",
)
async def get_customer_group(
    mobile: str,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads")),
) -> Dict[str, Any]:
    target = normalize_phone(mobile)
    groups = await _build_customer_groups(db, actor=actor)
    for group in groups:
        if group["customer_key"] == target:
            return group
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"No requests found for mobile '{mobile}'",
    )


@router.get(
    "/assignees",
    status_code=status.HTTP_200_OK,
    summary="List active staff available for lead assignment",
)
async def list_lead_assignees(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> List[Dict[str, Any]]:
    stmt = (
        select(Employee)
        .options(selectinload(Employee.role))
        .where(
            Employee.is_active.is_(True),
            Employee.deleted_at.is_(None),
        )
        .order_by(Employee.name.asc())
    )
    sales_roles = {
        "SALE",
        "SALES",
        "SALES_EXECUTIVE",
        "SALES_AGENT",
        "FIELD_EXECUTIVE",
        "TELECALLER",
        "SALES_MANAGER",
        "TEAM_LEAD",
        "FRANCHISEE_AGENT",
    }
    seen_emp_keys: set[tuple[str, str]] = set()
    employees: List[Employee] = []
    for emp in (await db.execute(stmt)).scalars().all():
        if not emp.role or (emp.role.code or "").upper() not in sales_roles:
            continue
        dedup_key = (emp.name.strip().lower(), (emp.mobile or "").strip()[-10:])
        if dedup_key in seen_emp_keys:
            continue
        seen_emp_keys.add(dedup_key)
        employees.append(emp)
    return [
        {
            "employee_id": emp.employee_id,
            "name": emp.name,
            "role_name": emp.role.name if emp.role else None,
            "role_code": emp.role.code if emp.role else None,
            "label": f"{emp.name} ({emp.role.name if emp.role else 'Staff'} • {emp.employee_id})",
            "is_active": emp.is_active,
        }
        for emp in employees
    ]


@router.get(
    "/{id}",
    response_model=LeadDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get full lead details and activity history",
)
async def get_lead_detail(
    id: str,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads")),
):
    """Retrieve complete lead details by ID or lead_id, along with full interaction history and tbl_leads data."""
    lead, tbl_lead = await _resolve_lead_pair(db, id)

    if not lead and not tbl_lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead '{id}' not found",
        )

    view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, restricted = await _get_actor_scope(db, actor)
    if not _is_lead_visible(lead, tbl_lead, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: you can only view leads assigned to you",
        )

    if lead:
        lead.activities.sort(key=lambda a: (a.created_at, a.id or 0), reverse=True)

    detail = build_lead_detail_dict(lead, tbl_lead)
    emp_code = detail.get("assigned_to")
    if emp_code and not str(emp_code).startswith("Staff #"):
        emp_name = (
            await db.execute(select(Employee.name).where(Employee.employee_id == emp_code))
        ).scalar_one_or_none()
        detail["assigned_to_name"] = emp_name or emp_code
    from app.services.property_service import resolve_linked_property

    can_see_owner_phone = is_super_admin(actor) or has_permission(actor, "properties", "view_all")
    detail["linked_property"] = await resolve_linked_property(
        db,
        property_id=detail.get("property_id"),
        property_code=detail.get("property_idno") or detail.get("related_listing_id"),
        show_owner_phone=can_see_owner_phone,
    )
    return _redact_lead_dict(detail, restricted)


@router.post(
    "/{id}/log-action",
    response_model=LeadDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Log sales action, validate stage transitions and record activity",
)
async def log_sales_action(
    id: str,
    payload: LeadActionCreate,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
):
    """
    Log a call, WhatsApp, meeting, or visit action.
    Validates stage transition rules and compulsory fields:
    - Transitions to CONNECTED, REQ_CAPTURED, QUALIFIED, MEETING, SITE_VISIT, NEGOTIATION require temperature & follow_up_date.
    - Transitions to LOST require lost_reason.
    Resets untouched status and records a LeadActivity log.
    """
    if not (
        has_permission(actor, "leads", "edit_stage")
        or has_permission(actor, "leads", "call_log")
        or has_permission(actor, "leads", "follow_up")
        or has_permission(actor, "leads", "write")
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: requires leads.edit_stage, leads.call_log, or leads.follow_up",
        )
    lead, tbl_lead_pair = await _resolve_lead_pair(db, id)
    if not lead and not tbl_lead_pair:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead '{id}' not found",
        )

    view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, _ = await _get_actor_scope(db, actor)
    if not _is_lead_visible(lead, tbl_lead_pair, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: you can only log actions on leads assigned to you",
        )

    if not lead and tbl_lead_pair:
        # Auto-provision paired modern Lead for legacy TblLead so pipeline & activity logging succeed
        lead_uid = tbl_lead_pair.lead_unique_id or await generate_lead_id(db)
        if not tbl_lead_pair.lead_unique_id:
            tbl_lead_pair.lead_unique_id = lead_uid
        lead = Lead(
            lead_id=lead_uid,
            full_name=tbl_lead_pair.contact_name or "Valued Client",
            mobile=normalize_phone(tbl_lead_pair.mobile or "9999999999"),
            email=tbl_lead_pair.email,
            lead_type=(tbl_lead_pair.lead_table_name or "BUY").upper(),
            customer_type=tbl_lead_pair.customer_type or "USER",
            source=f"SOURCE_{tbl_lead_pair.lead_source_id or 1}",
            stage="NEW",
            preferred_locality=tbl_lead_pair.indv_property_address,
        )
        db.add(lead)
        await db.flush()

    actor_emp_id = actor.employee_id
    updated_lead, activity = await pipeline_service.log_sales_action(
        db=db,
        lead=lead,
        action_type=payload.action_type,
        outcome=payload.outcome,
        note=payload.note,
        next_action=payload.next_action,
        stage=payload.stage,
        temperature=payload.temperature,
        follow_up_date=payload.follow_up_date,
        lost_reason=payload.lost_reason,
        actor_id=actor_emp_id,
    )

    # Sync budget & tbl_leads if exists
    tbl_lead = await find_tbl_lead_by_id_or_unique_id(db, lead.lead_id)
    needs_commit = False
    if payload.deal_final_price is not None and payload.deal_final_price > 0:
        if updated_lead:
            updated_lead.budget_max = payload.deal_final_price
            needs_commit = True
        if tbl_lead:
            tbl_lead.deal_final_price = payload.deal_final_price
            needs_commit = True

    if tbl_lead:
        if payload.follow_up_date:
            tbl_lead.nextfollowup_datetime = _to_naive_utc(payload.follow_up_date)
        if payload.note:
            tbl_lead.lead_remark = payload.note
        if payload.temperature:
            tbl_lead.rating = 1 if payload.temperature == "HOT" else 2 if payload.temperature == "WARM" else 3
        tbl_lead.last_callstatus_updatetime = _to_naive_utc(datetime.now(timezone.utc))
        needs_commit = True

    if needs_commit:
        await db.commit()

    # Re-query lead with activities to ensure response serialization
    fresh_lead = await find_lead_by_id_or_lead_id(db, lead.lead_id)
    target_lead = fresh_lead or updated_lead
    if target_lead:
        target_lead.activities.sort(key=lambda a: (a.created_at, a.id or 0), reverse=True)
    result_detail = build_lead_detail_dict(target_lead, tbl_lead)
    from app.services.property_service import resolve_linked_property

    can_see_owner_phone = is_super_admin(actor) or has_permission(actor, "properties", "view_all")
    result_detail["linked_property"] = await resolve_linked_property(
        db,
        property_id=result_detail.get("property_id"),
        property_code=result_detail.get("property_idno") or result_detail.get("related_listing_id"),
        show_owner_phone=can_see_owner_phone,
    )
    return result_detail


@router.post(
    "/{id}/convert-to-property",
    status_code=status.HTTP_201_CREATED,
    summary="Atomically create a property listing from a lead and link/convert the lead",
)
async def convert_lead_to_property(
    id: str,
    payload: TblPropertyCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "convert_inquiries")),
) -> Dict[str, Any]:
    """Create a tbl_property listing pre-populated from a lead, link both records, and mark converted."""
    actor_id = actor.employee_id
    lead, tbl_lead = await _resolve_lead_pair(db, id)

    if not lead and not tbl_lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead '{id}' not found",
        )

    view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, _ = await _get_actor_scope(db, actor)
    if not _is_lead_visible(lead, tbl_lead, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: you can only convert leads assigned to you",
        )

    existing_prop_code = (tbl_lead.property_idno if tbl_lead else None) or (lead.related_listing_id if lead else None)
    if (tbl_lead and (tbl_lead.property_id or 0) > 0) or existing_prop_code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Lead '{id}' is already converted/linked to property {existing_prop_code or tbl_lead.property_id}.",
        )

    try:
        prop = await create_tbl_property(payload, db=db, commit=False, actor_employee_id=actor_id)
        now = datetime.now(timezone.utc)
        actor_emp_id = actor_id if (actor_id and actor_id != "SYSTEM") else None
        if actor_emp_id:
            emp_exists = (
                await db.execute(select(Employee.employee_id).where(Employee.employee_id == actor_emp_id))
            ).scalar_one_or_none()
            if not emp_exists:
                actor_emp_id = None

        loc_summary = (payload.sublocality_address or payload.location or "").strip()

        if tbl_lead:
            tbl_lead.property_id = prop.property_id
            tbl_lead.property_idno = prop.propertyid_no
            if loc_summary:
                tbl_lead.indv_property_address = loc_summary
            tbl_lead.deal_final_price = payload.expected_price
            tbl_lead.lead_status = 5
            tbl_lead.stage = 3
            tbl_lead.lead_remark = f"Converted to Property {prop.propertyid_no}"
            tbl_lead.last_callstatus_updatetime = now

        if lead:
            prev_stage = lead.stage
            lead.related_listing_id = prop.propertyid_no
            lead.stage = "WON"
            lead.is_untouched = False
            lead.last_contacted_at = now
            if loc_summary:
                lead.preferred_locality = loc_summary[:100]
            db.add(
                LeadActivity(
                    lead_id=lead.lead_id,
                    action_type="CONVERTED_TO_PROPERTY",
                    outcome=f"Property {prop.propertyid_no}",
                    note=f"Converted Lead to Property {prop.propertyid_no} ({loc_summary or 'Alwar'})",
                    stage_before=prev_stage,
                    stage_after="WON",
                    logged_by=actor_emp_id,
                    performed_by=actor_emp_id,
                )
            )

        await db.commit()
    except Exception:
        await db.rollback()
        raise

    return {
        "status": "success",
        "lead_id": lead.lead_id if lead else (tbl_lead.lead_unique_id or f"LEAD-{tbl_lead.leads_id}"),
        "property_id": prop.property_id,
        "propertyid_no": prop.propertyid_no,
        "stage": lead.stage if lead else "WON",
        "lead_status": tbl_lead.lead_status if tbl_lead else 5,
    }


@router.delete(
    "/{id}",
    status_code=status.HTTP_200_OK,
    summary="Soft delete a lead",
)
async def delete_lead(
    id: str,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("leads", "delete")),
) -> Dict[str, Any]:
    lead = await find_lead_by_id_or_lead_id(db, id)
    if not lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead '{id}' not found",
        )
    view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id, _ = await _get_actor_scope(db, actor)
    if not _is_lead_visible(lead, None, actor, view_all, allowed_emp_ids, allowed_emp_int_ids, cp_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: you can only delete leads assigned to you",
        )
    lead.deleted_at = datetime.now(timezone.utc)
    await db.commit()
    return {
        "status": "success",
        "message": f"Lead '{lead.lead_id}' soft-deleted successfully.",
        "deleted_at": lead.deleted_at.isoformat(),
    }


class OwnerOverrideRequest(BaseModel):
    assigned_to: Optional[str] = Field(None, description="New employee_id owner")
    source_owner_type: Optional[str] = Field(None, description="CREATOR, CP, TEAM, ORGANIC, UNKNOWN")
    source_owner_id: Optional[str] = Field(None, description="New source_owner_id")
    reason: str = Field(..., min_length=3, max_length=500, description="Mandatory reason for Admin override")


@router.patch(
    "/{id}/owner",
    status_code=status.HTTP_200_OK,
    summary="Admin-only override of locked lead owner (logged to audit_logs)",
)
async def override_lead_owner(
    id: str,
    payload: OwnerOverrideRequest,
    db: AsyncSession = Depends(get_db),
    actor_id: str = Depends(get_actor_from_token),
) -> Dict[str, Any]:
    from app.models.identity import Employee
    from app.models.settings import AuditLog
    from app.services.governance_service import is_admin_actor

    actor = (
        await db.execute(select(Employee).where(Employee.employee_id == actor_id))
    ).scalar_one_or_none()
    if not is_admin_actor(actor):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Changing locked lead owner is restricted to Admin only.",
        )

    lead = await find_lead_by_id_or_lead_id(db, id)
    if not lead:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lead '{id}' not found",
        )

    old_state = {
        "assigned_to": lead.assigned_to,
        "source_owner_type": lead.source_owner_type,
        "source_owner_id": lead.source_owner_id,
    }
    if payload.assigned_to is not None:
        lead.assigned_to = payload.assigned_to
    if payload.source_owner_type is not None:
        lead.source_owner_type = payload.source_owner_type.upper()
    if payload.source_owner_id is not None:
        lead.source_owner_id = payload.source_owner_id

    now = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            entity_name="leads",
            entity_id=lead.lead_id,
            action="OWNER_OVERRIDE",
            old_state=old_state,
            new_state={
                "assigned_to": lead.assigned_to,
                "source_owner_type": lead.source_owner_type,
                "source_owner_id": lead.source_owner_id,
                "reason": payload.reason.strip(),
            },
            performed_by=actor.employee_id if actor else actor_id,
            actor_role=actor.role.code if actor and actor.role else "ADMIN",
            timestamp=now,
        )
    )
    await db.commit()

    if lead.assigned_to and lead.assigned_to != old_state.get("assigned_to"):
        try:
            await notify_staff(
                db,
                category="LEAD",
                event_type="LEAD_REASSIGNED",
                title=f"Lead Reassigned ({lead.lead_id})",
                body=f"{lead.full_name or 'Client'} ({lead.lead_id}) has been reassigned to you.",
                target_screen="LeadDetail",
                target_id=lead.lead_id,
                payload={"leadId": lead.lead_id},
                channel_id="propira_assignments",
                employee_ids=[lead.assigned_to],
                exclude_employee_id=actor.employee_id if actor else actor_id,
            )
            if db.in_transaction():
                await db.commit()
        except Exception:
            pass

    return {
        "status": "success",
        "lead_id": lead.lead_id,
        "assigned_to": lead.assigned_to,
        "source_owner_type": lead.source_owner_type,
        "source_owner_id": lead.source_owner_id,
    }
