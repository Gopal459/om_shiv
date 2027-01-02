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


@pytest.mark.asyncio
async def test_only_assigned_salesperson_or_super_admin_can_verify_property(
    test_client: AsyncClient, db_session: AsyncSession
):
    await seed_departments_and_roles(db_session)
    await db_session.commit()

    mgmt_dept = (
        await db_session.execute(select(Department).where(Department.code == "MANAGEMENT"))
    ).scalar_one()
    sales_dept = (
        await db_session.execute(select(Department).where(Department.code == "SALES"))
    ).scalar_one()

    _, sa_headers = await _make_employee(
        db_session, emp_code="EMP-SA-V1", role_code="SUPER_ADMIN", mobile="9829200001", dept_id=mgmt_dept.id
    )
    _, mgr_headers = await _make_employee(
        db_session, emp_code="EMP-SM-V1", role_code="SALES_MANAGER", mobile="9829200002", dept_id=sales_dept.id
    )
    sales_a, sales_a_headers = await _make_employee(
        db_session, emp_code="EMP-FE-VA", role_code="FIELD_EXECUTIVE", mobile="9829200003", dept_id=sales_dept.id
    )
    sales_b, sales_b_headers = await _make_employee(
        db_session, emp_code="EMP-FE-VB", role_code="FIELD_EXECUTIVE", mobile="9829200004", dept_id=sales_dept.id
    )

    # Admin creates an unassigned property
    c_res = await test_client.post(
        "/v1/properties/create",
        headers=sa_headers,
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 1,
            "source_owner_name": "Assign Guard Owner",
            "source_owner_mobile": "9829300111",
            "expected_price": 4500000,
            "sublocality_address": "Scheme 10, Alwar",
            "area": "1100",
        },
    )
    assert c_res.status_code == 201, c_res.text
    prop_id = c_res.json()["property_id"]

    # 1. Unassigned property: Salesperson A CANNOT verify it yet (403) and CANNOT self-assign it (403)
    unassigned_verify = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=sales_a_headers,
        json={"verified_status": 1, "verification_description": "Trying unassigned verify"},
    )
    assert unassigned_verify.status_code == 403

    self_assign = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=sales_a_headers,
        json={"assigned_user_id": sales_a.id},
    )
    assert self_assign.status_code == 403

    # 2. Sales Manager assigns property to Salesperson A
    assign_res = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=mgr_headers,
        json={"assigned_user_id": sales_a.id},
    )
    assert assign_res.status_code == 200, assign_res.text
    assert assign_res.json()["assigned_user_id"] == sales_a.id

    # 3. Hub reflects can_verify=True for Salesperson A, can_verify=False for Salesperson B
    hub_a = await test_client.get("/v1/properties/hub?tab=new_assign", headers=sales_a_headers)
    hub_b = await test_client.get("/v1/properties/hub?tab=new_assign", headers=sales_b_headers)
    item_a = next(i for i in hub_a.json()["items"] if i["property_id"] == prop_id)
    item_b = next(i for i in hub_b.json()["items"] if i["property_id"] == prop_id)
    assert item_a["can_verify"] is True
    assert item_a["can_assign"] is False
    assert item_b["can_verify"] is False
    assert item_b["can_assign"] is False

    # 4. Salesperson B CANNOT verify Salesperson A's property (403) and CANNOT steal/reassign it (403)
    b_verify = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=sales_b_headers,
        json={"verified_status": 1, "verification_description": "Unauthorized verify by B"},
    )
    assert b_verify.status_code == 403

    b_steal = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=sales_b_headers,
        json={"assigned_user_id": sales_b.id, "verified_status": 1},
    )
    assert b_steal.status_code == 403

    # 5. Salesperson A (the assigned salesperson) CAN verify it (200)
    a_verify = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=sales_a_headers,
        json={"verified_status": 1, "document_submit": 1, "verification_description": "Verified by assigned A"},
    )
    assert a_verify.status_code == 200, a_verify.text
    assert a_verify.json()["verified_status"] == 1

    # 6. Salesperson B CANNOT make Salesperson A's verified property Live (403), while A CAN (200)
    b_live = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=sales_b_headers,
        json={"is_active": 1},
    )
    assert b_live.status_code == 403

    a_live = await test_client.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        headers=sales_a_headers,
        json={"is_active": 1},
    )
    assert a_live.status_code == 200, a_live.text
    assert a_live.json()["is_active"] == 1

    # 7. Super Admin can always override-verify even a property assigned to Salesperson A
    c2_res = await test_client.post(
        "/v1/properties/create",
        headers=sa_headers,
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 1,
            "source_owner_name": "SA Override Owner",
            "source_owner_mobile": "9829300222",
            "expected_price": 5200000,
            "sublocality_address": "Scheme 2, Alwar",
            "area": "1300",
            "assigned_user_id": sales_a.id,
        },
    )
    assert c2_res.status_code == 201
    prop2_id = c2_res.json()["property_id"]
    sa_override = await test_client.patch(
        f"/v1/properties/tbl/{prop2_id}/status",
        headers=sa_headers,
        json={"verified_status": 1, "verification_description": "Super Admin override"},
    )
    assert sa_override.status_code == 200
    assert sa_override.json()["verified_status"] == 1

    # 8. Area-wise inventory filter (e.g., Budh Vihar vs Tijara Road)
    bv_res = await test_client.post(
        "/v1/properties/create",
        headers=sa_headers,
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 3,
            "source_owner_name": "Budh Vihar Owner",
            "source_owner_mobile": "9829300333",
            "expected_price": 4200000,
            "sublocality_address": "Budh Vihar, Alwar",
            "location": "Budh Vihar, Alwar, Rajasthan",
            "area": "1200",
        },
    )
    assert bv_res.status_code == 201
    bv_id = bv_res.json()["property_id"]

    tr_res = await test_client.post(
        "/v1/properties/create",
        headers=sa_headers,
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 3,
            "source_owner_name": "Tijara Road Owner",
            "source_owner_mobile": "9829300444",
            "expected_price": 3800000,
            "sublocality_address": "Tijara Road, Alwar",
            "location": "Tijara Road, Alwar, Rajasthan",
            "area": "1000",
        },
    )
    assert tr_res.status_code == 201
    tr_id = tr_res.json()["property_id"]

    area_hub = await test_client.get(
        "/v1/properties/hub?tab=new_assign&area=Budh+Vihar",
        headers=sa_headers,
    )
    assert area_hub.status_code == 200, area_hub.text
    area_data = area_hub.json()
    returned_ids = [it["property_id"] for it in area_data["items"]]
    assert bv_id in returned_ids
    assert tr_id not in returned_ids
    assert any("budh vihar" in a.lower() for a in area_data.get("available_areas", []))


