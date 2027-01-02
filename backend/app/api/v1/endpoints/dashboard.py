from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import can_view_all_leads, get_current_employee, has_permission, is_restricted_lead_viewer, is_super_admin
from app.models.callbacks import TblCallback
from app.models.franchise import ChannelPartner
from app.models.identity import Employee, Team
from app.models.inquiries import WebsiteInquiry
from app.models.leads import Lead, LeadActivity, TblLead
from app.models.opportunities import TblOpportunity
from app.models.properties import TblProperty
from app.models.settings import SystemSetting
from app.services.problem_service import problem_service

router = APIRouter(prefix="/v1/admin/dashboard", tags=["admin-dashboard"])

_DASHBOARD_SOURCE_LABELS: Dict[str, str] = {
    "SOURCE_1": "Website Inbound Inquiry",
    "SOURCE_2": "Builder Project Landing",
    "SOURCE_3": "Franchisee / Agent Direct",
    "SOURCE_4": "Request a Callback Form",
    "SOURCE_5": "Report a Problem Form",
    "SOURCE_6": "Bulk CSV Import",
    "SOURCE_7": "WhatsApp Lead",
    "SOURCE_8": "Meta / Facebook Ads",
    "SOURCE_9": "Instagram Lead",
    "SOURCE_10": "Google Search / PPC",
    "SOURCE_11": "Walk-In / Office Visit",
    "SOURCE_12": "Phone Call Direct",
    "WEBSITE": "Website Enquiry",
    "WEBSITE_CONTACT_US": "Website Contact Form",
    "WEBSITE_CALLBACK": "Website Callback",
    "PROPIRA_PROPERTY_DETAIL": "Website Property Detail",
    "WEB_REF_LINK": "Partner Referral Link",
    "CP_PORTAL": "Channel Partner Portal",
    "BULK_IMPORT": "Bulk CSV Import",
    "UNKNOWN": "Direct / Unspecified",
}


def _humanize_source(raw: str | None) -> str:
    clean = (raw or "UNKNOWN").strip()
    upper = clean.upper()
    if upper in _DASHBOARD_SOURCE_LABELS:
        return _DASHBOARD_SOURCE_LABELS[upper]
    if upper.startswith("SOURCE_"):
        return f"CRM Source #{upper.split('_', 1)[1]}"
    return clean.replace("_", " ").title() if "_" in clean and clean.isupper() else clean


