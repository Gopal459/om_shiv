import logging
from typing import Optional, List
from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_

from app.models.identity import Employee, Role, Team
from app.models.leads import Lead, LeadActivity
from app.services.settings_service import get_system_setting

logger = logging.getLogger(__name__)

SALES_PROPERTY_ROLE_CODES = {
    "FIELD_EXECUTIVE",
    "SALES_EXECUTIVE",
    "SALES_MANAGER",
    "TEAM_LEAD",
    "TELECALLER",
    "SALE",
    "SALES",
}


async def auto_assign_property_to_sales(prop, db: AsyncSession) -> Optional[Employee]:
    """Auto-assign an unassigned TblProperty to the least-loaded active Sales employee (round-robin)."""
    from app.models.properties import TblProperty

    if getattr(prop, "assigned_user_id", 0) and int(prop.assigned_user_id or 0) > 0:
        return None

    stmt = (
        select(Employee, Role.code)
        .join(Role, Employee.role_id == Role.id, isouter=True)
        .where(Employee.is_active == True)
    )
    rows = (await db.execute(stmt)).all()
    if not rows:
        return None

    # Filter out employees on leave; prefer Sales role codes first
    sales_candidates: List[Employee] = []
    fallback_candidates: List[Employee] = []
    for emp, role_code in rows:
        if getattr(emp, "is_on_leave", False):
            continue
        code_up = (role_code or "").upper()
        if code_up in SALES_PROPERTY_ROLE_CODES:
            sales_candidates.append(emp)
        elif code_up not in ("FRANCHISEE_AGENT", "SUPER_ADMIN"):
            fallback_candidates.append(emp)

    candidates = sales_candidates or fallback_candidates
    if not candidates:
        return None

    cand_ids = [c.id for c in candidates]
    counts_rows = (
        await db.execute(
            select(TblProperty.assigned_user_id, func.count(TblProperty.property_id))
            .where(
                TblProperty.assigned_user_id.in_(cand_ids),
                TblProperty.deleted_at.is_(None),
                TblProperty.recyclebin_status == 0,
            )
            .group_by(TblProperty.assigned_user_id)
        )
    ).all()
    counts_map = {int(uid): int(cnt) for uid, cnt in counts_rows if uid is not None}

    candidates.sort(key=lambda e: (counts_map.get(e.id, 0), e.id))
    selected = candidates[0]
    prop.assigned_user_id = selected.id
    prop.assigned_user_date_time = datetime.now(timezone.utc)
    logger.info(
        "Auto-assigned property %s to sales employee %s (id=%s)",
        getattr(prop, "propertyid_no", getattr(prop, "property_id", "")),
        selected.employee_id,
        selected.id,
    )
    return selected


