from __future__ import annotations

import json
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import get_current_employee, has_permission, is_super_admin
from app.models.franchise import ChannelPartner
from app.models.identity import Employee, Role, Team
from app.models.leads import AssignmentRule, AssignmentRuleAccess
from app.models.settings import AuditLog

router = APIRouter(prefix="/v1/admin/assignment-rules", tags=["admin-assignment-rules"])

VALID_PROPERTY_CATEGORIES = {"RESIDENTIAL", "COMMERCIAL", "AGRICULTURAL", "INDUSTRIAL"}
VALID_TARGET_TYPES = {"EMPLOYEE", "CP", "TEAM", "ROLE_ROUND_ROBIN"}


class AssignmentRuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    priority: int = Field(default=100, ge=1, le=9999)
    is_active: bool = True
    lead_type: Optional[str] = None
    property_category: Optional[str] = None
    city: Optional[str] = None
    locality: Optional[str] = None
    source: Optional[str] = None
    customer_type: Optional[str] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    notes: Optional[str] = Field(default=None, max_length=255)
    target_type: str = Field(default="EMPLOYEE")  # EMPLOYEE | CP | TEAM | ROLE_ROUND_ROBIN
    target_employee_id: Optional[str] = None
    target_team_id: Optional[int] = None
    target_role_code: Optional[str] = None
    target_cp_id: Optional[int] = None
    fallback_employee_id: Optional[str] = None


class AssignmentRuleUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    priority: Optional[int] = Field(None, ge=1, le=9999)
    is_active: Optional[bool] = None
    lead_type: Optional[str] = None
    property_category: Optional[str] = None
    city: Optional[str] = None
    locality: Optional[str] = None
    source: Optional[str] = None
    customer_type: Optional[str] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    notes: Optional[str] = Field(default=None, max_length=255)
    target_type: Optional[str] = None
    target_employee_id: Optional[str] = None
    target_team_id: Optional[int] = None
    target_role_code: Optional[str] = None
    target_cp_id: Optional[int] = None
    fallback_employee_id: Optional[str] = None


class RuleTransferRequest(BaseModel):
    from_target_type: str = Field(..., description="EMPLOYEE or CP")
    from_employee_id: Optional[str] = None
    from_cp_id: Optional[int] = None
    to_target_type: str = Field(..., description="EMPLOYEE or CP")
    to_employee_id: Optional[str] = None
    to_cp_id: Optional[int] = None
    scope: str = Field(default="FULL", description="FULL or PARTIAL")
    rule_ids: Optional[List[int]] = None
    mode: str = Field(default="MOVE", description="MOVE or COPY")


class RuleAccessGrantRequest(BaseModel):
    employee_id: str = Field(..., min_length=2, max_length=32)
    access_level: str = Field(default="FULL", description="FULL or PARTIAL")
    can_view: bool = True
    can_create_edit: bool = True
    can_transfer: bool = True
    can_delete: bool = True
    allowed_categories: Optional[List[str]] = None
    allowed_locations: Optional[List[str]] = None


class RuleAccessTransferRequest(BaseModel):
    from_employee_id: str = Field(..., min_length=2, max_length=32)
    to_employee_id: str = Field(..., min_length=2, max_length=32)
    mode: str = Field(default="MOVE", description="MOVE or COPY")
    access_level: Optional[str] = None  # FULL or PARTIAL (optional override for partial transfer)
    can_view: Optional[bool] = None
    can_create_edit: Optional[bool] = None
    can_transfer: Optional[bool] = None
    can_delete: Optional[bool] = None
    allowed_categories: Optional[List[str]] = None
    allowed_locations: Optional[List[str]] = None


def _parse_json_list(raw: Optional[str]) -> Optional[List[str]]:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            cleaned = [str(x).strip() for x in parsed if str(x).strip()]
            return cleaned or None
    except Exception:
        pass
    return None


