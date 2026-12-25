from __future__ import annotations

from datetime import datetime, timedelta, timezone
import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.callbacks import TblCallback
from app.models.identity import Department, Employee, Role
from app.models.leads import Lead, TblLead
from app.models.properties import TblProperty
from app.services.identity_seed import seed_departments_and_roles


async def _mk_emp(
    db: AsyncSession,
    *,
    employee_id: str,
    name: str,
    mobile: str,
    role_code: str,
) -> tuple[Employee, dict[str, str]]:
    role = (await db.execute(select(Role).where(Role.code == role_code))).scalar_one()
    dept = (await db.execute(select(Department).where(Department.id == role.department_id))).scalar_one()
    emp = Employee(
        employee_id=employee_id,
        name=name,
        username=employee_id.lower(),
        email=f"{employee_id.lower()}@propira.test",
        mobile=mobile,
        department_id=dept.id,
        role_id=role.id,
        is_active=True,
    )
    db.add(emp)
    await db.commit()
    await db.refresh(emp)
    tok = create_access_token({
        "sub": emp.employee_id,
        "employee_id": emp.id,
        "role": role.code,
        "permissions": role.permissions,
        "tv": emp.token_version,
    })
    return emp, {"Authorization": f"Bearer {tok}"}


@pytest.mark.asyncio
async def test_deal_won_auto_marks_linked_property_sold(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)
    _, sa_h = await _mk_emp(db_session, employee_id="EMP-G1", name="Admin", mobile="9200000001", role_code="SUPER_ADMIN")

    prop = TblProperty(
        propertyid_no="OP-2026-77001",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        expected_price=4000000,
        source_owner_name="Owner Sold Test",
        source_owner_mobile="9800000001",
        verified_status=1,
        is_active=1,
        sold_status=0,
        recyclebin_status=0,
    )
    db_session.add(prop)
    await db_session.flush()

    tbl_lead = TblLead(
        lead_unique_id="OB-2026-77001",
        contact_name="Sold Buyer",
        mobile="919800000011",
        lead_table_name="BUY",
        property_id=prop.property_id,
        property_idno=prop.propertyid_no,
        lead_status=0,
        stage=1,
    )
    modern_lead = Lead(
        lead_id="OB-2026-77001",
        full_name="Sold Buyer",
        mobile="919800000011",
        lead_type="BUY",
        related_listing_id=prop.propertyid_no,
        stage="NEW",
    )
    db_session.add_all([tbl_lead, modern_lead])
    await db_session.commit()

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.patch(
                "/v1/leads/OB-2026-77001/stage",
                headers=sa_h,
                json={"lead_status": 5, "stage": 4, "remark": "Deal Closed"},
            )
            assert res.status_code == 200
            await db_session.refresh(prop)
            assert prop.sold_status == 1
            assert prop.is_active == 0
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_creating_lead_auto_closes_open_callback_and_populates_assignee_name(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)
    _, sa_h = await _mk_emp(db_session, employee_id="EMP-G2", name="Admin", mobile="9200000002", role_code="SUPER_ADMIN")
    tc, _ = await _mk_emp(db_session, employee_id="EMP-G2-TC", name="Priya Telecaller", mobile="9200000003", role_code="TELECALLER")

    cb = TblCallback(
        name="Callback Client",
        mobile_number="9812340000",
        phone_code="+91",
        lead_status=0,
        lead_open=1,
        lead_converted=0,
    )
    db_session.add(cb)
    await db_session.commit()

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                "/v1/leads/create",
                headers=sa_h,
                json={
                    "contact_name": "Callback Client",
                    "mobile": "9812340000",
                    "lead_type": "BUY",
                    "assigned_to": tc.employee_id,
                },
            )
            assert res.status_code == 201
            lid = res.json()["lead_unique_id"]

            await db_session.refresh(cb)
            assert cb.lead_open == 0
            assert cb.lead_status == 5
            assert cb.converted_lead_id == lid

            detail = (await client.get(f"/v1/leads/{lid}", headers=sa_h)).json()
            assert detail["assigned_to_name"] == "Priya Telecaller"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_staff_delete_open_lead_guard_team_scope_and_commission_slabs_rbac(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)
    _, sa_h = await _mk_emp(db_session, employee_id="EMP-G3", name="Admin", mobile="9200000004", role_code="SUPER_ADMIN")
    tl, tl_h = await _mk_emp(db_session, employee_id="EMP-G3-TL", name="Team Lead", mobile="9200000005", role_code="TEAM_LEAD")
    tc1, _ = await _mk_emp(db_session, employee_id="EMP-G3-TC1", name="Member One", mobile="9200000006", role_code="TELECALLER")
    tc2, _ = await _mk_emp(db_session, employee_id="EMP-G3-TC2", name="Other Agent", mobile="9200000007", role_code="TELECALLER")
    _, fin_h = await _mk_emp(db_session, employee_id="EMP-G3-FIN", name="Finance Officer", mobile="9200000008", role_code="FINANCE_PAYOUTS")
    _, mgr_h = await _mk_emp(db_session, employee_id="EMP-G3-MGR", name="Sales Manager", mobile="9200000009", role_code="SALES_MANAGER")

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Create team led by tl with member tc1
            t_res = await client.post(
                "/v1/admin/teams",
                headers=sa_h,
                json={"name": "Guard Team", "leader_employee_id": tl.employee_id, "member_employee_ids": [tc1.employee_id]},
            )
            assert t_res.status_code == 201

            # Create lead for tc1 (in tl's team) and lead for tc2 (outside tl's team)
            l_in = (await client.post("/v1/leads/create", headers=sa_h, json={"contact_name": "In Team", "mobile": "9811000001", "lead_type": "BUY", "assigned_to": tc1.employee_id})).json()["lead_unique_id"]
            l_out = (await client.post("/v1/leads/create", headers=sa_h, json={"contact_name": "Out Team", "mobile": "9811000002", "lead_type": "BUY", "assigned_to": tc2.employee_id})).json()["lead_unique_id"]

            # Team Lead sees l_in (200) and gets 403 on l_out
            assert (await client.get(f"/v1/leads/{l_in}", headers=tl_h)).status_code == 200
            assert (await client.get(f"/v1/leads/{l_out}", headers=tl_h)).status_code == 403

            # Deleting tc1 without reassign_to -> 409 Conflict; with reassign_to -> 200 OK
            assert (await client.delete(f"/v1/admin/staff/{tc1.employee_id}", headers=sa_h)).status_code == 409
            del_ok = await client.delete(f"/v1/admin/staff/{tc1.employee_id}?reassign_to={tc2.employee_id}", headers=sa_h)
            assert del_ok.status_code == 200

            # Commission slabs update: Manager gets 403, Finance gets 200
            slabs_payload = {"slabs": [{"tier": "L1", "label": "Starter", "min_deals": 0, "commission_pct": 1.5, "co_broking_pct": 50.0}]}
            assert (await client.put("/v1/admin/dashboard/commission-slabs", headers=mgr_h, json=slabs_payload)).status_code == 403
            assert (await client.put("/v1/admin/dashboard/commission-slabs", headers=fin_h, json=slabs_payload)).status_code == 200
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_legacy_tbl_lead_log_action_and_stage_without_500(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)
    _, sa_h = await _mk_emp(db_session, employee_id="EMP-G4", name="Admin", mobile="9200000010", role_code="SUPER_ADMIN")

    legacy = TblLead(
        contact_name="Legacy TblLead Only",
        mobile="9811000099",
        lead_table_name="BUY",
        lead_status=0,
        stage=1,
    )
    db_session.add(legacy)
    await db_session.commit()
    await db_session.refresh(legacy)

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            stg = await client.patch(f"/v1/leads/LEAD-{legacy.leads_id}/stage", headers=sa_h, json={"lead_status": 1, "stage": 1})
            assert stg.status_code == 200
            future_fu = (datetime.now(timezone.utc) + timedelta(days=7)).strftime("%Y-%m-%dT10:00:00Z")
            act = await client.post(
                f"/v1/leads/LEAD-{legacy.leads_id}/log-action",
                headers=sa_h,
                json={"action_type": "CALL", "outcome": "Connected", "note": "Legacy note", "stage": "CONNECTED", "temperature": "HOT", "follow_up_date": future_fu},
            )
            assert act.status_code == 200
    finally:
        app.dependency_overrides.clear()