async def assign_lead(
    lead: Lead,
    db: AsyncSession,
    category: Optional[str] = None,
) -> Optional[Employee]:
    """
    Assigns an incoming lead to an eligible sales representative using strict rules table
    and round-robin balancing, with leave cover rerouting.
    """
    # 1. Fetch routing mode (default: STRICT_RULES_TABLE)
    routing_mode = await get_system_setting("lead_routing_mode", db) or "STRICT_RULES_TABLE"

    # 2. Query eligible active employees
    stmt = select(Employee).where(Employee.is_active == True)
    result = await db.execute(stmt)
    employees = result.scalars().all()

    if not employees:
        logger.warning("No active employees available for assignment.")
        return None

    # Filter candidates by category and budget
    candidates: List[Employee] = []
    target_category = (category or "").upper()

    # Determine lead budget in Crores for comparison (if budget is in INR, e.g. 5,000,000 = 0.05 Cr)
    lead_budget_cr: Optional[float] = None
    raw_budget = lead.budget_max or lead.budget_min
    if raw_budget:
        if raw_budget > 1000:
            lead_budget_cr = float(raw_budget) / 10000000.0  # 1 Cr = 10,000,000 INR
        else:
            lead_budget_cr = float(raw_budget)

    for emp in employees:
        # Category check
        if target_category and emp.handled_categories:
            emp_categories = [c.upper() for c in emp.handled_categories]
            if target_category not in emp_categories:
                continue

        # Budget check (if employee has budget constraints defined)
        if lead_budget_cr is not None:
            min_cr = float(emp.budget_min_cr) if emp.budget_min_cr is not None else None
            max_cr = float(emp.budget_max_cr) if emp.budget_max_cr is not None else None

            if min_cr is not None and lead_budget_cr < min_cr:
                continue
            if max_cr is not None and lead_budget_cr > max_cr:
                continue

        candidates.append(emp)

    if not candidates:
        # Fallback to all active employees if strict filters produce no candidates
        candidates = list(employees)

    # 3. Round-Robin Selection: find the candidate with the fewest currently assigned leads
    # Query count of leads assigned to each candidate
    candidate_ids = [c.employee_id for c in candidates]
    count_stmt = (
        select(Lead.assigned_to, func.count(Lead.id).label("lead_count"))
        .where(Lead.assigned_to.in_(candidate_ids))
        .group_by(Lead.assigned_to)
    )
    count_res = await db.execute(count_stmt)
    counts_map = {row[0]: row[1] for row in count_res.all()}

    # Sort candidates by lead count ascending, then by employee_id ascending for deterministic round-robin
    candidates.sort(key=lambda c: (counts_map.get(c.employee_id, 0), c.employee_id))
    selected_emp = candidates[0]

    # 4. Leave Cover Check: If candidate is on leave, reroute to leave_approver or reporting manager
    if getattr(selected_emp, "is_on_leave", False):
        backup_id = selected_emp.leave_approver or selected_emp.reporting_to
        if backup_id:
            backup_stmt = select(Employee).where(
                and_(Employee.employee_id == backup_id, Employee.is_active == True)
            )
            backup_res = await db.execute(backup_stmt)
            backup_emp = backup_res.scalar_one_or_none()
            if backup_emp and not getattr(backup_emp, "is_on_leave", False):
                logger.info(
                    "Employee %s is on leave. Rerouting lead %s to backup %s",
                    selected_emp.employee_id,
                    lead.lead_id,
                    backup_emp.employee_id,
                )
                selected_emp = backup_emp

    # 5. Assign lead and record activity
    lead.assigned_to = selected_emp.employee_id
    activity = LeadActivity(
        lead_id=lead.lead_id,
        action_type="LEAD_ASSIGNED",
        outcome="ASSIGNED",
        note=f"Assigned to {selected_emp.name} ({selected_emp.employee_id}) via {routing_mode}",
        performed_by="SYSTEM",
        stage_before=lead.stage,
        stage_after=lead.stage,
    )
    db.add(activity)
    await db.commit()
    await db.refresh(lead)

    return selected_emp


def infer_property_category_from_looking_type(looking_type: Optional[int]) -> Optional[str]:
    mapping = {
        1: "RESIDENTIAL",
        2: "COMMERCIAL",
        3: "AGRICULTURAL",
        4: "INDUSTRIAL",
    }
    return mapping.get(int(looking_type or 0))


def infer_property_category_from_text(text: Optional[str]) -> Optional[str]:
    """Infer RESIDENTIAL / COMMERCIAL / AGRICULTURAL / INDUSTRIAL from inquiry/call/ad text."""
    if not text:
        return None
    low = text.lower()
    if any(k in low for k in ("industrial", "factory", "warehouse", "shed", "godown", "riico", "mia")):
        return "INDUSTRIAL"
    if any(k in low for k in ("agricultural", "agri ", "farmland", "farm land", "bigha", "kheti", "acre")):
        return "AGRICULTURAL"
    if any(k in low for k in ("commercial", "shop", "showroom", "office", "mall", "sco", "booth")):
        return "COMMERCIAL"
    if any(k in low for k in ("residential", "flat", "apartment", "bhk", "house", "villa", "duplex", "kothi", "plot", "builder floor", "pg")):
        return "RESIDENTIAL"
    return None


