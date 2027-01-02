from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import can_view_all_leads, get_current_employee, is_restricted_lead_viewer, mask_phone
from app.models.identity import Employee
from app.models.leads import Lead, LeadActivity, SiteVisit
from app.services.notifications.staff_notification_service import notify_staff

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/v1/site-visits", tags=["site-visits"])


class SiteVisitCreate(BaseModel):
    lead_id: str = Field(..., min_length=1, max_length=32)
    property_id: Optional[str] = Field(None, max_length=64)
    property_title: Optional[str] = Field(None, max_length=255)
    agent_id: Optional[str] = Field(None, max_length=32)
    scheduled_date: str = Field(..., min_length=8, max_length=16, description="YYYY-MM-DD")
    scheduled_time: str = Field(..., min_length=4, max_length=16, description="HH:MM")
    notes: Optional[str] = None
    send_reminders: bool = True


class SiteVisitOutcomeUpdate(BaseModel):
    status: str = Field(..., description="COMPLETED | NO_SHOW | RESCHEDULED | CANCELLED")
    outcome: Optional[str] = Field(None, max_length=64)
    notes: Optional[str] = None
    rescheduled_date: Optional[str] = Field(None, max_length=16)
    rescheduled_time: Optional[str] = Field(None, max_length=16)


def _serialize_visit(
    v: SiteVisit,
    lead: Optional[Lead],
    emp_map: Dict[str, str],
    restricted: bool,
) -> Dict[str, Any]:
    buyer_mobile = lead.mobile if lead else None
    if restricted and buyer_mobile:
        buyer_mobile = mask_phone(buyer_mobile)
    return {
        "id": v.id,
        "lead_id": v.lead_id,
        "lead_name": lead.full_name if lead else None,
        "buyer_mobile": buyer_mobile,
        "property_id": v.property_id,
        "property_title": v.property_title,
        "agent_id": v.agent_id,
        "agent_name": emp_map.get(v.agent_id or "", v.agent_id or "Unassigned"),
        "scheduled_date": v.scheduled_date,
        "scheduled_time": v.scheduled_time,
        "status": v.status,
        "outcome": v.outcome,
        "buyer_reminded": v.buyer_reminded,
        "agent_reminded": v.agent_reminded,
        "notes": None if restricted else v.notes,
        "created_by": v.created_by,
        "created_at": v.created_at.isoformat() if v.created_at else None,
    }