async def _get_scoped_leads_for_actor(db: AsyncSession, actor: Employee, view_all: bool) -> List[Lead]:
    """Return active non-test leads scoped to actor (matching both Lead.assigned_to and TblLead assignment)."""
    lead_stmt = select(Lead).where(Lead.deleted_at.is_(None), Lead.is_test.is_(False))
    if not view_all:
        tbl_uids = (
            await db.execute(
                select(TblLead.lead_unique_id).where(
                    TblLead.deleted_at.is_(None),
                    TblLead.lead_status != 2,
                    TblLead.lead_unique_id.is_not(None),
                    or_(
                        TblLead.assign_franchstaff_id == actor.id,
                        TblLead.create_by == actor.employee_id,
                    ),
                )
            )
        ).scalars().all()
        conds = [
            Lead.assigned_to == actor.employee_id,
            Lead.assigned_to == str(actor.id),
        ]
        if tbl_uids:
            conds.append(Lead.lead_id.in_(list(set(tbl_uids))))
        lead_stmt = lead_stmt.where(
            or_(*conds),
            or_(Lead.stage.is_(None), Lead.stage.notin_(["DEAD", "LOST", "DISQUALIFIED"])),
        )
    return list((await db.execute(lead_stmt)).scalars().all())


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
    leads_rows: List[Lead] = []
    if can_leads:
        leads_rows = await _get_scoped_leads_for_actor(db, actor, view_all_leads)
        total_leads = len(leads_rows)
        for l in leads_rows:
            if l.is_untouched:
                untouched_count += 1
            stg = (l.stage or "NEW").upper()
            if stg in ("CONVERTED", "WON"):
                leads_by_stage["converted"] += 1
            elif stg in ("DEAD", "DISQUALIFIED", "LOST"):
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
                    TblProperty.deleted_at.is_(None),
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
                    TblProperty.deleted_at.is_(None),
                    or_(TblProperty.recyclebin_status == 1, TblProperty.delete_request_sent == 1),
                )
            )
        ).scalar_one()
        total_props = (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(
                    TblProperty.deleted_at.is_(None),
                    TblProperty.recyclebin_status == 0,
                )
            )
        ).scalar_one()
        live_props = (
            await db.execute(
                select(func.count(TblProperty.property_id)).where(
                    TblProperty.deleted_at.is_(None),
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
                    TblProperty.deleted_at.is_(None),
                    or_(TblProperty.sold_status == 1, TblProperty.sold_request_sent == 1),
                )
            )
        ).scalar_one()
        property_summary = {
            "total": total_props,
            "live": live_props,
            "pending_verification": verification_pending,
            "sold": sold_props,
        }

    # Opportunities Donut (live — mutually exclusive slices so New and Missing never overlap, CRM-006)
    opp_stmt = select(TblOpportunity).where(TblOpportunity.deleted_at.is_(None))
    if not view_all_leads and not has_permission(actor, "opportunities", "view_all"):
        opp_stmt = opp_stmt.where(TblOpportunity.assigned_to == actor.employee_id)
    opps = (await db.execute(opp_stmt)).scalars().all()
    now = datetime.now(timezone.utc)
    opp_new = 0
    opp_in_progress = 0
    opp_qualified = 0
    opp_missing = 0
    for o in opps:
        if o.lead_status in (4, 5):
            opp_qualified += 1
        elif (
            o.lead_open == 1
            and getattr(o, "followup_datetime", None)
            and (
                o.followup_datetime
                if o.followup_datetime.tzinfo
                else o.followup_datetime.replace(tzinfo=timezone.utc)
            )
            < now
        ):
            opp_missing += 1
        elif o.lead_status == 0 and o.lead_open == 1:
            opp_new += 1
        elif o.lead_open == 1:
            opp_in_progress += 1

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

    def _as_utc(dt: datetime | None) -> datetime | None:
        if dt is None:
            return None
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt

    def _to_inr(val: Any) -> float:
        try:
            num = float(val or 0)
        except Exception:
            return 0.0
        if num <= 0:
            return 0.0
        # Values <= 1000 represent Crore shorthand in legacy rules; values > 1000 are raw INR
        return num * 10_000_000.0 if num <= 1000 else num

    def _growth_pct(curr: float, prev: float) -> int:
        if prev <= 0:
            return 100 if curr > 0 else 0
        return int(round(((curr - prev) / prev) * 100.0))

    d7_start = now - timedelta(days=7)
    d14_start = now - timedelta(days=14)
    d30_start = now - timedelta(days=30)
    d60_start = now - timedelta(days=60)

    opp_lead_ids = {str(o.source_lead_id).strip() for o in opps if getattr(o, "source_lead_id", None)}

    def _compute_period_metrics(start_dt: datetime | None, prev_start_dt: datetime | None) -> Dict[str, Any]:
        curr_conv = 0
        prev_conv = 0
        curr_pipe = 0.0
        prev_pipe = 0.0

        for l in leads_rows:
            stg = (l.stage or "NEW").upper()
            ts = _as_utc(getattr(l, "updated_at", None) or l.created_at)
            in_curr = start_dt is None or (ts is not None and ts >= start_dt)
            in_prev = (
                start_dt is not None
                and prev_start_dt is not None
                and ts is not None
                and prev_start_dt <= ts < start_dt
            )
            if stg in ("CONVERTED", "WON"):
                if in_curr:
                    curr_conv += 1
                elif in_prev:
                    prev_conv += 1
            if stg not in ("DEAD", "DISQUALIFIED", "LOST") and l.lead_id not in opp_lead_ids:
                val_inr = _to_inr(l.budget_max or l.budget_min)
                if in_curr:
                    curr_pipe += val_inr
                elif in_prev:
                    prev_pipe += val_inr

        for o in opps:
            ts = _as_utc(getattr(o, "updated_at", None) or o.created_at)
            in_curr = start_dt is None or (ts is not None and ts >= start_dt)
            in_prev = (
                start_dt is not None
                and prev_start_dt is not None
                and ts is not None
                and prev_start_dt <= ts < start_dt
            )
            if o.lead_status in (4, 5):
                if in_curr:
                    curr_conv += 1
                elif in_prev:
                    prev_conv += 1
            if o.lead_status != 2:
                val_inr = _to_inr(o.budget_to or o.budget_from)
                if in_curr:
                    curr_pipe += val_inr
                elif in_prev:
                    prev_pipe += val_inr

        return {
            "total_conversions": curr_conv,
            "conversions_growth_pct": _growth_pct(curr_conv, prev_conv) if start_dt is not None else 0,
            "pipeline_value_inr": round(curr_pipe, 2),
            "pipeline_growth_pct": _growth_pct(curr_pipe, prev_pipe) if start_dt is not None else 0,
        }

    conversion_summary = {
        "this_month": _compute_period_metrics(d30_start, d60_start),
        "last_7_days": _compute_period_metrics(d7_start, d14_start),
        "all_time": _compute_period_metrics(None, None),
    }

    return {
        "staff_count": staff_count,
        "teams_count": teams_count,
        "untouched_count": untouched_count,
        "conversion_summary": conversion_summary,
        "verification_pending_count": verification_pending,
        "recycle_count": recycle_count,
        "total_leads": total_leads,
        "leads_by_stage": leads_by_stage,
        "property_summary": property_summary,
        "opportunity_breakdown": [
            {"name": "New", "value": opp_new, "color": "#10b981"},
            {"name": "In Progress", "value": opp_in_progress, "color": "#6366f1"},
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


DEFAULT_COMMISSION_SLABS = [
    {"tier": "L1", "label": "Starter CP", "min_deals": 0, "commission_pct": 1.5, "co_broking_pct": 50.0},
    {"tier": "L2", "label": "Active CP", "min_deals": 3, "commission_pct": 2.0, "co_broking_pct": 55.0},
    {"tier": "L3", "label": "Premier CP", "min_deals": 8, "commission_pct": 2.5, "co_broking_pct": 60.0},
    {"tier": "L4", "label": "Elite Partner", "min_deals": 15, "commission_pct": 3.0, "co_broking_pct": 65.0},
]


class CommissionSlabsPayload(BaseModel):
    slabs: List[Dict[str, Any]]


@router.get("/reports", status_code=status.HTTP_200_OK)
async def get_crm_reports_and_today_focus(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    """Live Today Focus, Team Performance, Lost-Reason Report, Source ROI, CP Leaderboard, and Commission Slabs."""
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    three_hours_ago = now - timedelta(hours=3)
    view_all = can_view_all_leads(actor)

    leads = await _get_scoped_leads_for_actor(db, actor, view_all)

    def _aware(dt: datetime | None) -> datetime | None:
        if not dt:
            return None
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt

    new_today = sum(1 for l in leads if _aware(l.created_at) and _aware(l.created_at) >= today_start)
    overdue_followups = sum(
        1
        for l in leads
        if _aware(l.follow_up_date)
        and _aware(l.follow_up_date) < now
        and (l.stage or "").upper() not in ("WON", "CONVERTED", "LOST", "DISQUALIFIED")
    )
    untouched_over_3h = sum(
        1
        for l in leads
        if l.is_untouched and _aware(l.created_at) and _aware(l.created_at) <= three_hours_ago
    )
    site_visits = sum(1 for l in leads if (l.stage or "").upper() in ("SITE_VISIT", "MEETING"))

    # Lost Reasons & Source ROI
    lost_map: Dict[str, int] = {}
    source_map: Dict[str, Dict[str, int]] = {}
    agent_map: Dict[str, Dict[str, int]] = {}

    for l in leads:
        stg = (l.stage or "NEW").upper()
        if stg in ("LOST", "DISQUALIFIED"):
            reason = (l.lost_reason or "Unspecified").strip()
            lost_map[reason] = lost_map.get(reason, 0) + 1

        src = _humanize_source(l.source)
        s_bucket = source_map.setdefault(src, {"total": 0, "won": 0})
        s_bucket["total"] += 1
        if stg in ("WON", "CONVERTED"):
            s_bucket["won"] += 1

        emp_key = (l.assigned_to or "").strip() or "UNASSIGNED"
        a_bucket = agent_map.setdefault(emp_key, {"new": 0, "called": 0, "visits": 0, "won": 0, "untouched": 0})
        if stg == "NEW":
            a_bucket["new"] += 1
        if not l.is_untouched:
            a_bucket["called"] += 1
        else:
            a_bucket["untouched"] += 1
        if stg in ("SITE_VISIT", "MEETING"):
            a_bucket["visits"] += 1
        if stg in ("WON", "CONVERTED"):
            a_bucket["won"] += 1

    emp_rows = (await db.execute(select(Employee.id, Employee.employee_id, Employee.name))).all()
    emp_names: Dict[str, str] = {"UNASSIGNED": "Unassigned"}
    for int_id, eid, ename in emp_rows:
        if ename:
            if eid:
                emp_names[str(eid).strip()] = ename
            emp_names[str(int_id)] = ename
    team_performance = [
        {"employee_id": eid, "name": emp_names.get(eid, f"Advisor ({eid})"), **counts}
        for eid, counts in agent_map.items()
    ]

    # CP Leaderboard
    cp_rows = (
        await db.execute(select(ChannelPartner).where(ChannelPartner.deleted_at.is_(None)))
    ).scalars().all()
    cp_leads_count: Dict[int, Dict[str, int]] = {}
    for l in leads:
        if l.partner_id:
            cb = cp_leads_count.setdefault(l.partner_id, {"leads": 0, "won": 0})
            cb["leads"] += 1
            if (l.stage or "").upper() in ("WON", "CONVERTED"):
                cb["won"] += 1
    cp_leaderboard = sorted(
        [
            {
                "partner_code": cp.partner_code,
                "name": cp.full_name,
                "access_level": cp.access_level,
                "leads": cp_leads_count.get(cp.id, {}).get("leads", 0),
                "won": cp_leads_count.get(cp.id, {}).get("won", 0),
            }
            for cp in cp_rows
        ],
        key=lambda x: (x["won"], x["leads"]),
        reverse=True,
    )[:10]

    # Commission Slabs
    slab_setting = (
        await db.execute(select(SystemSetting).where(SystemSetting.key == "cp_commission_slabs"))
    ).scalar_one_or_none()
    slabs = DEFAULT_COMMISSION_SLABS
    if slab_setting and slab_setting.value:
        try:
            slabs = json.loads(slab_setting.value)
        except Exception:
            slabs = DEFAULT_COMMISSION_SLABS

    # Lead Ageing (computed from the same scoped leads list)
    ageing_buckets = {"0-24h": 0, "1-3d": 0, "3-7d": 0, "7d+": 0}
    for l in leads:
        stg = (l.stage or "").upper()
        if stg in ("WON", "CONVERTED", "LOST", "DISQUALIFIED"):
            continue
        if not l.created_at:
            continue
        created_utc = l.created_at if l.created_at.tzinfo else l.created_at.replace(tzinfo=timezone.utc)
        age_hours = max(0.0, (now - created_utc).total_seconds() / 3600.0)
        if age_hours <= 24:
            ageing_buckets["0-24h"] += 1
        elif age_hours <= 72:
            ageing_buckets["1-3d"] += 1
        elif age_hours <= 168:
            ageing_buckets["3-7d"] += 1
        else:
            ageing_buckets["7d+"] += 1

    return {
        "today_focus": {
            "new_today": new_today,
            "overdue_followups": overdue_followups,
            "untouched_over_3h": untouched_over_3h,
            "site_visits": site_visits,
        },
        "team_performance": team_performance if (view_all or has_permission(actor, "staff")) else [],
        "lost_reasons": [{"reason": k, "count": v} for k, v in sorted(lost_map.items(), key=lambda x: -x[1])],
        "source_roi": [{"source": k, **v} for k, v in sorted(source_map.items(), key=lambda x: -x[1]["total"])],
        "lead_ageing": [{"bucket": k, "count": v} for k, v in ageing_buckets.items()],
        "cp_leaderboard": cp_leaderboard,
        "commission_slabs": slabs,
    }


@router.put("/commission-slabs", status_code=status.HTTP_200_OK)
async def update_commission_slabs(
    payload: CommissionSlabsPayload,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not (is_super_admin(actor) or (actor.role and actor.role.code == "FINANCE_PAYOUTS")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only SuperAdmin or Finance & Payouts can update commission slabs.",
        )
    setting = (
        await db.execute(select(SystemSetting).where(SystemSetting.key == "cp_commission_slabs"))
    ).scalar_one_or_none()
    val = json.dumps(payload.slabs)
    if setting:
        setting.value = val
    else:
        db.add(
            SystemSetting(
                key="cp_commission_slabs",
                value=val,
                data_type="JSON",
                category="FRANCHISE",
                description="CP Tier Commission Slabs",
            )
        )
    await db.commit()
    return {"status": "success", "commission_slabs": payload.slabs}