@pytest.mark.asyncio
async def test_dead_lead_requires_remark_and_disappears_for_salesperson(
    test_client: AsyncClient, db_session: AsyncSession
):
    await seed_departments_and_roles(db_session)
    await db_session.commit()

    mgmt_dept = (
        await db_session.execute(select(Department).where(Department.code == "MANAGEMENT"))
    ).scalar_one()
    sales_dept = (
        await db_session.execute(select(Department).where(Department.code == "SALES"))
    ).scalar_one()

    _, sa_headers = await _make_employee(
        db_session, emp_code="EMP-SA-DL1", role_code="SUPER_ADMIN", mobile="9829400001", dept_id=mgmt_dept.id
    )
    sales_emp, sales_headers = await _make_employee(
        db_session, emp_code="EMP-FE-DL1", role_code="FIELD_EXECUTIVE", mobile="9829400002", dept_id=sales_dept.id
    )

    # Create a lead assigned to salesperson
    cr = await test_client.post(
        "/v1/leads/create",
        headers=sa_headers,
        json={
            "contact_name": "Dead Test Buyer",
            "mobile": "9829555001",
            "lead_type": "BUY",
            "assigned_to": sales_emp.employee_id,
        },
    )
    assert cr.status_code == 201, cr.text
    lead_uid = cr.json()["lead_unique_id"]

    # Salesperson sees lead initially
    kb_before = await test_client.get("/v1/leads/kanban", headers=sales_headers)
    assert kb_before.status_code == 200
    before_ids = [c["lead_unique_id"] for col in kb_before.json().values() for c in col]
    assert lead_uid in before_ids

    # 1. Marking Dead WITHOUT remark -> 400 Bad Request
    no_rem = await test_client.patch(
        f"/v1/leads/{lead_uid}/stage",
        headers=sales_headers,
        json={"lead_status": 2, "stage": "DEAD", "remark": "   "},
    )
    assert no_rem.status_code == 400

    # 2. Marking Dead WITH remark -> 200, saves lost_reason & returns removed_from_queue=True
    with_rem = await test_client.patch(
        f"/v1/leads/{lead_uid}/stage",
        headers=sales_headers,
        json={"lead_status": 2, "stage": "DEAD", "remark": "Customer bought plot elsewhere"},
    )
    assert with_rem.status_code == 200, with_rem.text
    body = with_rem.json()
    assert body["lead_status"] == 2
    assert body["lost_reason"] == "Customer bought plot elsewhere"
    assert body["removed_from_queue"] is True

    # 3. Lead is GONE from salesperson's Kanban, Grouped, My-Leads, and direct detail returns 403
    kb_after = await test_client.get("/v1/leads/kanban", headers=sales_headers)
    after_ids = [c["lead_unique_id"] for col in kb_after.json().values() for c in col]
    assert lead_uid not in after_ids

    grp_after = await test_client.get("/v1/leads/grouped", headers=sales_headers)
    grp_req_ids = [r["lead_id"] for g in grp_after.json()["items"] for r in g.get("requests", [])]
    assert lead_uid not in grp_req_ids

    my_after = await test_client.get("/v1/leads/my-leads", headers=sales_headers)
    assert all(l["lead_id"] != lead_uid for l in my_after.json())

    det_sales = await test_client.get(f"/v1/leads/{lead_uid}", headers=sales_headers)
    assert det_sales.status_code == 403

    # 4. Super Admin STILL sees the Dead lead in disqualified column & detail with saved Dead remark
    sa_kb = await test_client.get("/v1/leads/kanban", headers=sa_headers)
    sa_dead = [c for c in sa_kb.json()["disqualified"] if c["lead_unique_id"] == lead_uid]
    assert len(sa_dead) == 1
    assert sa_dead[0]["lost_reason"] == "Customer bought plot elsewhere"

    sa_det = await test_client.get(f"/v1/leads/{lead_uid}", headers=sa_headers)
    assert sa_det.status_code == 200
    assert sa_det.json()["lost_reason"] == "Customer bought plot elsewhere"
