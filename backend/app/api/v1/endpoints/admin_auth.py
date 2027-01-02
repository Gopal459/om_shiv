import csv
import io
import logging
import time
from collections import defaultdict
from typing import Dict, Any, List, Optional
from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy import desc, select, func, or_

from app.core.database import get_db
from app.repositories import staff_repo
from app.core.passwords import verify_password
from app.core.security import create_access_token, decode_access_token
from app.services.governance_service import (
    get_super_admin_governance_summary,
    is_admin_actor,
    require_admin_and_log_export,
)

logger = logging.getLogger(__name__)

router = APIRouter()
bearer_scheme = HTTPBearer(auto_error=False)

# In-memory sliding-window login rate limiter: max 5 failed attempts per 5 minutes per (ip, username)
_LOGIN_WINDOW_SECONDS = 300
_LOGIN_MAX_ATTEMPTS = 5
_FAILED_LOGIN_ATTEMPTS: Dict[str, List[float]] = defaultdict(list)


def _login_rate_key(request: Request, username: str) -> str:
    ip = request.client.host if request.client else "unknown"
    return f"{ip}:{(username or '').strip().lower()}"


def _check_login_rate_limit(key: str) -> None:
    now = time.monotonic()
    recent = [ts for ts in _FAILED_LOGIN_ATTEMPTS.get(key, []) if now - ts < _LOGIN_WINDOW_SECONDS]
    _FAILED_LOGIN_ATTEMPTS[key] = recent
    if len(recent) >= _LOGIN_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please wait 5 minutes before trying again.",
        )


def _record_failed_login(key: str) -> None:
    now = time.monotonic()
    recent = [ts for ts in _FAILED_LOGIN_ATTEMPTS.get(key, []) if now - ts < _LOGIN_WINDOW_SECONDS]
    recent.append(now)
    _FAILED_LOGIN_ATTEMPTS[key] = recent


def _clear_failed_login(key: str) -> None:
    _FAILED_LOGIN_ATTEMPTS.pop(key, None)


class AdminLoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=100, description="Username, Email, or Employee ID")
    password: str = Field(..., min_length=1, description="Account password")


class AdminUserDetail(BaseModel):
    id: Optional[int] = None
    employee_id: str
    name: str
    username: Optional[str] = None
    email: Optional[str] = None
    mobile: str
    department: Optional[str] = None
    role: Optional[str] = None
    permissions: Dict[str, Any] = Field(default_factory=dict)


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: AdminUserDetail


async def _merge_delegated_rule_permissions(
    db: AsyncSession, employee_id: str, base_permissions: Dict[str, Any]
) -> Dict[str, Any]:
    """Merge per-employee delegated AssignmentRuleAccess into user permissions for UI navigation."""
    from app.models.leads import AssignmentRuleAccess

    perms = dict(base_permissions or {})
    try:
        row = (
            await db.execute(
                select(AssignmentRuleAccess).where(AssignmentRuleAccess.employee_id == employee_id)
            )
        ).scalar_one_or_none()
        if row:
            is_full = (row.access_level or "").upper() == "FULL"
            granted: list[str] = []
            if is_full or row.can_view:
                granted.append("view")
            if is_full or row.can_create_edit:
                granted.append("create_edit")
            if is_full or row.can_transfer:
                granted.append("transfer")
            if is_full or row.can_delete:
                granted.append("delete")
            if granted:
                existing = list(perms.get("assignment_rules") or [])
                perms["assignment_rules"] = sorted(set(existing + granted))
    except Exception:
        pass
    return perms


