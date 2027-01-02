from __future__ import annotations

from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.identity import Employee

security = HTTPBearer(auto_error=False)


async def _resolve_employee_from_token(
    token: str,
    db: AsyncSession,
) -> Optional[Employee]:
    try:
        payload = decode_access_token(token)
    except Exception:
        return None

    sub = payload.get("sub")
    emp_claim = payload.get("employee_id")

    stmt = (
        select(Employee)
        .options(selectinload(Employee.role), selectinload(Employee.department))
        .where(
            Employee.is_active.is_(True),
            Employee.deleted_at.is_(None),
        )
    )
    if sub:
        stmt = stmt.where(Employee.employee_id == str(sub))
    elif emp_claim is not None:
        if isinstance(emp_claim, int) or (isinstance(emp_claim, str) and emp_claim.isdigit()):
            stmt = stmt.where(Employee.id == int(emp_claim))
        else:
            stmt = stmt.where(Employee.employee_id == str(emp_claim))
    else:
        return None

    employee = (await db.execute(stmt)).scalar_one_or_none()
    if not employee:
        return None
    token_tv = payload.get("tv")
    if token_tv is not None and int(token_tv) != int(getattr(employee, "token_version", 1) or 1):
        return None
    return employee


async def get_current_employee(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> Employee:
    """Resolve authenticated, active, non-deleted Employee + Role from Bearer JWT."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    employee = await _resolve_employee_from_token(credentials.credentials, db)
    if not employee:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    return employee


async def get_optional_employee(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> Optional[Employee]:
    """Resolve authenticated Employee if Bearer token is present and valid, else None."""
    if not credentials or not credentials.credentials:
        return None
    return await _resolve_employee_from_token(credentials.credentials, db)


def is_super_admin(employee: Optional[Employee]) -> bool:
    if not employee or not employee.role:
        return False
    code = (employee.role.code or "").strip().upper()
    if code in ("SUPER_ADMIN", "MD"):
        return True
    perms = employee.role.permissions or {}
    all_perms = perms.get("all")
    if isinstance(all_perms, list) and "*" in all_perms:
        return True
    return False


def has_permission(
    employee: Optional[Employee],
    module: str,
    perm: Optional[str] = None,
) -> bool:
    if not employee or not employee.role:
        return False
    if is_super_admin(employee):
        return True
    perms = employee.role.permissions or {}
    mod_perms = perms.get(module)
    if not isinstance(mod_perms, list) or len(mod_perms) == 0:
        return False
    if perm is None:
        return True
    return perm in mod_perms


def require_permission(module: str, perm: Optional[str] = None):
    """FastAPI dependency enforcing module (and optional action) permission."""
    async def _checker(actor: Employee = Depends(get_current_employee)) -> Employee:
        if not has_permission(actor, module, perm):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: requires {module}.{perm or '*'}",
            )
        return actor

    return _checker


def mask_phone(mobile: Optional[str]) -> Optional[str]:
    """Mask a phone number keeping first 2 and last 2 digits visible."""
    if not mobile:
        return mobile
    raw = str(mobile).strip()
    digits = "".join(c for c in raw if c.isdigit())
    if len(digits) <= 4:
        return "******"
    # Strip leading 91 if 12 digits for consistent 10-digit mask or keep 12-digit mask
    if len(digits) == 12 and digits.startswith("91"):
        local = digits[2:]
        return f"91{local[:2]}XXXXXX{local[-2:]}"
    return f"{digits[:2]}{'X' * max(4, len(digits) - 4)}{digits[-2:]}"


SALES_ASSIGNED_PHONE_ROLES = {
    "SALE",
    "SALES",
    "SALES_EXECUTIVE",
    "SALES_AGENT",
    "FIELD_EXECUTIVE",
}

PROPERTY_ADMIN_OVERRIDE_ROLES = {"SUPER_ADMIN", "ADMIN", "MD"}
PROPERTY_UNASSIGNED_VERIFIER_ROLES = {
    "SUPER_ADMIN",
    "ADMIN",
    "MD",
    "SALES_MANAGER",
    "VERIFICATION_OFFICER",
}


def is_sales_assigned_phone_role(employee: Optional[Employee]) -> bool:
    """True for Sales roles that see unmasked owner phones only on properties assigned to them."""
    if not employee or not employee.role or is_super_admin(employee):
        return False
    role_code = (employee.role.code or "").strip().upper()
    return role_code in SALES_ASSIGNED_PHONE_ROLES


def can_unmask_assigned_owner_phone(employee: Optional[Employee]) -> bool:
    """
    Any authenticated internal staff member (excluding external CP/Franchisee roles)
    can view the unmasked seller phone on properties explicitly assigned to them
    (`assigned_user_id == employee.id`) so they can call the seller.
    """
    if not employee or not employee.role:
        return False
    if is_super_admin(employee):
        return True
    role_code = (employee.role.code or "").strip().upper()
    if role_code in ("FRANCHISEE_AGENT", "CHANNEL_PARTNER", "CP"):
        return False
    return True


def can_assign_property(employee: Optional[Employee]) -> bool:
    """
    Only Super Admin / Admin / MD / Sales Manager / Verification Officer (or roles
    with `leads.reassign`) who hold `properties.verify` or `properties.approve_reject`
    can assign or reassign a property to staff. Prevents salespersons from reassigning
    another salesperson's property to themselves.
    """
    if not employee:
        return False
    if is_super_admin(employee):
        return True
    if not (
        has_permission(employee, "properties", "verify")
        or has_permission(employee, "properties", "approve_reject")
    ):
        return False
    role_code = (employee.role.code if employee.role else "").strip().upper()
    if role_code in PROPERTY_UNASSIGNED_VERIFIER_ROLES:
        return True
    return has_permission(employee, "leads", "reassign")


def can_verify_property(
    employee: Optional[Employee],
    assigned_user_id: Optional[int],
) -> bool:
    """
    Strict property verification ownership:
    - Super Admin / Admin / MD can verify any property.
    - Otherwise requires `properties.verify` permission.
    - If property is assigned (`assigned_user_id > 0`): ONLY the assigned employee
      (`employee.id == assigned_user_id`) or Super Admin / Admin / MD can verify it.
    - If property is unassigned (`assigned_user_id == 0` / None): ONLY Super Admin,
      Admin, MD, Sales Manager, or Verification Officer can verify it.
    """
    if not employee:
        return False
    if is_super_admin(employee):
        return True
    role_code = (employee.role.code if employee.role else "").strip().upper()
    if role_code in PROPERTY_ADMIN_OVERRIDE_ROLES:
        return True
    if not has_permission(employee, "properties", "verify"):
        return False
    assigned_id = int(assigned_user_id or 0)
    if assigned_id > 0:
        return employee.id == assigned_id
    return role_code in PROPERTY_UNASSIGNED_VERIFIER_ROLES


def can_manage_property_lifecycle(
    employee: Optional[Employee],
    assigned_user_id: Optional[int],
) -> bool:
    """
    Controls making a property Live (`is_active=1`) or marking Sold (`sold_status=1`):
    - Super Admin / Admin / MD / Sales Manager / Verification Officer can act on any property.
    - Other roles (Salespersons) can act ONLY on properties assigned to them.
    """
    if not employee:
        return False
    if is_super_admin(employee):
        return True
    role_code = (employee.role.code if employee.role else "").strip().upper()
    if role_code in PROPERTY_UNASSIGNED_VERIFIER_ROLES:
        return True
    assigned_id = int(assigned_user_id or 0)
    return assigned_id > 0 and employee.id == assigned_id


def can_view_unmasked_owner_phone(
    employee: Optional[Employee],
    *,
    assigned_user_id: Optional[int] = None,
) -> bool:
    """
    SuperAdmin, Sales Manager, and Verifier roles see unmasked owner phones on all properties.
    Sales roles (SALE/SALES/SALES_EXECUTIVE/SALES_AGENT/FIELD_EXECUTIVE) see unmasked owner
    phones only for properties assigned to them (`assigned_user_id == employee.id`).
    """
    if not employee:
        return False
    if is_super_admin(employee):
        return True
    role_code = (employee.role.code if employee.role else "").strip().upper()
    if role_code == "SALES_MANAGER":
        return True
    if role_code in SALES_ASSIGNED_PHONE_ROLES:
        return bool(
            assigned_user_id is not None
            and assigned_user_id > 0
            and employee.id == assigned_user_id
        )
    if (
        assigned_user_id is not None
        and assigned_user_id > 0
        and employee.id == assigned_user_id
        and can_unmask_assigned_owner_phone(employee)
    ):
        return True
    return has_permission(employee, "properties", "verify") or has_permission(
        employee, "properties", "approve_reject"
    )


def can_view_all_leads(employee: Optional[Employee]) -> bool:
    """True if employee has organization-wide lead visibility."""
    if not employee:
        return False
    return is_super_admin(employee) or has_permission(employee, "leads", "view_all")


def is_restricted_lead_viewer(employee: Optional[Employee]) -> bool:
    """
    True for Channel Partners / external agents or read-only lead viewers who must NOT see
    raw buyer phones or internal staff notes.
    """
    if not employee or not employee.role:
        return True
    if is_super_admin(employee):
        return False
    code = (employee.role.code or "").strip().upper()
    if code in ("FRANCHISEE_AGENT", "CHANNEL_PARTNER", "CP"):
        return True
    # Staff who can work leads (view_all, edit_stage, or call_log) can see assigned buyer phones
    if (
        has_permission(employee, "leads", "view_all")
        or has_permission(employee, "leads", "edit_stage")
        or has_permission(employee, "leads", "call_log")
    ):
        return False
    return True