async def _resolve_actor_rule_access(db: AsyncSession, actor: Employee) -> Dict[str, Any]:
    """Compute effective Lead Assign Rule permissions for the logged-in employee."""
    if is_super_admin(actor):
        return {
            "is_super_admin": True,
            "access_level": "FULL",
            "can_view": True,
            "can_create_edit": True,
            "can_transfer": True,
            "can_delete": True,
            "can_delegate": True,
            "allowed_categories": None,
            "allowed_locations": None,
        }

    row = (
        await db.execute(
            select(AssignmentRuleAccess).where(AssignmentRuleAccess.employee_id == actor.employee_id)
        )
    ).scalar_one_or_none()
    if row:
        is_full = (row.access_level or "").upper() == "FULL"
        return {
            "is_super_admin": False,
            "access_level": "FULL" if is_full else "PARTIAL",
            "can_view": True if is_full else bool(row.can_view),
            "can_create_edit": True if is_full else bool(row.can_create_edit),
            "can_transfer": True if is_full else bool(row.can_transfer),
            "can_delete": True if is_full else bool(row.can_delete),
            "can_delegate": False,
            "allowed_categories": None if is_full else _parse_json_list(row.allowed_categories),
            "allowed_locations": None if is_full else _parse_json_list(row.allowed_locations),
        }

    # Fallback to RBAC role permissions (assignment_rules or legacy settings)
    role_view = has_permission(actor, "assignment_rules", "view") or has_permission(actor, "settings", "view_settings")
    role_edit = has_permission(actor, "assignment_rules", "create_edit") or has_permission(actor, "settings", "edit_settings")
    role_transfer = has_permission(actor, "assignment_rules", "transfer") or has_permission(actor, "settings", "edit_settings")
    role_delete = has_permission(actor, "assignment_rules", "delete") or has_permission(actor, "settings", "edit_settings")
    has_any = role_view or role_edit or role_transfer or role_delete
    return {
        "is_super_admin": False,
        "access_level": "FULL" if (role_view and role_edit and role_transfer and role_delete) else ("PARTIAL" if has_any else "NONE"),
        "can_view": has_any,
        "can_create_edit": role_edit,
        "can_transfer": role_transfer,
        "can_delete": role_delete,
        "can_delegate": False,
        "allowed_categories": None,
        "allowed_locations": None,
    }


def _normalize_multi_tokens(raw: Optional[str], valid_set: Optional[set[str]] = None, field_name: str = "field") -> Optional[str]:
    if not raw or not raw.strip():
        return None
    tokens = []
    for part in raw.split(","):
        tok = part.strip().upper()
        if not tok:
            continue
        if valid_set is not None and tok not in valid_set:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid {field_name}: {tok}")
        if tok not in tokens:
            tokens.append(tok)
    return ",".join(tokens) if tokens else None


def _check_partial_scope(access: Dict[str, Any], prop_category: Optional[str], city: Optional[str], locality: Optional[str]) -> None:
    allowed_cats = access.get("allowed_categories")
    if allowed_cats:
        allowed_upper = {c.upper() for c in allowed_cats}
        cat_tokens = [c.strip().upper() for c in (prop_category or "").split(",") if c.strip()]
        if not cat_tokens or not all(ct in allowed_upper for ct in cat_tokens):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Your partial rule access only permits categories: {', '.join(sorted(allowed_upper))}",
            )
    allowed_locs = access.get("allowed_locations")
    if allowed_locs:
        allowed_lower = {loc.lower() for loc in allowed_locs}
        combined = f"{city or ''} {locality or ''}".strip().lower()
        if not combined or not any(loc in combined for loc in allowed_lower):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Your partial rule access only permits locations: {', '.join(allowed_locs)}",
            )