@router.get("", status_code=status.HTTP_200_OK, summary="List site visits & calendar view")
async def list_site_visits(
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    agent_id: Optional[str] = Query(None),
    visit_status: Optional[str] = Query(None, alias="status"),
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    stmt = select(SiteVisit).order_by(SiteVisit.scheduled_date.asc(), SiteVisit.scheduled_time.asc(), desc(SiteVisit.id))
    if not can_view_all_leads(actor):
        stmt = stmt.where(SiteVisit.agent_id == actor.employee_id)
    if from_date:
        stmt = stmt.where(SiteVisit.scheduled_date >= from_date.strip())
    if to_date:
        stmt = stmt.where(SiteVisit.scheduled_date <= to_date.strip())
    if agent_id:
        stmt = stmt.where(SiteVisit.agent_id == agent_id.strip())
    if visit_status:
        stmt = stmt.where(SiteVisit.status == visit_status.strip().upper())

    visits = (await db.execute(stmt)).scalars().all()
    lead_ids = list({v.lead_id for v in visits})
    lead_map: Dict[str, Lead] = {}
    if lead_ids:
        l_rows = (await db.execute(select(Lead).where(Lead.lead_id.in_(lead_ids)))).scalars().all()
        lead_map = {l.lead_id: l for l in l_rows}

    emp_rows = (await db.execute(select(Employee.employee_id, Employee.name).where(Employee.deleted_at.is_(None)))).all()
    emp_map = {eid: name for eid, name in emp_rows}
    restricted = is_restricted_lead_viewer(actor)

    items = [_serialize_visit(v, lead_map.get(v.lead_id), emp_map, restricted) for v in visits]
    calendar: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for item in items:
        calendar[item["scheduled_date"]].append(item)

    return {"total": len(items), "items": items, "calendar": dict(calendar)}


@router.post("", status_code=status.HTTP_201_CREATED, summary="Schedule a property site visit")
async def schedule_site_visit(
    payload: SiteVisitCreate,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    lead = (
        await db.execute(select(Lead).where(Lead.lead_id == payload.lead_id.strip(), Lead.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Lead {payload.lead_id} not found.")

    target_agent = (payload.agent_id or lead.assigned_to or actor.employee_id).strip()
    visit = SiteVisit(
        lead_id=lead.lead_id,
        property_id=payload.property_id or lead.related_listing_id,
        property_title=payload.property_title,
        agent_id=target_agent,
        scheduled_date=payload.scheduled_date.strip(),
        scheduled_time=payload.scheduled_time.strip(),
        status="SCHEDULED",
        buyer_reminded=bool(payload.send_reminders),
        agent_reminded=bool(payload.send_reminders),
        notes=payload.notes,
        created_by=actor.employee_id,
    )
    db.add(visit)

    if (lead.stage or "").upper() not in ("WON", "CONVERTED", "LOST", "DISQUALIFIED"):
        lead.stage = "SITE_VISIT"
        lead.is_untouched = False
        lead.updated_at = datetime.now(timezone.utc)

    db.add(
        LeadActivity(
            lead_id=lead.lead_id,
            action_type="SITE_VISIT_SCHEDULED",
            outcome="SCHEDULED",
            note=(
                f"Site visit scheduled for {visit.scheduled_date} at {visit.scheduled_time} "
                f"(Property: {visit.property_title or visit.property_id or 'TBD'}, Agent: {target_agent}). "
                f"Reminders sent: buyer={visit.buyer_reminded}, agent={visit.agent_reminded}."
            ),
            logged_by=actor.employee_id,
            performed_by=actor.employee_id,
        )
    )
    await db.commit()
    await db.refresh(visit)

    recipients = [eid for eid in (visit.agent_id, lead.assigned_to) if eid]
    if recipients:
        try:
            await notify_staff(
                db,
                category="SITE_VISIT",
                event_type="SITE_VISIT_SCHEDULED",
                title=f"Site Visit Scheduled ({visit.scheduled_date})",
                body=(
                    f"Visit for {lead.full_name or lead.lead_id} at {visit.scheduled_time} "
                    f"({visit.property_title or visit.property_id or 'Property'})."
                ),
                target_screen="SiteVisits",
                target_id=str(visit.id),
                payload={"visitId": visit.id, "leadId": lead.lead_id},
                channel_id="propira_assignments",
                employee_ids=recipients,
                exclude_employee_id=actor.employee_id,
            )
            if db.in_transaction():
                await db.commit()
        except Exception as exc:
            logger.warning("Site visit schedule notification failed (%s): %s", visit.id, exc)

    emp_rows = (await db.execute(select(Employee.employee_id, Employee.name))).all()
    emp_map = {eid: name for eid, name in emp_rows}
    return _serialize_visit(visit, lead, emp_map, is_restricted_lead_viewer(actor))


create_site_visit = schedule_site_visit


@router.post("/{visit_id}/remind", status_code=status.HTTP_200_OK, summary="Send reminders to buyer and agent")
async def send_site_visit_reminders(
    visit_id: int,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    visit = await db.get(SiteVisit, visit_id)
    if not visit:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Site visit not found.")
    visit.buyer_reminded = True
    visit.agent_reminded = True
    visit.updated_at = datetime.now(timezone.utc)
    db.add(
        LeadActivity(
            lead_id=visit.lead_id,
            action_type="SITE_VISIT_REMINDER",
            outcome="Reminders Dispatched",
            note=f"Buyer and agent ({visit.agent_id}) reminded for site visit on {visit.scheduled_date} at {visit.scheduled_time}.",
            logged_by=actor.employee_id,
            performed_by=actor.employee_id,
        )
    )
    await db.commit()
    return {"status": "success", "visit_id": visit.id, "buyer_reminded": True, "agent_reminded": True}


@router.patch("/{visit_id}/outcome", status_code=status.HTTP_200_OK, summary="Capture site visit outcome")
async def update_site_visit_outcome(
    visit_id: int,
    payload: SiteVisitOutcomeUpdate,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    visit = await db.get(SiteVisit, visit_id)
    if not visit:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Site visit not found.")
    st = payload.status.strip().upper()
    if st not in {"SCHEDULED", "COMPLETED", "NO_SHOW", "RESCHEDULED", "CANCELLED"}:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid visit status.")

    visit.status = st
    visit.outcome = payload.outcome or st
    if payload.notes is not None:
        visit.notes = payload.notes
    if st == "RESCHEDULED" and payload.rescheduled_date:
        visit.scheduled_date = payload.rescheduled_date.strip()
        if payload.rescheduled_time:
            visit.scheduled_time = payload.rescheduled_time.strip()
    visit.updated_at = datetime.now(timezone.utc)

    db.add(
        LeadActivity(
            lead_id=visit.lead_id,
            action_type="SITE_VISIT_OUTCOME",
            outcome=visit.outcome,
            note=payload.notes or f"Site visit marked {st}",
            logged_by=actor.employee_id,
            performed_by=actor.employee_id,
        )
    )
    await db.commit()
    await db.refresh(visit)

    lead = (
        await db.execute(select(Lead).where(Lead.lead_id == visit.lead_id, Lead.deleted_at.is_(None)))
    ).scalar_one_or_none()
    recipients = [eid for eid in (visit.agent_id, lead.assigned_to if lead else None) if eid]
    if recipients:
        try:
            await notify_staff(
                db,
                category="SITE_VISIT",
                event_type="SITE_VISIT_UPDATED",
                title=f"Site Visit {visit.status.replace('_', ' ').title()} ({visit.lead_id})",
                body=(
                    f"Site visit for {(lead.full_name if lead else None) or visit.lead_id} "
                    f"on {visit.scheduled_date} {visit.scheduled_time} marked {visit.status}."
                ),
                target_screen="SiteVisits",
                target_id=str(visit.id),
                payload={"visitId": visit.id, "leadId": visit.lead_id, "status": visit.status},
                channel_id="propira_assignments",
                employee_ids=recipients,
                exclude_employee_id=actor.employee_id,
            )
            if db.in_transaction():
                await db.commit()
        except Exception as exc:
            logger.warning("Site visit outcome notification failed (%s): %s", visit.id, exc)

    return {"status": "success", "visit_id": visit.id, "visit_status": visit.status, "outcome": visit.outcome}
