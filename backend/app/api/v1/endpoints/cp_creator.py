from __future__ import annotations

from datetime import datetime, timedelta, timezone
import secrets
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.callbacks import get_current_employee
from app.core.database import get_db
from app.models.franchise import (
    AttributionClaim,
    CPScreening,
    CPWarning,
    ChannelPartner,
    Deal,
    ListingCreatorMap,
    PartnerPayout,
    current_fiscal_year,
)
from app.models.identity import AuthSession, Employee
from app.models.leads import Lead, LeadActivity
from app.models.properties import TblProperty
from app.models.settings import AuditLog, SystemSetting
from app.services.cp_governance_service import next_franchise_code
from app.services.governance_service import is_admin_actor
from app.services.intake_service import intake_service, normalize_phone

router = APIRouter(tags=["cp-creator-programme"])

CP_LIFECYCLE_STATUSES = {
    "APPLIED",
    "SCREENED",
    "TRAINED",
    "CERTIFIED",
    "ACTIVE",
    "INACTIVE",
    "EXITED",
    "SUSPENDED",
}


async def _get_setting_int(db: AsyncSession, key: str, default: int) -> int:
    row = (await db.execute(select(SystemSetting).where(SystemSetting.key == key))).scalar_one_or_none()
    if row and row.value is not None:
        try:
            return int(row.value)
        except (TypeError, ValueError):
            pass
    return default


async def _get_setting_float(db: AsyncSession, key: str, default: float) -> float:
    row = (await db.execute(select(SystemSetting).where(SystemSetting.key == key))).scalar_one_or_none()
    if row and row.value is not None:
        try:
            return float(row.value)
        except (TypeError, ValueError):
            pass
    return default


def _mask_phone(mobile: Optional[str]) -> str:
    if not mobile:
        return "******"
    digits = "".join(c for c in mobile if c.isdigit())
    if len(digits) <= 4:
        return "******"
    return f"{digits[:2]}******{digits[-2:]}"