def _serialize_rule(
    r: AssignmentRule,
    emp_map: Optional[Dict[str, str]] = None,
    cp_map: Optional[Dict[int, str]] = None,
    team_map: Optional[Dict[int, str]] = None,
) -> Dict[str, Any]:
    emp_map = emp_map or {}
    cp_map = cp_map or {}
    team_map = team_map or {}

    ttype = (r.target_type or "ROLE_ROUND_ROBIN").upper()
    if ttype == "EMPLOYEE":
        target_label = emp_map.get(r.target_employee_id or "", r.target_employee_id or "Unassigned Employee")
    elif ttype == "CP":
        target_label = cp_map.get(r.target_cp_id or 0, f"CP #{r.target_cp_id}")
    elif ttype == "TEAM":
        target_label = team_map.get(r.target_team_id or 0, f"Team #{r.target_team_id}")
    else:
        target_label = r.target_role_code or "Role Round-Robin"

    return {
        "id": r.id,
        "name": r.name,
        "priority": r.priority,
        "is_active": r.is_active,
        "lead_type": r.lead_type,
        "property_category": getattr(r, "property_category", None),
        "city": r.city,
        "locality": r.locality,
        "source": r.source,
        "customer_type": r.customer_type,
        "budget_min": float(r.budget_min) if r.budget_min is not None else None,
        "budget_max": float(r.budget_max) if r.budget_max is not None else None,
        "notes": getattr(r, "notes", None),
        "target_type": ttype,
        "target_employee_id": r.target_employee_id,
        "target_employee_name": emp_map.get(r.target_employee_id or "") if r.target_employee_id else None,
        "target_team_id": r.target_team_id,
        "target_team_name": team_map.get(r.target_team_id or 0) if r.target_team_id else None,
        "target_role_code": r.target_role_code,
        "target_cp_id": r.target_cp_id,
        "target_cp_name": cp_map.get(r.target_cp_id or 0) if r.target_cp_id else None,
        "target_label": target_label,
        "fallback_employee_id": r.fallback_employee_id,
        "fallback_employee_name": emp_map.get(r.fallback_employee_id or "") if r.fallback_employee_id else None,
        "round_robin_index": r.round_robin_index,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


async def _lookup_maps(db: AsyncSession) -> tuple[Dict[str, str], Dict[int, str], Dict[int, str]]:
    emps = (await db.execute(select(Employee.employee_id, Employee.name).where(Employee.deleted_at.is_(None)))).all()
    emp_map = {eid: ename for eid, ename in emps}
    cps = (
        await db.execute(
            select(ChannelPartner.id, ChannelPartner.full_name, ChannelPartner.partner_code).where(
                ChannelPartner.deleted_at.is_(None)
            )
        )
    ).all()
    cp_map = {cid: f"{cname} ({ccode})" for cid, cname, ccode in cps}
    teams = (await db.execute(select(Team.id, Team.name).where(Team.deleted_at.is_(None)))).all()
    team_map = {tid: tname for tid, tname in teams}
    return emp_map, cp_map, team_map


@router.get("/my-access", status_code=status.HTTP_200_OK)
async def get_my_rule_access(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    return await _resolve_actor_rule_access(db, actor)


@router.get("/targets", status_code=status.HTTP_200_OK)
async def list_assignment_targets(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    access = await _resolve_actor_rule_access(db, actor)
    if not access["can_view"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Permission denied for Lead Assign Rules")

    emp_rows = (
        await db.execute(
            select(Employee)
            .where(Employee.is_active.is_(True), Employee.deleted_at.is_(None))
            .order_by(Employee.name.asc())
        )
    ).scalars().all()
    cp_rows = (
        await db.execute(
            select(ChannelPartner)
            .where(ChannelPartner.is_active.is_(True), ChannelPartner.deleted_at.is_(None))
            .order_by(ChannelPartner.full_name.asc())
        )
    ).scalars().all()
    team_rows = (
        await db.execute(
            select(Team)
            .where(Team.is_active.is_(True), Team.deleted_at.is_(None))
            .order_by(Team.name.asc())
        )
    ).scalars().all()
    role_rows = (
        await db.execute(
            select(Role)
            .where(Role.is_active.is_(True), Role.deleted_at.is_(None))
            .order_by(Role.name.asc())
        )
    ).scalars().all()

    return {
        "employees": [
            {
                "employee_id": e.employee_id,
                "name": e.name,
                "mobile": e.mobile,
                "role_code": e.role.code if e.role else None,
                "role_name": e.role.name if e.role else None,
                "is_on_leave": bool(getattr(e, "is_on_leave", False)),
            }
            for e in emp_rows
        ],
        "channel_partners": [
            {
                "id": cp.id,
                "partner_code": cp.partner_code,
                "full_name": cp.full_name,
                "company_name": cp.company_name,
                "mobile": cp.mobile,
                "city": cp.city,
                "cp_type": cp.cp_type,
                "employee_id": cp.employee_id,
            }
            for cp in cp_rows
        ],
        "teams": [
            {"id": t.id, "name": t.name, "code": t.code, "city": t.city}
            for t in team_rows
        ],
        "roles": [
            {"code": r.code, "name": r.name}
            for r in role_rows
        ],
    }


@router.get("", status_code=status.HTTP_200_OK)
async def list_assignment_rules(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> List[Dict[str, Any]]:
    access = await _resolve_actor_rule_access(db, actor)
    if not access["can_view"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Permission denied to view Lead Assign Rules")

    rules = (
        await db.execute(
            select(AssignmentRule).order_by(AssignmentRule.priority.asc(), AssignmentRule.id.asc())
        )
    ).scalars().all()
    emp_map, cp_map, team_map = await _lookup_maps(db)
    return [_serialize_rule(r, emp_map, cp_map, team_map) for r in rules]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_assignment_rule(
    payload: AssignmentRuleCreate,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    access = await _resolve_actor_rule_access(db, actor)
    if not access["can_create_edit"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Permission denied to create Lead Assign Rules")

    ttype = payload.target_type.strip().upper()
    if ttype not in VALID_TARGET_TYPES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid target_type")

    prop_cat = _normalize_multi_tokens(payload.property_category, VALID_PROPERTY_CATEGORIES, "property_category")
    lead_type_norm = _normalize_multi_tokens(payload.lead_type, {"BUY", "RENT", "PG", "SELL"}, "lead_type")

    if payload.budget_min is not None and payload.budget_max is not None and payload.budget_min > payload.budget_max:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Minimum budget cannot exceed maximum budget")

    if ttype == "EMPLOYEE" and not (payload.target_employee_id and payload.target_employee_id.strip()):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please select a target Employee")
    if ttype == "CP" and not payload.target_cp_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please select a target Channel Partner (CP)")
    if ttype == "TEAM" and not payload.target_team_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please select a target Team")

    _check_partial_scope(access, prop_cat, payload.city, payload.locality)

    rule = AssignmentRule(
        name=payload.name.strip(),
        priority=payload.priority,
        is_active=payload.is_active,
        lead_type=lead_type_norm,
        property_category=prop_cat,
        city=payload.city.strip() if payload.city and payload.city.strip() else None,
        locality=payload.locality.strip() if payload.locality and payload.locality.strip() else None,
        source=payload.source.strip().upper() if payload.source and payload.source.strip() else None,
        customer_type=payload.customer_type.strip().upper() if payload.customer_type and payload.customer_type.strip() else None,
        budget_min=payload.budget_min,
        budget_max=payload.budget_max,
        notes=payload.notes.strip() if payload.notes and payload.notes.strip() else None,
        target_type=ttype,
        target_employee_id=payload.target_employee_id.strip() if ttype == "EMPLOYEE" and payload.target_employee_id else None,
        target_team_id=payload.target_team_id if ttype == "TEAM" else None,
        target_role_code=payload.target_role_code.strip().upper() if ttype == "ROLE_ROUND_ROBIN" and payload.target_role_code else None,
        target_cp_id=payload.target_cp_id if ttype == "CP" else None,
        fallback_employee_id=payload.fallback_employee_id.strip() if payload.fallback_employee_id and payload.fallback_employee_id.strip() else None,
    )
    db.add(rule)
    db.add(
        AuditLog(
            entity_name="assignment_rules",
            entity_id=payload.name.strip()[:64],
            action="ASSIGNMENT_RULE_CREATE",
            new_state=payload.model_dump(),
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else None,
        )
    )
    await db.commit()
    await db.refresh(rule)
    emp_map, cp_map, team_map = await _lookup_maps(db)
    return _serialize_rule(rule, emp_map, cp_map, team_map)


@router.put("/{rule_id}", status_code=status.HTTP_200_OK)
async def update_assignment_rule(
    rule_id: int,
    payload: AssignmentRuleUpdate,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    access = await _resolve_actor_rule_access(db, actor)
    if not access["can_create_edit"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Permission denied to edit Lead Assign Rules")

    rule = (
        await db.execute(select(AssignmentRule).where(AssignmentRule.id == rule_id))
    ).scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment rule not found")

    data = payload.model_dump(exclude_unset=True)
    next_cat = data.get("property_category", rule.property_category)
    next_city = data.get("city", rule.city)
    next_loc = data.get("locality", rule.locality)
    if "property_category" in data:
        next_cat = _normalize_multi_tokens(data.get("property_category"), VALID_PROPERTY_CATEGORIES, "property_category")
        data["property_category"] = next_cat
    if "lead_type" in data:
        data["lead_type"] = _normalize_multi_tokens(data.get("lead_type"), {"BUY", "RENT", "PG", "SELL"}, "lead_type")

    _check_partial_scope(access, next_cat, next_city, next_loc)

    b_min = data.get("budget_min", float(rule.budget_min) if rule.budget_min is not None else None)
    b_max = data.get("budget_max", float(rule.budget_max) if rule.budget_max is not None else None)
    if b_min is not None and b_max is not None and float(b_min) > float(b_max):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Minimum budget cannot exceed maximum budget")

    for k, v in data.items():
        if k in ("lead_type", "property_category", "source", "customer_type", "target_type", "target_role_code") and isinstance(v, str):
            v = v.strip().upper() or None
        elif k in ("city", "locality", "notes", "target_employee_id", "fallback_employee_id") and isinstance(v, str):
            v = v.strip() or None
        setattr(rule, k, v)

    await db.commit()
    await db.refresh(rule)
    emp_map, cp_map, team_map = await _lookup_maps(db)
    return _serialize_rule(rule, emp_map, cp_map, team_map)


@router.delete("/{rule_id}", status_code=status.HTTP_200_OK)
async def delete_assignment_rule(
    rule_id: int,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    access = await _resolve_actor_rule_access(db, actor)
    if not access["can_delete"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Permission denied to delete Lead Assign Rules")

    rule = (
        await db.execute(select(AssignmentRule).where(AssignmentRule.id == rule_id))
    ).scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment rule not found")
    _check_partial_scope(access, getattr(rule, "property_category", None), rule.city, rule.locality)
    await db.delete(rule)
    await db.commit()
    return {"status": "success", "deleted_rule_id": rule_id}


@router.post("/transfer", status_code=status.HTTP_200_OK)
async def transfer_assignment_rules(
    payload: RuleTransferRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    """Transfer ALL (Full) or SELECTED (Partial) lead assignment rules between Employees and/or CPs."""
    access = await _resolve_actor_rule_access(db, actor)
    if not access["can_transfer"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Permission denied to transfer Lead Assign Rules")

    from_type = payload.from_target_type.strip().upper()
    to_type = payload.to_target_type.strip().upper()
    scope = payload.scope.strip().upper()
    mode = payload.mode.strip().upper()

    if from_type not in ("EMPLOYEE", "CP") or to_type not in ("EMPLOYEE", "CP"):
        raise HTTPException(status_code=400, detail="from_target_type and to_target_type must be EMPLOYEE or CP")
    if scope not in ("FULL", "PARTIAL"):
        raise HTTPException(status_code=400, detail="scope must be FULL or PARTIAL")
    if mode not in ("MOVE", "COPY"):
        raise HTTPException(status_code=400, detail="mode must be MOVE or COPY")

    if from_type == "EMPLOYEE" and not payload.from_employee_id:
        raise HTTPException(status_code=400, detail="from_employee_id is required")
    if from_type == "CP" and not payload.from_cp_id:
        raise HTTPException(status_code=400, detail="from_cp_id is required")
    if to_type == "EMPLOYEE" and not payload.to_employee_id:
        raise HTTPException(status_code=400, detail="to_employee_id is required")
    if to_type == "CP" and not payload.to_cp_id:
        raise HTTPException(status_code=400, detail="to_cp_id is required")

    if (
        from_type == to_type
        and (
            (from_type == "EMPLOYEE" and payload.from_employee_id == payload.to_employee_id)
            or (from_type == "CP" and payload.from_cp_id == payload.to_cp_id)
        )
    ):
        raise HTTPException(status_code=400, detail="Source and target assignee cannot be the same")

    stmt = select(AssignmentRule).where(AssignmentRule.target_type == from_type)
    if from_type == "EMPLOYEE":
        stmt = stmt.where(AssignmentRule.target_employee_id == payload.from_employee_id)
    else:
        stmt = stmt.where(AssignmentRule.target_cp_id == payload.from_cp_id)

    if scope == "PARTIAL":
        if not payload.rule_ids:
            raise HTTPException(status_code=400, detail="Select at least one rule for PARTIAL transfer")
        stmt = stmt.where(AssignmentRule.id.in_(payload.rule_ids))

    matched_rules = (await db.execute(stmt.order_by(AssignmentRule.priority.asc(), AssignmentRule.id.asc()))).scalars().all()
    if not matched_rules:
        raise HTTPException(status_code=404, detail="No matching assignment rules found for source assignee")

    for r in matched_rules:
        _check_partial_scope(access, getattr(r, "property_category", None), r.city, r.locality)

    emp_map, cp_map, _ = await _lookup_maps(db)
    target_short = (
        emp_map.get(payload.to_employee_id or "", payload.to_employee_id or "")
        if to_type == "EMPLOYEE"
        else cp_map.get(payload.to_cp_id or 0, f"CP #{payload.to_cp_id}")
    )

    affected_ids: List[int] = []
    if mode == "MOVE":
        for r in matched_rules:
            r.target_type = to_type
            r.target_employee_id = payload.to_employee_id if to_type == "EMPLOYEE" else None
            r.target_cp_id = payload.to_cp_id if to_type == "CP" else None
            r.target_team_id = None
            r.target_role_code = None
            affected_ids.append(r.id)
    else:
        for r in matched_rules:
            cloned = AssignmentRule(
                name=f"{r.name} ({target_short})"[:150],
                priority=r.priority,
                is_active=r.is_active,
                lead_type=r.lead_type,
                property_category=getattr(r, "property_category", None),
                city=r.city,
                locality=r.locality,
                source=r.source,
                customer_type=r.customer_type,
                budget_min=r.budget_min,
                budget_max=r.budget_max,
                notes=getattr(r, "notes", None),
                target_type=to_type,
                target_employee_id=payload.to_employee_id if to_type == "EMPLOYEE" else None,
                target_cp_id=payload.to_cp_id if to_type == "CP" else None,
                fallback_employee_id=r.fallback_employee_id,
            )
            db.add(cloned)
            await db.flush()
            affected_ids.append(cloned.id)

    db.add(
        AuditLog(
            entity_name="assignment_rules",
            entity_id=str(payload.to_employee_id or payload.to_cp_id),
            action=f"ASSIGNMENT_RULES_{mode}",
            new_state={
                "scope": scope,
                "mode": mode,
                "from_type": from_type,
                "from_id": payload.from_employee_id or payload.from_cp_id,
                "to_type": to_type,
                "to_id": payload.to_employee_id or payload.to_cp_id,
                "count": len(affected_ids),
                "rule_ids": affected_ids,
            },
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else None,
        )
    )
    await db.commit()
    return {
        "status": "success",
        "mode": mode,
        "scope": scope,
        "transferred_count": len(affected_ids),
        "rule_ids": affected_ids,
    }


@router.get("/access", status_code=status.HTTP_200_OK)
async def list_delegated_rule_access(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> List[Dict[str, Any]]:
    """Super Admin only: list employees granted Full or Partial Lead Assign Rule access."""
    if not is_super_admin(actor):
        raise HTTPException(status_code=403, detail="Only Super Admin can view delegated rule access")

    rows = (
        await db.execute(select(AssignmentRuleAccess).order_by(AssignmentRuleAccess.updated_at.desc()))
    ).scalars().all()
    emp_map, _, _ = await _lookup_maps(db)
    return [
        {
            "id": row.id,
            "employee_id": row.employee_id,
            "employee_name": emp_map.get(row.employee_id, row.employee_id),
            "access_level": row.access_level,
            "can_view": row.can_view,
            "can_create_edit": row.can_create_edit,
            "can_transfer": row.can_transfer,
            "can_delete": row.can_delete,
            "allowed_categories": _parse_json_list(row.allowed_categories),
            "allowed_locations": _parse_json_list(row.allowed_locations),
            "granted_by": row.granted_by,
            "granted_by_name": emp_map.get(row.granted_by or "", row.granted_by),
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        }
        for row in rows
    ]


@router.post("/access", status_code=status.HTTP_200_OK)
async def grant_delegated_rule_access(
    payload: RuleAccessGrantRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    """Super Admin only: grant or update Full / Partial Lead Assign Rule access for an employee."""
    if not is_super_admin(actor):
        raise HTTPException(status_code=403, detail="Only Super Admin can grant Lead Assign Rule access")

    emp = (
        await db.execute(
            select(Employee).where(
                Employee.employee_id == payload.employee_id.strip(),
                Employee.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    level = payload.access_level.strip().upper()
    if level not in ("FULL", "PARTIAL"):
        raise HTTPException(status_code=400, detail="access_level must be FULL or PARTIAL")

    is_full = level == "FULL"
    cats_json = (
        None
        if is_full or not payload.allowed_categories
        else json.dumps([c.strip().upper() for c in payload.allowed_categories if c.strip()])
    )
    locs_json = (
        None
        if is_full or not payload.allowed_locations
        else json.dumps([loc.strip() for loc in payload.allowed_locations if loc.strip()])
    )

    row = (
        await db.execute(
            select(AssignmentRuleAccess).where(AssignmentRuleAccess.employee_id == emp.employee_id)
        )
    ).scalar_one_or_none()
    if row:
        row.access_level = level
        row.can_view = True if is_full else bool(payload.can_view)
        row.can_create_edit = True if is_full else bool(payload.can_create_edit)
        row.can_transfer = True if is_full else bool(payload.can_transfer)
        row.can_delete = True if is_full else bool(payload.can_delete)
        row.allowed_categories = cats_json
        row.allowed_locations = locs_json
        row.granted_by = actor.employee_id
    else:
        row = AssignmentRuleAccess(
            employee_id=emp.employee_id,
            access_level=level,
            can_view=True if is_full else bool(payload.can_view),
            can_create_edit=True if is_full else bool(payload.can_create_edit),
            can_transfer=True if is_full else bool(payload.can_transfer),
            can_delete=True if is_full else bool(payload.can_delete),
            allowed_categories=cats_json,
            allowed_locations=locs_json,
            granted_by=actor.employee_id,
        )
        db.add(row)

    db.add(
        AuditLog(
            entity_name="assignment_rule_access",
            entity_id=emp.employee_id,
            action="ASSIGNMENT_RULE_ACCESS_GRANT",
            new_state=payload.model_dump(),
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else None,
        )
    )
    await db.commit()
    await db.refresh(row)
    return {
        "status": "success",
        "employee_id": row.employee_id,
        "employee_name": emp.name,
        "access_level": row.access_level,
    }


@router.post("/access/transfer", status_code=status.HTTP_200_OK)
async def transfer_delegated_rule_access(
    payload: RuleAccessTransferRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    """Super Admin only: transfer Full or Partial Lead Assign Rule admin access from one employee to another."""
    if not is_super_admin(actor):
        raise HTTPException(status_code=403, detail="Only Super Admin can transfer delegated rule access")

    from_id = payload.from_employee_id.strip()
    to_id = payload.to_employee_id.strip()
    mode = payload.mode.strip().upper()
    if mode not in ("MOVE", "COPY"):
        raise HTTPException(status_code=400, detail="mode must be MOVE or COPY")
    if from_id == to_id:
        raise HTTPException(status_code=400, detail="Source and target employee cannot be the same")

    src_row = (
        await db.execute(select(AssignmentRuleAccess).where(AssignmentRuleAccess.employee_id == from_id))
    ).scalar_one_or_none()
    if not src_row:
        raise HTTPException(status_code=404, detail="Source employee has no delegated rule access to transfer")

    to_emp = (
        await db.execute(select(Employee).where(Employee.employee_id == to_id, Employee.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if not to_emp:
        raise HTTPException(status_code=404, detail="Target employee not found")

    next_level = (payload.access_level or src_row.access_level or "PARTIAL").strip().upper()
    if next_level not in ("FULL", "PARTIAL"):
        raise HTTPException(status_code=400, detail="access_level must be FULL or PARTIAL")
    is_full = next_level == "FULL"

    next_cats = (
        None
        if is_full
        else (
            json.dumps([c.strip().upper() for c in payload.allowed_categories if c.strip()])
            if payload.allowed_categories is not None
            else src_row.allowed_categories
        )
    )
    next_locs = (
        None
        if is_full
        else (
            json.dumps([loc.strip() for loc in payload.allowed_locations if loc.strip()])
            if payload.allowed_locations is not None
            else src_row.allowed_locations
        )
    )

    dst_row = (
        await db.execute(select(AssignmentRuleAccess).where(AssignmentRuleAccess.employee_id == to_id))
    ).scalar_one_or_none()
    if dst_row:
        dst_row.access_level = next_level
        dst_row.can_view = True if is_full else (payload.can_view if payload.can_view is not None else src_row.can_view)
        dst_row.can_create_edit = True if is_full else (payload.can_create_edit if payload.can_create_edit is not None else src_row.can_create_edit)
        dst_row.can_transfer = True if is_full else (payload.can_transfer if payload.can_transfer is not None else src_row.can_transfer)
        dst_row.can_delete = True if is_full else (payload.can_delete if payload.can_delete is not None else src_row.can_delete)
        dst_row.allowed_categories = next_cats
        dst_row.allowed_locations = next_locs
        dst_row.granted_by = actor.employee_id
    else:
        dst_row = AssignmentRuleAccess(
            employee_id=to_id,
            access_level=next_level,
            can_view=True if is_full else (payload.can_view if payload.can_view is not None else src_row.can_view),
            can_create_edit=True if is_full else (payload.can_create_edit if payload.can_create_edit is not None else src_row.can_create_edit),
            can_transfer=True if is_full else (payload.can_transfer if payload.can_transfer is not None else src_row.can_transfer),
            can_delete=True if is_full else (payload.can_delete if payload.can_delete is not None else src_row.can_delete),
            allowed_categories=next_cats,
            allowed_locations=next_locs,
            granted_by=actor.employee_id,
        )
        db.add(dst_row)

    if mode == "MOVE":
        await db.delete(src_row)

    db.add(
        AuditLog(
            entity_name="assignment_rule_access",
            entity_id=to_id,
            action=f"ASSIGNMENT_RULE_ACCESS_{mode}",
            new_state={"from_employee_id": from_id, "to_employee_id": to_id, "mode": mode, "access_level": next_level},
            performed_by=actor.employee_id,
            actor_role=actor.role.code if actor.role else None,
        )
    )
    await db.commit()
    return {
        "status": "success",
        "mode": mode,
        "from_employee_id": from_id,
        "to_employee_id": to_id,
        "to_employee_name": to_emp.name,
        "access_level": next_level,
    }


@router.delete("/access/{employee_id}", status_code=status.HTTP_200_OK)
async def revoke_delegated_rule_access(
    employee_id: str,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> Dict[str, Any]:
    if not is_super_admin(actor):
        raise HTTPException(status_code=403, detail="Only Super Admin can revoke Lead Assign Rule access")

    row = (
        await db.execute(select(AssignmentRuleAccess).where(AssignmentRuleAccess.employee_id == employee_id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Delegated access entry not found")
    await db.delete(row)
    await db.commit()
    return {"status": "success", "revoked_employee_id": employee_id}