@router.post(
    "/admin/login",
    response_model=AdminLoginResponse,
    status_code=status.HTTP_200_OK,
    summary="Admin/Staff Login via Username & Password",
)
async def admin_login(
    payload: AdminLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AdminLoginResponse:
    rate_key = _login_rate_key(request, payload.username)
    _check_login_rate_limit(rate_key)

    # Query Employee by username (case-insensitive), email, or employee_id via Repository
    employee = await staff_repo.get_by_username_or_email(db, payload.username)

    if not employee:
        _record_failed_login(rate_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    if not employee.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact system administrator.",
        )

    if not employee.password_hash or not verify_password(payload.password, employee.password_hash):
        _record_failed_login(rate_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    _clear_failed_login(rate_key)

    role_code = employee.role.code if employee.role else "STAFF"
    permissions = await _merge_delegated_rule_permissions(
        db, employee.employee_id, employee.role.permissions if employee.role else {}
    )
    department_name = employee.department.name if employee.department else None

    # Issue JWT valid for 24 hours
    token = create_access_token(
        data={
            "sub": employee.employee_id,
            "role": role_code,
            "permissions": permissions,
            "department": department_name,
            "tv": getattr(employee, "token_version", 1) or 1,
        },
        expires_delta=timedelta(hours=24),
    )

    return AdminLoginResponse(
        access_token=token,
        token_type="bearer",
        user=AdminUserDetail(
            id=employee.id,
            employee_id=employee.employee_id,
            name=employee.name,
            username=employee.username,
            email=employee.email,
            mobile=employee.mobile,
            department=department_name,
            role=role_code,
            permissions=permissions,
        ),
    )


@router.get(
    "/admin/me",
    response_model=AdminUserDetail,
    status_code=status.HTTP_200_OK,
    summary="Get current authenticated staff profile and latest role permissions",
)
async def get_admin_me(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> AdminUserDetail:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    payload = decode_access_token(credentials.credentials)
    if not payload or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )

    employee = await staff_repo.get_by_username_or_email(db, str(payload["sub"]))
    if not employee or not employee.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Staff account not found or inactive",
        )
    token_tv = payload.get("tv")
    emp_tv = getattr(employee, "token_version", 1) or 1
    if token_tv is not None and int(token_tv) != int(emp_tv):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session invalidated. Please log in again.",
        )

    role_code = employee.role.code if employee.role else "STAFF"
    permissions = await _merge_delegated_rule_permissions(
        db, employee.employee_id, employee.role.permissions if employee.role else {}
    )
    department_name = employee.department.name if employee.department else None

    return AdminUserDetail(
        id=employee.id,
        employee_id=employee.employee_id,
        name=employee.name,
        username=employee.username,
        email=employee.email,
        mobile=employee.mobile,
        department=department_name,
        role=role_code,
        permissions=permissions,
    )


@router.post(
    "/admin/logout-all",
    status_code=status.HTTP_200_OK,
    summary="Revoke all active sessions for the current staff member",
)
async def logout_all_sessions(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    from app.core.rbac import _resolve_employee_from_token

    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    emp = await _resolve_employee_from_token(credentials.credentials, db)
    if not emp:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    emp.token_version = (getattr(emp, "token_version", 1) or 1) + 1
    await db.commit()
    return {"status": "success", "message": "All sessions revoked."}


@router.get(
    "/admin/governance-tracking",
    status_code=status.HTTP_200_OK,
    summary="Super Admin Governance & Compliance Tracking Summary",
)
async def get_governance_tracking(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    payload = decode_access_token(credentials.credentials)
    if not payload or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    employee = await staff_repo.get_by_username_or_email(db, str(payload["sub"]))
    if not employee or not employee.is_active or not is_admin_actor(employee):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Governance tracking dashboard is restricted to Super Admin only.",
        )
    return await get_super_admin_governance_summary(db)


@router.get(
    "/admin/export/{module}",
    status_code=status.HTTP_200_OK,
    summary="Unified Admin-only CSV export for leads, payouts, audit_log, exports",
)
async def unified_admin_export(
    module: str,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Response:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing authentication token")
    payload = decode_access_token(credentials.credentials)
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    employee = await staff_repo.get_by_username_or_email(db, str(payload["sub"]))
    if not employee or not employee.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Staff account not found or inactive")

    mod = module.strip().lower()
    buf = io.StringIO()
    writer = csv.writer(buf)
    row_count = 0

    if mod == "leads":
        from app.models.leads import Lead

        rows = (await db.execute(select(Lead).order_by(desc(Lead.id)).limit(5000))).scalars().all()
        writer.writerow(["lead_id", "full_name", "mobile", "function", "source_channel", "source_owner_type", "source_owner_id", "stage", "attributed_at", "locked"])
        for r in rows:
            writer.writerow([r.lead_id, r.full_name, r.mobile, r.function, r.source_channel, r.source_owner_type, r.source_owner_id or "", r.stage, r.attributed_at.isoformat() if r.attributed_at else "", r.locked])
        row_count = len(rows)
    elif mod == "payouts":
        from app.models.franchise import PartnerPayout

        rows = (await db.execute(select(PartnerPayout).order_by(desc(PartnerPayout.id)).limit(5000))).scalars().all()
        writer.writerow(["payout_code", "partner_id", "payout_type", "lead_id", "deal_amount", "commission_amount", "status"])
        for r in rows:
            writer.writerow([r.payout_code, r.partner_id, r.payout_type, r.lead_id or "", float(r.deal_amount or 0), float(r.commission_amount or 0), r.status])
        row_count = len(rows)
    elif mod == "audit_log":
        from app.models.settings import AuditLog

        rows = (await db.execute(select(AuditLog).order_by(desc(AuditLog.timestamp)).limit(5000))).scalars().all()
        writer.writerow(["id", "entity_name", "entity_id", "action", "performed_by", "actor_role", "timestamp"])
        for r in rows:
            writer.writerow([r.id, r.entity_name, r.entity_id, r.action, r.performed_by, r.actor_role or "", r.timestamp.isoformat() if r.timestamp else ""])
        row_count = len(rows)
    else:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Unsupported export module '{module}'")

    await require_admin_and_log_export(db, employee, module=mod, filter_summary="unified_csv", row_count=row_count)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{mod}_export.csv"'},
    )