async def _resolve_partner_for_actor(db: AsyncSession, actor: Employee) -> ChannelPartner:
    cp = (
        await db.execute(
            select(ChannelPartner).where(
                ChannelPartner.employee_id == actor.employee_id,
                ChannelPartner.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if not cp and (actor.mobile or actor.email):
        conds = []
        if actor.mobile:
            conds.append(ChannelPartner.mobile == actor.mobile)
        if actor.email:
            conds.append(ChannelPartner.email == actor.email)
        if conds:
            from sqlalchemy import or_
            cp = (
                await db.execute(
                    select(ChannelPartner).where(
                        or_(*conds),
                        ChannelPartner.deleted_at.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if cp and not cp.employee_id:
                cp.employee_id = actor.employee_id
                await db.commit()
    if not cp:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No Channel Partner / Creator profile linked to this account.",
        )
    if (cp.cp_status or "").upper() in {"SUSPENDED", "EXITED"} or not cp.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Partner access is suspended or exited.",
        )
    return cp


# ---------------------------------------------------------------------------
# Public Creator Ref Link Redirect: GET /r/{code}
# ---------------------------------------------------------------------------


@router.get("/r/{code}", summary="Creator referral link redirect + N-day cookie")
async def creator_ref_redirect(
    code: str,
    db: AsyncSession = Depends(get_db),
) -> Response:
    clean_code = code.strip().upper()
    dedup_days = await _get_setting_int(db, "lead_dedup_window_days", 30)
    target = f"/?ref={clean_code}"
    resp = RedirectResponse(url=target, status_code=status.HTTP_302_FOUND)
    resp.set_cookie(
        key="am_ref",
        value=clean_code,
        max_age=dedup_days * 86400,
        httponly=False,
        samesite="lax",
    )
    return resp


# ---------------------------------------------------------------------------
# Phase 2: CP Lifecycle, Screening, Clients, Listings, Warnings & Deals
# ---------------------------------------------------------------------------


class CPApplyRequest(BaseModel):
    answers_json: Dict[str, Any] = Field(default_factory=dict)
    references_json: List[Dict[str, Any]] = Field(default_factory=list)


class CPLifecycleRequest(BaseModel):
    status: str = Field(..., description="SCREENED|TRAINED|CERTIFIED|ACTIVE|INACTIVE|EXITED|SUSPENDED")
    agreement_file: Optional[str] = None
    rera_number: Optional[str] = None
    access_level: Optional[str] = None
    zones: Optional[List[str]] = None
    note: Optional[str] = None


class CPClientRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=255)
    mobile: str = Field(..., min_length=10, max_length=15)
    email: Optional[str] = None
    function: str = Field(default="BUY", description="BUY|SELL|RENT|PG")
    requirement: Optional[str] = None
    consent_flag: bool = Field(..., description="Mandatory customer consent")


class CPClientExtendRequest(BaseModel):
    proof_note: str = Field(..., min_length=3, max_length=500)
    extra_days: Optional[int] = Field(default=None, ge=1, le=180)


class CPListingCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    property_type: int = Field(default=2, ge=1, le=3)
    locality: str = Field(..., min_length=2, max_length=200)
    owner_name: str = Field(..., min_length=2, max_length=150)
    owner_mobile: str = Field(..., min_length=10, max_length=15)
    khasra_or_address: Optional[str] = None
    expected_price: float = Field(default=0, ge=0)


class CPWarningRequest(BaseModel):
    level: str = Field(..., description="VERBAL|WRITTEN|FORMAL")
    note: str = Field(..., min_length=3, max_length=1000)


class DealCreateRequest(BaseModel):
    lead_id: str
    listing_id: Optional[str] = None
    buyer_side_owner: str = Field(default="TEAM", description="TEAM | CP:<id> | CREATOR:<id>")
    seller_side_owner: str = Field(default="TEAM", description="TEAM | CP:<id> | CREATOR:<id>")
    commission_received: float = Field(..., gt=0)
    status: str = Field(default="REGISTRY_DONE", description="PENDING|REGISTRY_DONE|CANCELLED")
    tds_pct: float = Field(default=5.0, ge=0, le=30)
    gst_pct: float = Field(default=18.0, ge=0, le=30)


@router.post("/v1/cp/{cp_id}/apply", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def cp_submit_application(
    cp_id: int,
    payload: CPApplyRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    cp = await db.get(ChannelPartner, cp_id)
    if not cp or cp.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Partner not found.")
    if len(payload.references_json) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="At least 2 references are required for CP application.",
        )
    cp.cp_status = "APPLIED"
    cp.is_active = False
    screening = CPScreening(
        cp_id=cp.id,
        answers_json=payload.answers_json,
        references_json=payload.references_json,
        result="PENDING",
    )
    db.add(screening)
    await db.commit()
    return {"status": "APPLIED", "cp_id": cp.id, "screening_id": screening.id}


@router.post("/v1/cp/{cp_id}/lifecycle", status_code=status.HTTP_200_OK)
async def cp_transition_lifecycle(
    cp_id: int,
    payload: CPLifecycleRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not is_admin_actor(actor):
        raise HTTPException(status_code=403, detail="Only Admin can change CP lifecycle status.")

    cp = await db.get(ChannelPartner, cp_id)
    if not cp or cp.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Partner not found.")

    next_status = payload.status.strip().upper()
    if next_status not in CP_LIFECYCLE_STATUSES:
        raise HTTPException(status_code=422, detail=f"Invalid CP lifecycle status: {next_status}")

    old_status = cp.cp_status
    now = datetime.now(timezone.utc)
    cp.cp_status = next_status
    if payload.agreement_file:
        cp.agreement_file = payload.agreement_file
    if payload.rera_number:
        cp.rera_number = payload.rera_number
    if payload.access_level:
        cp.access_level = payload.access_level
    if payload.zones is not None:
        cp.zones = payload.zones

    if next_status == "SCREENED":
        latest_scr = (
            await db.execute(
                select(CPScreening).where(CPScreening.cp_id == cp.id).order_by(desc(CPScreening.id)).limit(1)
            )
        ).scalar_one_or_none()
        if latest_scr:
            latest_scr.result = "APPROVED"
            latest_scr.screened_by = actor.employee_id
    elif next_status == "CERTIFIED":
        cp.is_certified = True
        cp.certified_at = now
        cp.is_active = True
    elif next_status == "ACTIVE":
        cp.is_active = True
        cp.last_visit_at = cp.last_visit_at or now
    elif next_status in {"SUSPENDED", "EXITED"}:
        cp.is_active = False
        if next_status == "SUSPENDED":
            cp.suspended_at = now
            cp.suspended_by = actor.employee_id
            cp.suspension_reason = payload.note or "Suspended via lifecycle transition"
        # Instant token/session revocation
        if cp.employee_id:
            emp = (
                await db.execute(select(Employee).where(Employee.employee_id == cp.employee_id))
            ).scalar_one_or_none()
            if emp:
                emp.is_active = False
                sessions = (
                    await db.execute(select(AuthSession).where(AuthSession.employee_id == emp.id))
                ).scalars().all()
                for s in sessions:
                    await db.delete(s)

    db.add(
        AuditLog(
            entity_name="channel_partners",
            entity_id=str(cp.id),
            action="LIFECYCLE_CHANGE",
            old_state={"cp_status": old_status},
            new_state={"cp_status": next_status, "note": payload.note},
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else "ADMIN",
            timestamp=now,
        )
    )
    await db.commit()
    return {"cp_id": cp.id, "old_status": old_status, "cp_status": cp.cp_status, "is_active": cp.is_active}


@router.post("/v1/cp/clients", status_code=status.HTTP_201_CREATED)
async def cp_register_client(
    payload: CPClientRegisterRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not payload.consent_flag:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Customer consent checkbox is mandatory.",
        )
    cp = await _resolve_partner_for_actor(db, actor)
    fn_to_lead_type = {"BUY": "BUYER", "SELL": "SELLER", "RENT": "TENANT", "PG": "PG"}
    lead_type = fn_to_lead_type.get(payload.function.upper(), "BUYER")

    res = await intake_service.create_or_dedup_lead(
        db=db,
        source="CP_PORTAL",
        full_name=payload.full_name,
        mobile=payload.mobile,
        email=payload.email,
        lead_type=lead_type,
        partner_id=cp.id,
        assigned_to=actor.employee_id,
        function=payload.function.upper(),
        source_channel="CP_PORTAL",
        source_owner_type="CP",
        source_owner_id=str(cp.id),
        source_detail=payload.requirement,
        consent_flag=True,
    )
    if res.get("status") == "duplicate":
        from fastapi.responses import JSONResponse
        msg = (
            f"Already registered on {res.get('already_registered_date') or 'an earlier date'} "
            f"(Lead {res.get('lead_id')}). First-recorded owner is locked."
        )
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "registered": False,
                "is_duplicate": True,
                "already_registered": True,
                "existing_lead_id": res.get("lead_id"),
                "already_registered_date": res.get("already_registered_date"),
                "detail": msg,
                "message": msg,
            },
        )

    validity_days = await _get_setting_int(db, "partner_lead_protection_days", 90)
    lead = (await db.execute(select(Lead).where(Lead.lead_id == res["lead_id"]))).scalar_one()
    lead.valid_till = datetime.now(timezone.utc) + timedelta(days=validity_days)
    await db.commit()
    return {
        "registered": True,
        "lead_id": lead.lead_id,
        "valid_till": lead.valid_till.isoformat(),
    }


@router.post("/v1/cp/clients/{lead_id}/extend", status_code=status.HTTP_200_OK)
async def cp_extend_client_validity(
    lead_id: str,
    payload: CPClientExtendRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not is_admin_actor(actor):
        raise HTTPException(status_code=403, detail="Admin approval required to extend CP lead validity.")
    lead = (await db.execute(select(Lead).where(Lead.lead_id == lead_id))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")

    extra = payload.extra_days or await _get_setting_int(db, "partner_lead_protection_days", 90)
    base = lead.valid_till if (lead.valid_till and lead.valid_till > datetime.now(timezone.utc)) else datetime.now(timezone.utc)
    old_valid = lead.valid_till.isoformat() if lead.valid_till else None
    lead.valid_till = base + timedelta(days=extra)
    db.add(
        AuditLog(
            entity_name="leads",
            entity_id=lead.lead_id,
            action="EXTEND_VALIDITY",
            old_state={"valid_till": old_valid},
            new_state={"valid_till": lead.valid_till.isoformat(), "proof": payload.proof_note},
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else "ADMIN",
        )
    )
    await db.commit()
    return {"lead_id": lead.lead_id, "valid_till": lead.valid_till.isoformat()}


@router.post("/v1/cp/listings", status_code=status.HTTP_201_CREATED)
async def cp_post_listing(
    payload: CPListingCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    cp = await _resolve_partner_for_actor(db, actor)
    norm_mobile = normalize_phone(payload.owner_mobile)
    digits10 = norm_mobile[-10:] if len(norm_mobile) >= 10 else norm_mobile

    dup = (
        await db.execute(
            select(TblProperty).where(
                TblProperty.deleted_at.is_(None),
                or_(
                    TblProperty.source_owner_mobile == digits10,
                    func.lower(TblProperty.sublocality_address) == (payload.khasra_or_address or payload.locality).strip().lower(),
                ),
            ).limit(1)
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Property already posted ({dup.propertyid_no}) on {dup.created_date.date().isoformat() if dup.created_date else 'earlier'}. First posted wins.",
        )

    from app.services.property_service import generate_property_id

    prop_code = await generate_property_id(db)
    prop = TblProperty(
        propertyid_no=prop_code,
        slug=f"{prop_code.lower()}",
        property_type=payload.property_type,
        looking_type=1,
        looking_subcat_type=1,
        project_name=payload.title.strip(),
        location=payload.locality.strip(),
        sublocality_address=(payload.khasra_or_address or payload.locality).strip(),
        expected_price=payload.expected_price,
        source_owner_name=payload.owner_name.strip(),
        source_owner_mobile=digits10,
        franchiseemember_id=cp.id,
        posted_by_role="CP",
        is_associate_listing=1,
        verified_status=0,
        is_active=0,
    )
    db.add(prop)
    await db.commit()
    await db.refresh(prop)
    return {"property_id": prop.property_id, "propertyid_no": prop.propertyid_no, "status": "VERIFICATION_QUEUE"}


@router.post("/v1/cp/{cp_id}/warnings", status_code=status.HTTP_201_CREATED)
async def issue_cp_warning(
    cp_id: int,
    payload: CPWarningRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not is_admin_actor(actor):
        raise HTTPException(status_code=403, detail="Only Admin can issue CP warnings.")
    lvl = payload.level.strip().upper()
    if lvl not in {"VERBAL", "WRITTEN", "FORMAL"}:
        raise HTTPException(status_code=422, detail="Warning level must be VERBAL, WRITTEN, or FORMAL.")
    w = CPWarning(cp_id=cp_id, level=lvl, note=payload.note.strip(), issued_by=actor.employee_id)
    db.add(w)
    db.add(
        AuditLog(
            entity_name="warnings",
            entity_id=str(cp_id),
            action="ISSUE_WARNING",
            new_state={"level": lvl, "note": payload.note.strip()},
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else "ADMIN",
        )
    )
    await db.commit()
    return {"id": w.id, "cp_id": cp_id, "level": w.level}


@router.get("/v1/cp/{cp_id}/scoreboard", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def get_cp_scoreboard(cp_id: int, db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    cp = await db.get(ChannelPartner, cp_id)
    if not cp or cp.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Partner not found.")
    regs = int((await db.execute(select(func.count(Lead.id)).where(Lead.partner_id == cp_id, Lead.deleted_at.is_(None)))).scalar() or 0)
    bookings = int((await db.execute(select(func.count(Deal.id)).where(Deal.buyer_side_owner == f"CP:{cp_id}", Deal.status == "REGISTRY_DONE"))).scalar() or 0)
    cancels = int((await db.execute(select(func.count(Deal.id)).where(Deal.buyer_side_owner == f"CP:{cp_id}", Deal.status == "CANCELLED"))).scalar() or 0)
    warns = int((await db.execute(select(func.count(CPWarning.id)).where(CPWarning.cp_id == cp_id))).scalar() or 0)
    return {
        "cp_id": cp.id,
        "partner_code": cp.partner_code,
        "cp_status": cp.cp_status,
        "is_certified": cp.is_certified,
        "registrations": regs,
        "bookings": bookings,
        "cancellations": cancels,
        "warnings_count": warns,
    }


@router.get("/v1/cp/me", status_code=status.HTTP_200_OK)
async def get_cp_me_dashboard(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    cp = await _resolve_partner_for_actor(db, actor)
    clients = (
        await db.execute(
            select(Lead).where(Lead.partner_id == cp.id, Lead.deleted_at.is_(None)).order_by(desc(Lead.id)).limit(100)
        )
    ).scalars().all()
    listings = (
        await db.execute(
            select(TblProperty).where(TblProperty.franchiseemember_id == cp.id, TblProperty.deleted_at.is_(None)).order_by(desc(TblProperty.property_id)).limit(100)
        )
    ).scalars().all()
    payouts = (
        await db.execute(
            select(PartnerPayout).where(PartnerPayout.partner_id == cp.id).order_by(desc(PartnerPayout.id)).limit(100)
        )
    ).scalars().all()

    return {
        "partner": {
            "id": cp.id,
            "partner_code": cp.partner_code,
            "cp_type": cp.cp_type,
            "cp_status": cp.cp_status,
            "access_level": cp.access_level,
        },
        "clients": [
            {
                "lead_id": c.lead_id,
                "name": c.full_name,
                "mobile_masked": _mask_phone(c.mobile),
                "stage": c.stage,
                "valid_till": c.valid_till.isoformat() if c.valid_till else None,
            }
            for c in clients
        ],
        "listings": [
            {
                "propertyid_no": p.propertyid_no,
                "title": p.project_name,
                "verified_status": p.verified_status,
                "is_active": p.is_active,
            }
            for p in listings
        ],
        "payouts": [
            {
                "payout_code": pay.payout_code,
                "amount": float(pay.commission_amount or 0),
                "status": pay.status,
                "clawback_flag": pay.clawback_flag,
                "due_date": pay.due_date.isoformat() if pay.due_date else None,
            }
            for pay in payouts
        ],
    }


@router.get("/v1/deals", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def list_deals(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    rows = (await db.execute(select(Deal).order_by(desc(Deal.id)).limit(100))).scalars().all()
    return {
        "deals": [
            {
                "id": d.id,
                "lead_id": d.lead_id,
                "listing_id": d.listing_id,
                "buyer_side_owner": d.buyer_side_owner,
                "seller_side_owner": d.seller_side_owner,
                "commission_received": float(d.commission_received or 0),
                "registry_date": d.registry_date.isoformat() if d.registry_date else None,
                "status": d.status,
            }
            for d in rows
        ]
    }


@router.post("/v1/deals", status_code=status.HTTP_201_CREATED)
async def create_deal_and_trigger_payout(
    payload: DealCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not is_admin_actor(actor):
        raise HTTPException(status_code=403, detail="Only Admin can record deals and trigger payouts.")

    lead = (await db.execute(select(Lead).where(Lead.lead_id == payload.lead_id, Lead.deleted_at.is_(None)))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")

    now = datetime.now(timezone.utc)
    deal_status = payload.status.strip().upper()
    deal = Deal(
        lead_id=lead.lead_id,
        listing_id=payload.listing_id,
        buyer_side_owner=payload.buyer_side_owner,
        seller_side_owner=payload.seller_side_owner,
        commission_received=payload.commission_received,
        registry_date=now if deal_status == "REGISTRY_DONE" else None,
        status=deal_status,
    )
    db.add(deal)
    await db.flush()

    created_payouts = []
    if deal_status == "REGISTRY_DONE":
        lead.stage = "REGISTRY_DONE"
        # Unknown creator/source -> no payout (Rule 7)
        if (lead.source or "").upper() in {"UNKNOWN", "UNATTRIBUTED_IG"} and not lead.partner_id:
            await db.commit()
            return {"deal_id": deal.id, "status": deal.status, "payouts": [], "note": "Unattributed/Unknown source: 100% commission stays with Propira."}

        if lead.partner_id:
            partner = await db.get(ChannelPartner, lead.partner_id)
            if partner and partner.is_active and (partner.partner_code or "").upper() != "UNKNOWN":
                if partner.cp_type == "CREATOR_PARTNER":
                    lvl_key = f"creator_pct_{(partner.active_level or 'L1').lower()}"
                    pct = await _get_setting_float(db, lvl_key, 10.0)
                    amt = round(payload.commission_received * (pct / 100.0), 2)
                    cap = await _get_setting_float(db, "creator_yearly_cap_inr", 500000.0)
                    fy = current_fiscal_year()
                    ytd = float(
                        (
                            await db.execute(
                                select(func.coalesce(func.sum(PartnerPayout.commission_amount), 0)).where(
                                    PartnerPayout.partner_id == partner.id,
                                    PartnerPayout.fiscal_year == fy,
                                    PartnerPayout.clawback_flag.is_(False),
                                )
                            )
                        ).scalar()
                        or 0
                    )
                    amt = max(0.0, min(amt, cap - ytd))
                    due_days = await _get_setting_int(db, "creator_payout_days", 15)
                    p_type = "CREATOR_COMMISSION"
                else:
                    split_pct = float(partner.co_broking_split_pct or await _get_setting_float(db, "cp_default_split_pct", 50.0))
                    amt = round(payload.commission_received * (split_pct / 100.0), 2)
                    due_days = 15
                    p_type = "CO_BROKING"

                if amt > 0:
                    tds = round(amt * (payload.tds_pct / 100.0), 2)
                    gst = round(amt * (payload.gst_pct / 100.0), 2)
                    p_code = await next_franchise_code(db, PartnerPayout, PartnerPayout.payout_code, "PAY")
                    pay = PartnerPayout(
                        payout_code=p_code,
                        partner_id=partner.id,
                        payout_type=p_type,
                        lead_id=lead.lead_id,
                        deal_id=deal.id,
                        deal_amount=payload.commission_received,
                        commission_amount=amt,
                        tds_amount=tds,
                        gst_amount=gst,
                        due_date=now + timedelta(days=due_days),
                        status="PENDING",
                    )
                    db.add(pay)
                    created_payouts.append(p_code)

    await db.commit()
    return {"deal_id": deal.id, "status": deal.status, "payouts": created_payouts}


@router.post("/v1/deals/{deal_id}/cancel", status_code=status.HTTP_200_OK)
async def cancel_deal_with_clawback(
    deal_id: int,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not is_admin_actor(actor):
        raise HTTPException(status_code=403, detail="Only Admin can cancel deals.")
    deal = await db.get(Deal, deal_id)
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found.")
    deal.status = "CANCELLED"
    payouts = (await db.execute(select(PartnerPayout).where(PartnerPayout.deal_id == deal_id))).scalars().all()
    for p in payouts:
        p.clawback_flag = True
    await db.commit()
    return {"deal_id": deal.id, "status": "CANCELLED", "clawback_count": len(payouts)}


# ---------------------------------------------------------------------------
# Phase 3: Creator Partner Setup, Fallback, Claims & /v1/creator/me
# ---------------------------------------------------------------------------


class ListingMapRequest(BaseModel):
    listing_id: str
    creator_id: int
    reel_url: Optional[str] = None


class ClaimCreateRequest(BaseModel):
    lead_id: str
    proof_url: str = Field(..., min_length=3, max_length=500)


class ClaimReviewRequest(BaseModel):
    decision: str = Field(..., description="APPROVED|REJECTED")


@router.post("/v1/creator/{cp_id}/accept-terms", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def creator_accept_terms(
    cp_id: int,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    cp = await db.get(ChannelPartner, cp_id)
    if not cp or cp.deleted_at is not None or cp.cp_type != "CREATOR_PARTNER":
        raise HTTPException(status_code=404, detail="Creator partner not found.")
    cp.terms_accepted_at = datetime.now(timezone.utc)
    if not cp.tracking_code:
        base = "".join(ch for ch in cp.full_name.upper() if ch.isalnum())[:6] or "CREATOR"
        cp.tracking_code = f"PR-{base}{cp.id}"
    await db.commit()
    return {
        "cp_id": cp.id,
        "code": cp.tracking_code,
        "ref_link": f"/r/{cp.tracking_code}",
        "whatsapp_link": f"https://wa.me/919999999999?text=Hi%20Propira%20{cp.tracking_code}",
        "terms_accepted_at": cp.terms_accepted_at.isoformat(),
    }


@router.post("/v1/creator/listing-map", status_code=status.HTTP_201_CREATED, dependencies=[Depends(get_current_employee)])
async def map_listing_to_creator(
    payload: ListingMapRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    row = ListingCreatorMap(
        listing_id=payload.listing_id,
        creator_id=payload.creator_id,
        reel_url=payload.reel_url,
    )
    db.add(row)
    await db.commit()
    return {"id": row.id, "listing_id": row.listing_id, "creator_id": row.creator_id}


@router.get("/v1/creator/fallback/{listing_id}", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def get_fallback_creators_for_listing(
    listing_id: str,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    rows = (
        await db.execute(
            select(ListingCreatorMap, ChannelPartner)
            .join(ChannelPartner, ChannelPartner.id == ListingCreatorMap.creator_id)
            .where(ListingCreatorMap.listing_id == listing_id)
        )
    ).all()
    return {
        "listing_id": listing_id,
        "candidates": [
            {
                "creator_id": cp.id,
                "name": cp.full_name,
                "handle": cp.social_handle,
                "code": cp.tracking_code,
                "reel_url": mp.reel_url,
            }
            for mp, cp in rows
        ],
    }


@router.get("/v1/claims", status_code=status.HTTP_200_OK, dependencies=[Depends(get_current_employee)])
async def list_creator_claims(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    rows = (
        await db.execute(select(AttributionClaim).order_by(desc(AttributionClaim.id)).limit(100))
    ).scalars().all()
    return {
        "claims": [
            {
                "id": c.id,
                "lead_id": c.lead_id,
                "creator_id": c.creator_id,
                "proof_url": c.proof_url,
                "status": c.status,
                "reviewed_by": c.reviewed_by,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in rows
        ]
    }


@router.post("/v1/claims", status_code=status.HTTP_201_CREATED)
async def submit_creator_claim(
    payload: ClaimCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    cp = await _resolve_partner_for_actor(db, actor)
    lead = (await db.execute(select(Lead).where(Lead.lead_id == payload.lead_id, Lead.deleted_at.is_(None)))).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found.")

    claim_days = await _get_setting_int(db, "creator_claim_window_days", 15)
    created_ref = lead.created_at
    if created_ref.tzinfo is None:
        created_ref = created_ref.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) - created_ref > timedelta(days=claim_days):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Claim window of {claim_days} days has expired for this lead.",
        )

    claim = AttributionClaim(
        lead_id=lead.lead_id,
        creator_id=cp.id,
        proof_url=payload.proof_url,
        status="PENDING",
    )
    db.add(claim)
    await db.commit()
    return {"claim_id": claim.id, "status": "PENDING"}


@router.patch("/v1/claims/{claim_id}", status_code=status.HTTP_200_OK)
async def review_creator_claim(
    claim_id: int,
    payload: ClaimReviewRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not is_admin_actor(actor):
        raise HTTPException(status_code=403, detail="Only Admin can approve or reject claims.")
    claim = await db.get(AttributionClaim, claim_id)
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found.")

    decision = payload.decision.strip().upper()
    if decision not in {"APPROVED", "REJECTED"}:
        raise HTTPException(status_code=422, detail="Decision must be APPROVED or REJECTED.")

    now = datetime.now(timezone.utc)
    claim.status = decision
    claim.reviewed_by = actor.employee_id
    claim.reviewed_at = now

    if decision == "APPROVED":
        lead = (await db.execute(select(Lead).where(Lead.lead_id == claim.lead_id))).scalar_one_or_none()
        if lead:
            lead.partner_id = claim.creator_id
            lead.source_owner_type = "CREATOR"
            lead.source_owner_id = str(claim.creator_id)

    db.add(
        AuditLog(
            entity_name="claims",
            entity_id=str(claim.id),
            action=f"CLAIM_{decision}",
            new_state={"lead_id": claim.lead_id, "creator_id": claim.creator_id},
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else "ADMIN",
            timestamp=now,
        )
    )
    await db.commit()
    return {"claim_id": claim.id, "status": claim.status}


@router.get("/v1/creator/me", status_code=status.HTTP_200_OK)
async def get_creator_me_dashboard(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    cp = await _resolve_partner_for_actor(db, actor)
    leads = (
        await db.execute(
            select(Lead).where(Lead.partner_id == cp.id, Lead.deleted_at.is_(None)).order_by(desc(Lead.id)).limit(100)
        )
    ).scalars().all()
    payouts = (
        await db.execute(
            select(PartnerPayout).where(PartnerPayout.partner_id == cp.id).order_by(desc(PartnerPayout.id)).limit(100)
        )
    ).scalars().all()

    return {
        "creator": {
            "id": cp.id,
            "name": cp.full_name,
            "code": cp.tracking_code,
            "ref_link": f"/r/{cp.tracking_code}" if cp.tracking_code else None,
            "level": cp.active_level,
            "terms_accepted_at": cp.terms_accepted_at.isoformat() if cp.terms_accepted_at else None,
        },
        "leads": [
            {
                "lead_id": l.lead_id,
                "mobile_masked": _mask_phone(l.mobile),
                "function": l.function,
                "stage": l.stage,
                "reward_status": l.reward_status or "PENDING_REGISTRY",
            }
            for l in leads
        ],
        "payouts": [
            {
                "payout_code": p.payout_code,
                "amount": float(p.commission_amount or 0),
                "status": p.status,
                "clawback_flag": p.clawback_flag,
            }
            for p in payouts
        ],
    }
