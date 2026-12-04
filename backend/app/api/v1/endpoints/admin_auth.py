import logging
from typing import Dict, Any, Optional
from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy import select, func, or_

from app.core.database import get_db
from app.repositories import staff_repo
from app.core.passwords import verify_password
from app.core.security import create_access_token, decode_access_token

logger = logging.getLogger(__name__)

router = APIRouter()
bearer_scheme = HTTPBearer(auto_error=False)


class AdminLoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=100, description="Username, Email, or Employee ID")
    password: str = Field(..., min_length=1, description="Account password")


class AdminUserDetail(BaseModel):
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


@router.post(
    "/admin/login",
    response_model=AdminLoginResponse,
    status_code=status.HTTP_200_OK,
    summary="Admin/Staff Login via Username & Password",
)
async def admin_login(
    payload: AdminLoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AdminLoginResponse:
    # Query Employee by username (case-insensitive), email, or employee_id via Repository
    employee = await staff_repo.get_by_username_or_email(db, payload.username)

    if not employee:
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
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    role_code = employee.role.code if employee.role else "STAFF"
    permissions = employee.role.permissions if employee.role else {}
    department_name = employee.department.name if employee.department else None

    # Issue JWT valid for 24 hours
    token = create_access_token(
        data={
            "sub": employee.employee_id,
            "role": role_code,
            "permissions": permissions,
            "department": department_name,
        },
        expires_delta=timedelta(hours=24),
    )

    return AdminLoginResponse(
        access_token=token,
        token_type="bearer",
        user=AdminUserDetail(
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

    role_code = employee.role.code if employee.role else "STAFF"
    permissions = employee.role.permissions if employee.role else {}
    department_name = employee.department.name if employee.department else None

    return AdminUserDetail(
        employee_id=employee.employee_id,
        name=employee.name,
        username=employee.username,
        email=employee.email,
        mobile=employee.mobile,
        department=department_name,
        role=role_code,
        permissions=permissions,
    )
