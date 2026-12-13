from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import can_view_all_leads, get_current_employee, has_permission, is_restricted_lead_viewer
from app.models.callbacks import TblCallback
from app.models.identity import Employee, Team
from app.models.inquiries import WebsiteInquiry
from app.models.leads import Lead, LeadActivity
from app.models.opportunities import TblOpportunity
from app.models.properties import TblProperty
from app.services.problem_service import problem_service

router = APIRouter(prefix="/v1/admin/dashboard", tags=["admin-dashboard"])


@router.get("/stats", status_code=status.HTTP_200_OK)
async def get_live_dashboard_stats(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    """Live, role-scoped CRM dashboard metrics replacing all hardcoded demo figures."""
    view_all_leads = can_view_all_leads(actor)
    can_leads = has_permission(actor, "leads")
    can_props = has_permission(actor, "properties")
    can_staff = has_permission(actor, "staff")
    restricted = is_restricted_lead_viewer(actor)

    staff_count = 0
    teams_count = 0
    if can_staff or view_all_leads:
        staff_count = (
            await db.execute(
                select(func.count(Employee.id)).where(
                    Employee.is_active.is_(True),
                    Employee.deleted_at.is_(None),
                )
            )
        ).scalar_one()
        teams_count = (
            await db.execute(
                select(func.count(Team.id)).where(
                    Team.is_active.is_(True),
                    Team.deleted_at.is_(None),
                )
            )
        ).scalar_one()

    # Leads & Untouched
    untouched_count = 0
    leads_by_stage = {"new": 0, "in_progress": 0, "site_visit": 0, "qualified": 0, "converted": 0, "disqualified": 0}
    total_leads = 0
    if can_leads:
        lead_stmt = select(Lead).where(Lead.deleted_at.is_(None), Lead.is_test.is_(False))
        if not view_all_leads:
            lead_stmt = lead_stmt.where(Lead.assigned_to == actor.employee_id)
        leads_rows = (await db.execute(lead_stmt)).scalars().all()
        total_leads = len(leads_rows)
        for l in leads_rows:
            if l.is_untouched:
                untouched_count += 1
            stg = (l.stage or "NEW").upper()
            if stg in ("CONVERTED", "WON"):
                leads_by_stage["converted"] += 1
            elif stg in ("DISQUALIFIED", "LOST"):
                leads_by_stage["disqualified"] += 1
            elif stg == "QUALIFIED":
                leads_by_stage["qualified"] += 1
            elif stg in ("SITE_VISIT", "MEETING"):
                leads_by_stage["site_visit"] += 1
            elif stg in ("IN_PROGRESS", "CONTACTED", "CONNECTED"):
                leads_by_stage["in_progress"] += 1
            else:
                leads_by_stage["new"] += 1

    # Properties & Verifications
    verification_pending = 0
    recycle_count = 0
    property_summary = {"total": 0, "live": 0, "pending_verification": 0, "sold": 0}
    if can_props:
        verification_pending = (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(
                    TblProperty.verified_status == 0,
                    TblProperty.is_active == 0,
                    TblProperty.recyclebin_status == 0,
                    TblProperty.delete_request_sent == 0,
                )
            )
        ).scalar_one()
        recycle_count = (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(
                    or_(TblProperty.recyclebin_status == 1, TblProperty.delete_request_sent == 1)
                )
            )
        ).scalar_one()
        total_props = (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(TblProperty.recyclebin_status == 0)
            )
        ).scalar_one()
        live_props = (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(
                    TblProperty.verified_status == 1,
                    TblProperty.is_active == 1,
                    TblProperty.recyclebin_status == 0,
                    TblProperty.sold_status == 0,
                )
            )
        ).scalar_one()
        sold_props = (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(
                    or_(TblProperty.sold_status == 1, TblProperty.sold_request_sent == 1)
                )
            )
        ).scalar_one()
        property_summary = {
            "total": total_props,
            "live": live_props,
            "pending_verification": verification_pending,
            "sold": sold_props,
        }

    # Opportunities Donut (live)
    opp_stmt = select(TblOpportunity).where(TblOpportunity.deleted_at.is_(None))
    if not view_all_leads and not has_permission(actor, "opportunities", "view_all"):
        opp_stmt = opp_stmt.where(TblOpportunity.assigned_to == actor.employee_id)
    opps = (await db.execute(opp_stmt)).scalars().all()
    now = datetime.now(timezone.utc)
    opp_new = sum(1 for o in opps if o.lead_status == 0 and o.lead_open == 1)
    opp_open = sum(1 for o in opps if o.lead_open == 1)
    opp_qualified = sum(1 for o in opps if o.lead_status in (4, 5))
    opp_missing = sum(
        1
        for o in opps
        if getattr(o, "followup_datetime", None)
        and o.followup_datetime.replace(tzinfo=timezone.utc) < now
        and o.lead_open == 1
    )
    opp_all = len(opps)

    # Website Forms / Call Performance (live)
    cb_total = (await db.execute(select(func.count(TblCallback.callback_id)).where(TblCallback.deleted_at.is_(None)))).scalar_one()
    cb_connected = (await db.execute(select(func.count(TblCallback.callback_id)).where(TblCallback.deleted_at.is_(None), TblCallback.lead_status >= 1))).scalar_one()
    cb_converted = (await db.execute(select(func.count(TblCallback.callback_id)).where(TblCallback.deleted_at.is_(None), TblCallback.lead_status == 5))).scalar_one()
    prob_res = await problem_service.list_problems(db=db, actor=actor, limit=1, offset=0)
    prob_counts = prob_res.get("counts", {})
    prob_total = int(prob_counts.get("all", 0))
    prob_solved = int(prob_counts.get("solved", 0))
    inq_total = (await db.execute(select(func.count(WebsiteInquiry.id)).where(WebsiteInquiry.deleted_at.is_(None)))).scalar_one()

    act_stmt = select(LeadActivity).order_by(LeadActivity.created_at.desc()).limit(10)
    if not view_all_leads:
        act_stmt = act_stmt.where(LeadActivity.performed_by == actor.employee_id)
    recent_acts = (await db.execute(act_stmt)).scalars().all()

    return {
        "staff_count": staff_count,
        "teams_count": teams_count,
        "untouched_count": untouched_count,
        "verification_pending_count": verification_pending,
        "recycle_count": recycle_count,
        "total_leads": total_leads,
        "leads_by_stage": leads_by_stage,
        "property_summary": property_summary,
        "opportunity_breakdown": [
            {"name": "New", "value": opp_new, "color": "#10b981"},
            {"name": "Open", "value": opp_open, "color": "#6366f1"},
            {"name": "All", "value": opp_all, "color": "#38bdf8"},
            {"name": "Missing", "value": opp_missing, "color": "#f97316"},
            {"name": "Qualified", "value": opp_qualified, "color": "#d946ef"},
        ],
        "call_performance": [
            {
                "category": "Callbacks",
                "inbound": cb_total,
                "connected": cb_connected,
                "siteVisit": leads_by_stage["site_visit"],
                "followUp": leads_by_stage["in_progress"],
                "missed": max(0, cb_total - cb_connected),
                "totalCalls": cb_total,
            },
            {
                "category": "Problem",
                "inbound": prob_total,
                "connected": prob_solved,
                "siteVisit": 0,
                "followUp": max(0, prob_total - prob_solved),
                "missed": 0,
                "totalCalls": prob_total,
            },
            {
                "category": "Inquiries",
                "inbound": inq_total,
                "connected": cb_converted,
                "siteVisit": 0,
                "followUp": max(0, inq_total - cb_converted),
                "missed": 0,
                "totalCalls": inq_total,
            },
        ],
        "recent_activities": [
            {
                "id": a.id,
                "lead_id": a.lead_id,
                "action_type": a.action_type,
                "outcome": a.outcome,
                "note": None if restricted else a.note,
                "performed_by": a.performed_by,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in recent_acts
        ],
    }
