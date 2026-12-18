"""Tests for Sales Manager & Sales property permissions (add/verify/live) and assigned owner phone visibility."""
from __future__ import annotations

import importlib
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.identity import Department, Employee, Role
from app.models.properties import TblProperty
from app.services.identity_seed import seed_departments_and_roles

mig_0043 = importlib.import_module("app.db.migrations.0043_sync_sales_property_permissions")


async def _make_employee(
    db: AsyncSession,
    *,
    emp_code: str,
    role_code: str,
    mobile: str,
    dept_id: int,
    custom_role_perms: dict | None = None,
) -> tuple[Employee, dict[str, str]]:
    role = (await db.execute(select(Role).where(Role.code == role_code))).scalar_one_or_none()
    if not role:
        role = Role(
            department_id=dept_id,
            name=role_code.title(),
            code=role_code,
            permissions=custom_role_perms or {"properties": ["view_all"]},
            is_active=True,
        )
        db.add(role)
        await db.flush()
    emp = Employee(
        employee_id=emp_code,
        name=f"Test {role_code}",
        email=f"{emp_code.lower()}@propira.test",
        mobile=mobile,
        department_id=dept_id,
        role_id=role.id,
        is_active=True,
    )
    db.add(emp)
    await db.commit()
    await db.refresh(emp)
    token = create_access_token({"sub": emp.employee_id, "role": role.code})
    return emp, {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_sales_manager_and_sales_add_verify_live_and_owner_phone_scope(
    test_client: AsyncClient, db_session: AsyncSession
):
    await seed_departments_and_roles(db_session)
    await db_session.commit()

    sales_dept = (
        await db_session.execute(select(Department).where(Department.code == "SALES"))
    ).scalar_one()

    mgr_emp, mgr_headers = await _make_employee(
        db_session,
        emp_code="EMP-SM-01",
        role_code="SALES_MANAGER",
        mobile="9829100001",
        dept_id=sales_dept.id,
    )
    sales_emp, sales_headers = await _make_employee(
        db_session,
        emp_code="EMP-FE-01",
        role_code="FIELD_EXECUTIVE",
        mobile="9829100002",
        dept_id=sales_dept.id,
    )
    # Also simulate legacy SALE role upgraded by migration 0043
    legacy_sale_emp, legacy_sale_headers = await _make_employee(
        db_session,
        emp_code="EMP-SL-01",
        role_code="SALE",
        mobile="9829100003",
        dept_id=sales_dept.id,
        custom_role_perms={"leads": ["view_assigned", "edit_stage"], "properties": ["view_all"]},
    )
    await mig_0043.upgrade(db_session)

    # 1. Sales Manager can add, verify, and make live
    sm_create = await test_client.post(
        "/v1/properties/create",
        headers=mgr_headers,
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 1,
            "source_owner_name": "Owner One",
            "source_owner_mobile": "9829777111",
            "expected_price": 5500000,
            "sublocality_address": "Scheme 2, Alwar",
            "area": "1200",
        },
    )
    assert sm_create.status_code == 201, sm_create.text
    sm_prop_id = sm_create.json()["property_id"]
    assert sm_create.json()["source_owner_mobile"] == "9829777111"

    sm_verify = await test_client.patch(
        f"/v1/properties/tbl/{sm_prop_id}/status",
        headers=mgr_headers,
        json={"verified_status": 1, "verification_description": "Verified by SM"},
    )
    assert sm_verify.status_code == 200, sm_verify.text
    sm_live = await test_client.patch(
        f"/v1/properties/tbl/{sm_prop_id}/status",
        headers=mgr_headers,
        json={"is_active": 1},
    )
    assert sm_live.status_code == 200, sm_live.text
    assert sm_live.json()["verified_status"] == 1
    assert sm_live.json()["is_active"] == 1

    # 2. Sales (FIELD_EXECUTIVE) can add, verify, and make live; auto-assigned when assigned_user_id=0
    fe_create = await test_client.post(
        "/v1/properties/create",
        headers=sales_headers,
        json={
            "property_type": 1,
            "rentalallow_forid": "1",
            "looking_type": 1,
            "looking_subcat_type": 1,
            "source_owner_name": "Owner Assigned To FE",
            "source_owner_mobile": "9829888222",
            "expected_price": 18000,
            "sublocality_address": "MIA, Alwar",
            "area": "950",
        },
    )
    assert fe_create.status_code == 201, fe_create.text
    fe_prop_id = fe_create.json()["property_id"]
    # Assigned to sales_emp -> unmasked phone visible to sales_emp
    assert fe_create.json()["source_owner_mobile"] == "9829888222"

    fe_verify = await test_client.patch(
        f"/v1/properties/tbl/{fe_prop_id}/status",
        headers=sales_headers,
        json={"verified_status": 1, "verification_description": "Verified by FE"},
    )
    assert fe_verify.status_code == 200, fe_verify.text
    fe_live = await test_client.patch(
        f"/v1/properties/tbl/{fe_prop_id}/status",
        headers=sales_headers,
        json={"is_active": 1},
    )
    assert fe_live.status_code == 200, fe_live.text

    # 3. Legacy SALE role (after migration 0043) can also add, verify, and make live
    sl_create = await test_client.post(
        "/v1/properties/create",
        headers=legacy_sale_headers,
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 3,
            "source_owner_name": "Owner Assigned To Legacy Sale",
            "source_owner_mobile": "9829999333",
            "expected_price": 3200000,
            "sublocality_address": "Tijara Road, Alwar",
            "area": "1500",
        },
    )
    assert sl_create.status_code == 201, sl_create.text
    sl_prop_id = sl_create.json()["property_id"]
    sl_verify = await test_client.patch(
        f"/v1/properties/tbl/{sl_prop_id}/status",
        headers=legacy_sale_headers,
        json={"verified_status": 1, "verification_description": "Verified by Sale"},
    )
    assert sl_verify.status_code == 200, sl_verify.text
    sl_live = await test_client.patch(
        f"/v1/properties/tbl/{sl_prop_id}/status",
        headers=legacy_sale_headers,
        json={"is_active": 1},
    )
    assert sl_live.status_code == 200, sl_live.text

    # 4. Owner phone visibility check in Hub & Detail:
    # - Sales (sales_emp) sees unmasked phone ONLY for fe_prop_id (assigned to sales_emp)
    # - Sales (sales_emp) sees MASKED phone for sm_prop_id (unassigned) and sl_prop_id (assigned to someone else)
    fe_hub = await test_client.get(
        "/v1/properties/hub?tab=verify_live", headers=sales_headers
    )
    assert fe_hub.status_code == 200, fe_hub.text
    by_id = {it["property_id"]: it for it in fe_hub.json()["items"]}
    assert by_id[fe_prop_id]["source_owner_mobile"] == "9829888222"
    assert by_id[fe_prop_id]["owner_mobile_masked"] is False
    assert by_id[sm_prop_id]["source_owner_mobile"] != "9829777111"
    assert by_id[sm_prop_id]["owner_mobile_masked"] is True
    assert by_id[sl_prop_id]["source_owner_mobile"] != "9829999333"
    assert by_id[sl_prop_id]["owner_mobile_masked"] is True

    # Detail endpoint matches the same rule
    fe_detail_assigned = await test_client.get(
        f"/v1/properties/tbl/{fe_prop_id}", headers=sales_headers
    )
    assert fe_detail_assigned.status_code == 200
    assert fe_detail_assigned.json()["source_owner_mobile"] == "9829888222"
    assert fe_detail_assigned.json()["owner_mobile_masked"] is False

    fe_detail_other = await test_client.get(
        f"/v1/properties/tbl/{sm_prop_id}", headers=sales_headers
    )
    assert fe_detail_other.status_code == 200
    assert fe_detail_other.json()["source_owner_mobile"] != "9829777111"
    assert fe_detail_other.json()["owner_mobile_masked"] is True

    # Sales Manager sees unmasked phone on ALL properties
    mgr_hub = await test_client.get(
        "/v1/properties/hub?tab=verify_live", headers=mgr_headers
    )
    assert mgr_hub.status_code == 200
    mgr_by_id = {it["property_id"]: it for it in mgr_hub.json()["items"]}
    assert mgr_by_id[sm_prop_id]["source_owner_mobile"] == "9829777111"
    assert mgr_by_id[fe_prop_id]["source_owner_mobile"] == "9829888222"
    assert mgr_by_id[sl_prop_id]["source_owner_mobile"] == "9829999333"
