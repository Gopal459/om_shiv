from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.rbac import get_current_employee, has_permission, require_permission
from app.models.identity import Employee, Team

router = APIRouter(prefix="/v1/admin/teams", tags=["admin-teams"])


class TeamCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    code: Optional[str] = Field(None, max_length=50)
    department_id: Optional[int] = None
    leader_employee_id: Optional[str] = None
    city: Optional[str] = None
    member_employee_ids: List[str] = Field(default_factory=list)


class TeamUpdateRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    department_id: Optional[int] = None
    leader_employee_id: Optional[str] = None
    city: Optional[str] = None
    is_active: Optional[bool] = None
    member_employee_ids: Optional[List[str]] = None


def _serialize_team(team: Team, members: List[Employee]) -> Dict[str, Any]:
    return {
        "id": team.id,
        "name": team.name,
        "code": team.code,
        "department_id": team.department_id,
        "leader_employee_id": team.leader_employee_id,
        "city": team.city,
        "is_active": team.is_active,
        "member_count": len(members),
        "members": [
            {
                "employee_id": m.employee_id,
                "name": m.name,
                "role_code": m.role.code if m.role else None,
            }
            for m in members
        ],
        "created_at": team.created_at.isoformat() if team.created_at else None,
    }


@router.get("", status_code=status.HTTP_200_OK)
async def list_teams(
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(get_current_employee),
) -> List[Dict[str, Any]]:
    if not (
        has_permission(actor, "staff")
        or has_permission(actor, "leads")
        or has_permission(actor, "settings")
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Permission denied")

    teams = (
        await db.execute(
            select(Team).where(Team.deleted_at.is_(None)).order_by(Team.name.asc())
        )
    ).scalars().all()
    emps = (
        await db.execute(
            select(Employee).where(Employee.deleted_at.is_(None), Employee.team_id.is_not(None))
        )
    ).scalars().all()
    by_team: Dict[int, List[Employee]] = {}
    for e in emps:
        if e.team_id:
            by_team.setdefault(e.team_id, []).append(e)

    return [_serialize_team(t, by_team.get(t.id, [])) for t in teams]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_team(
    payload: TeamCreateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("staff", "create_staff")),
) -> Dict[str, Any]:
    raw_code = (payload.code or payload.name).strip().upper().replace(" ", "_")
    code = "".join(c for c in raw_code if c.isalnum() or c == "_")[:50] or "TEAM"

    existing = (
        await db.execute(select(Team).where(Team.code == code, Team.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Team code '{code}' already exists")

    team = Team(
        name=payload.name.strip(),
        code=code,
        department_id=payload.department_id,
        leader_employee_id=payload.leader_employee_id,
        city=payload.city,
        is_active=True,
    )
    db.add(team)
    await db.flush()

    assigned_members: List[Employee] = []
    if payload.member_employee_ids:
        emps = (
            await db.execute(
                select(Employee).where(
                    Employee.employee_id.in_(payload.member_employee_ids),
                    Employee.deleted_at.is_(None),
                )
            )
        ).scalars().all()
        for e in emps:
            e.team_id = team.id
            assigned_members.append(e)

    await db.commit()
    await db.refresh(team)
    return _serialize_team(team, assigned_members)


@router.put("/{team_id}", status_code=status.HTTP_200_OK)
async def update_team(
    team_id: int,
    payload: TeamUpdateRequest,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("staff", "create_staff")),
) -> Dict[str, Any]:
    team = (
        await db.execute(select(Team).where(Team.id == team_id, Team.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")

    if payload.name is not None:
        team.name = payload.name.strip()
    if payload.department_id is not None:
        team.department_id = payload.department_id
    if payload.leader_employee_id is not None:
        team.leader_employee_id = payload.leader_employee_id or None
    if payload.city is not None:
        team.city = payload.city
    if payload.is_active is not None:
        team.is_active = payload.is_active

    if payload.member_employee_ids is not None:
        current_members = (
            await db.execute(select(Employee).where(Employee.team_id == team.id))
        ).scalars().all()
        target_set = set(payload.member_employee_ids)
        for m in current_members:
            if m.employee_id not in target_set:
                m.team_id = None
        if target_set:
            new_members = (
                await db.execute(
                    select(Employee).where(
                        Employee.employee_id.in_(target_set),
                        Employee.deleted_at.is_(None),
                    )
                )
            ).scalars().all()
            for m in new_members:
                m.team_id = team.id

    await db.commit()
    members = (
        await db.execute(
            select(Employee).where(Employee.team_id == team.id, Employee.deleted_at.is_(None))
        )
    ).scalars().all()
    return _serialize_team(team, list(members))


@router.delete("/{team_id}", status_code=status.HTTP_200_OK)
async def delete_team(
    team_id: int,
    db: AsyncSession = Depends(get_db),
    actor: Employee = Depends(require_permission("staff", "create_staff")),
) -> Dict[str, Any]:
    team = (
        await db.execute(select(Team).where(Team.id == team_id, Team.deleted_at.is_(None)))
    ).scalar_one_or_none()
    if not team:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")

    members = (await db.execute(select(Employee).where(Employee.team_id == team.id))).scalars().all()
    for m in members:
        m.team_id = None
    team.deleted_at = datetime.now(timezone.utc)
    team.is_active = False
    await db.commit()
    return {"status": "success", "deleted_team_id": team_id}
