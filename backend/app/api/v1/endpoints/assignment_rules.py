from __future__ import annotations

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import require_permission
from app.models.identity import Employee
from app.models.leads import AssignmentRule

router = APIRouter(prefix="/v1/admin/assignment-rules", tags=["admin-assignment-rules"])


class AssignmentRuleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    priority: int = Field(default=100, ge=1, le=9999)
    is_active: bool = True
    lead_type: Optional[str] = None
    city: Optional[str] = None
    locality: Optional[str] = None
    source: Optional[str] = None
    customer_type: Optional[str] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    target_type: str = Field(default="ROLE_ROUND_ROBIN")  # EMPLOYEE | TEAM | ROLE_ROUND_ROBIN | CP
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
    city: Optional[str] = None
    locality: Optional[str] = None
    source: Optional[str] = None
    customer_type: Optional[str] = None
    budget_min: Optional[float] = None
    budget_max: Optional[float] = None
    target_type: Optional[str] = None
    target_employee_id: Optional[str] = None
    target_team_id: Optional[int] = None
    target_role_code: Optional[str] = None
    target_cp_id: Optional[int] = None
    fallback_employee_id: Optional[str] = None


def _serialize_rule(r: AssignmentRule) -> Dict[str, Any]:
    return {
        "id": r.id,
        "name": r.name,
        "priority": r.priority,
        "is_active": r.is_active,
        "lead_type": r.lead_type,
        "city": r.city,
        "locality": r.locality,
        "source": r.source,
        "customer_type": r.customer_type,
        "budget_min": float(r.budget_min) if r.budget_min is not None else None,
        "budget_max": float(r.budget_max) if r.budget_max is not None else None,
        "target_type": r.target_type,
        "target_employee_id": r.target_employee_id,
        "target_team_id": r.target_team_id,
        "target_role_code": r.target_role_code,
        "target_cp_id": r.target_cp_id,
        "fallback_employee_id": r.fallback_employee_id,
        "round_robin_index": r.round_robin_index,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


@router.get("", status_code=status.HTTP_200_OK)
async def list_assignment_rules(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("settings", "view_settings")),
) -> List[Dict[str, Any]]:
    rules = (
        await db.execute(
            select(AssignmentRule).order_by(AssignmentRule.priority.asc(), AssignmentRule.id.asc())
        )
    ).scalars().all()
    return [_serialize_rule(r) for r in rules]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_assignment_rule(
    payload: AssignmentRuleCreate,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("settings", "edit_settings")),
) -> Dict[str, Any]:
    ttype = payload.target_type.strip().upper()
    if ttype not in ("EMPLOYEE", "TEAM", "ROLE_ROUND_ROBIN", "CP"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid target_type")

    rule = AssignmentRule(
        name=payload.name.strip(),
        priority=payload.priority,
        is_active=payload.is_active,
        lead_type=payload.lead_type.strip().upper() if payload.lead_type else None,
        city=payload.city.strip() if payload.city else None,
        locality=payload.locality.strip() if payload.locality else None,
        source=payload.source.strip().upper() if payload.source else None,
        customer_type=payload.customer_type.strip().upper() if payload.customer_type else None,
        budget_min=payload.budget_min,
        budget_max=payload.budget_max,
        target_type=ttype,
        target_employee_id=payload.target_employee_id or None,
        target_team_id=payload.target_team_id,
        target_role_code=payload.target_role_code.strip().upper() if payload.target_role_code else None,
        target_cp_id=payload.target_cp_id,
        fallback_employee_id=payload.fallback_employee_id or None,
    )
    db.add(rule)
    await db.commit()
    await db.refresh(rule)
    return _serialize_rule(rule)


@router.put("/{rule_id}", status_code=status.HTTP_200_OK)
async def update_assignment_rule(
    rule_id: int,
    payload: AssignmentRuleUpdate,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("settings", "edit_settings")),
) -> Dict[str, Any]:
    rule = (
        await db.execute(select(AssignmentRule).where(AssignmentRule.id == rule_id))
    ).scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment rule not found")

    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        if k in ("lead_type", "source", "customer_type", "target_type", "target_role_code") and isinstance(v, str):
            v = v.strip().upper() or None
        setattr(rule, k, v)

    await db.commit()
    await db.refresh(rule)
    return _serialize_rule(rule)


@router.delete("/{rule_id}", status_code=status.HTTP_200_OK)
async def delete_assignment_rule(
    rule_id: int,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("settings", "edit_settings")),
) -> Dict[str, Any]:
    rule = (
        await db.execute(select(AssignmentRule).where(AssignmentRule.id == rule_id))
    ).scalar_one_or_none()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment rule not found")
    await db.delete(rule)
    await db.commit()
    return {"status": "success", "deleted_rule_id": rule_id}