async def resolve_assignee_for_lead(
    db: AsyncSession,
    *,
    lead_type: Optional[str] = None,
    property_category: Optional[str] = None,
    city: Optional[str] = None,
    locality: Optional[str] = None,
    source: Optional[str] = None,
    customer_type: Optional[str] = None,
    budget: Optional[float] = None,
    cp_id: Optional[int] = None,
) -> Optional[Employee]:
    """
    Evaluate active AssignmentRule rows ordered by priority (asc), id (asc).
    Supports EMPLOYEE, TEAM, ROLE_ROUND_ROBIN, and CP targets with automatic
    fallback when the primary agent is inactive or on leave.
    """
    from app.models.leads import AssignmentRule
    from app.models.franchise import ChannelPartner

    rules = (
        await db.execute(
            select(AssignmentRule)
            .where(AssignmentRule.is_active.is_(True))
            .order_by(AssignmentRule.priority.asc(), AssignmentRule.id.asc())
        )
    ).scalars().all()

    lt_alias = {
        "BUYER": "BUY",
        "BUY": "BUY",
        "TENANT": "RENT",
        "RENT": "RENT",
        "RENTAL": "RENT",
        "SELLER": "SELL",
        "OWNER": "SELL",
        "SELL": "SELL",
        "PG": "PG",
    }
    raw_lt = (lead_type or "").strip().upper()
    lt_norm = lt_alias.get(raw_lt, raw_lt)
    cat_norm = (property_category or "").strip().upper()
    city_norm = (city or "").strip().lower()
    loc_norm = (locality or "").strip().lower()
    combined_loc = f"{city_norm} {loc_norm}".strip()
    src_norm = (source or "").strip().upper()
    ctype_norm = (customer_type or "").strip().upper()

    async def _get_active_emp(emp_id: Optional[str]) -> Optional[Employee]:
        if not emp_id:
            return None
        return (
            await db.execute(
                select(Employee).where(
                    Employee.employee_id == emp_id,
                    Employee.is_active.is_(True),
                    Employee.deleted_at.is_(None),
                    Employee.is_on_leave.is_(False),
                )
            )
        ).scalar_one_or_none()

    async def _fallback_for_employee(emp_id: Optional[str]) -> Optional[Employee]:
        """Fallback: next active agent in the employee's team pool, then team manager / reporting_to."""
        if not emp_id:
            return None
        orig = (
            await db.execute(
                select(Employee).where(
                    Employee.employee_id == emp_id,
                    Employee.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if not orig:
            return None
        if orig.team_id:
            pool = (
                await db.execute(
                    select(Employee)
                    .where(
                        Employee.team_id == orig.team_id,
                        Employee.employee_id != orig.employee_id,
                        Employee.is_active.is_(True),
                        Employee.deleted_at.is_(None),
                        Employee.is_on_leave.is_(False),
                    )
                    .order_by(Employee.id.asc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            if pool:
                return pool
            team = (
                await db.execute(select(Team).where(Team.id == orig.team_id))
            ).scalar_one_or_none()
            if team and team.leader_employee_id and team.leader_employee_id != orig.employee_id:
                mgr = await _get_active_emp(team.leader_employee_id)
                if mgr:
                    return mgr
        if orig.reporting_to and orig.reporting_to != orig.employee_id:
            rep = await _get_active_emp(orig.reporting_to)
            if rep:
                return rep
        return None

    for rule in rules:
        if rule.lead_type:
            rule_lts = {lt_alias.get(t.strip().upper(), t.strip().upper()) for t in rule.lead_type.split(",") if t.strip()}
            if rule_lts and lt_norm not in rule_lts:
                continue
        rule_cat_raw = (getattr(rule, "property_category", None) or "").strip()
        if rule_cat_raw:
            rule_cats = {t.strip().upper() for t in rule_cat_raw.split(",") if t.strip()}
            if rule_cats and cat_norm not in rule_cats:
                continue
        if rule.city:
            city_tokens = [t.strip().lower() for t in rule.city.split(",") if t.strip()]
            if city_tokens and not any(tok in combined_loc for tok in city_tokens):
                continue
        if rule.locality:
            loc_tokens = [t.strip().lower() for t in rule.locality.split(",") if t.strip()]
            if loc_tokens and not any(tok in combined_loc for tok in loc_tokens):
                continue
        if rule.source and rule.source.strip().upper() != src_norm:
            continue
        if rule.customer_type and rule.customer_type.strip().upper() != ctype_norm:
            continue
        if rule.budget_min is not None and (budget is None or float(budget) < float(rule.budget_min)):
            continue
        if rule.budget_max is not None and (budget is None or float(budget) > float(rule.budget_max)):
            continue
        if rule.target_cp_id is not None and cp_id is not None and rule.target_cp_id != cp_id:
            continue

        ttype = (rule.target_type or "").strip().upper()
        matched_emp: Optional[Employee] = None

        if ttype == "EMPLOYEE":
            matched_emp = await _get_active_emp(rule.target_employee_id)
            if not matched_emp and rule.target_employee_id:
                matched_emp = await _fallback_for_employee(rule.target_employee_id)

        elif ttype == "CP" and rule.target_cp_id:
            cp = (
                await db.execute(
                    select(ChannelPartner).where(
                        ChannelPartner.id == rule.target_cp_id,
                        ChannelPartner.is_active.is_(True),
                        ChannelPartner.deleted_at.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if cp and cp.employee_id:
                matched_emp = await _get_active_emp(cp.employee_id)

        elif ttype == "TEAM" and rule.target_team_id:
            members = (
                await db.execute(
                    select(Employee)
                    .where(
                        Employee.team_id == rule.target_team_id,
                        Employee.is_active.is_(True),
                        Employee.deleted_at.is_(None),
                        Employee.is_on_leave.is_(False),
                    )
                    .order_by(Employee.id.asc())
                )
            ).scalars().all()
            if members:
                idx = rule.round_robin_index % len(members)
                rule.round_robin_index = (rule.round_robin_index + 1) % max(len(members), 1)
                matched_emp = members[idx]

        elif ttype == "ROLE_ROUND_ROBIN" and rule.target_role_code:
            candidates = (
                await db.execute(
                    select(Employee)
                    .join(Role, Employee.role_id == Role.id)
                    .where(
                        Role.code == rule.target_role_code.strip().upper(),
                        Employee.is_active.is_(True),
                        Employee.deleted_at.is_(None),
                        Employee.is_on_leave.is_(False),
                    )
                    .order_by(Employee.id.asc())
                )
            ).scalars().all()
            if candidates:
                idx = rule.round_robin_index % len(candidates)
                rule.round_robin_index = (rule.round_robin_index + 1) % max(len(candidates), 1)
                matched_emp = candidates[idx]

        if matched_emp:
            return matched_emp

        # Fallback when primary agent/team/CP is inactive or on leave
        if rule.fallback_employee_id:
            fb_emp = await _get_active_emp(rule.fallback_employee_id)
            if fb_emp:
                return fb_emp

        # Global fallback to active SALES_MANAGER if rule matched but primary target was inactive
        mgr = (
            await db.execute(
                select(Employee)
                .join(Role, Employee.role_id == Role.id)
                .where(
                    Role.code == "SALES_MANAGER",
                    Employee.is_active.is_(True),
                    Employee.deleted_at.is_(None),
                    Employee.is_on_leave.is_(False),
                )
                .order_by(Employee.id.asc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if mgr:
            return mgr

    return None
