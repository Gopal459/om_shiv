from __future__ import annotations

import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.franchise import ChannelPartner
from app.models.identity import Department, Employee, Role
from app.models.properties import TblProperty
from app.services.identity_seed import seed_departments_and_roles


async def _create_staff_with_role(
    db: AsyncSession,
    *,
    employee_id: str,
    name: str,
    mobile: str,
    role_code: str,
) -> tuple[Employee, str]:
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
    token = create_access_token({
        "sub": emp.employee_id,
        "employee_id": emp.id,
        "role": role.code,
        "permissions": role.permissions,
        "tv": getattr(emp, "token_version", 1) or 1,
    })
    return emp, token


@pytest.mark.asyncio
async def test_qa_round4_rbac_leads_and_properties_isolation(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)

    admin, admin_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-SA", name="Super Admin", mobile="9000000001", role_code="SUPER_ADMIN"
    )
    mgr, mgr_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-MGR", name="Sales Manager", mobile="9000000002", role_code="SALES_MANAGER"
    )
    tele1, tele1_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-TC1", name="Telecaller 1", mobile="9000000003", role_code="TELECALLER"
    )
    sales1, sales1_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-FE1", name="Sales Exec 1", mobile="9000000004", role_code="FIELD_EXECUTIVE"
    )
    cp_emp, cp_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-CP1", name="CP Agent 1", mobile="9000000005", role_code="FRANCHISEE_AGENT"
    )
    verif, verif_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-VER", name="Verifier 1", mobile="9000000006", role_code="VERIFICATION_OFFICER"
    )

    # Link CP profile
    cp_row = ChannelPartner(
        partner_code="CP-TEST-001",
        full_name="CP Agent 1",
        mobile="9000000005",
        email="emp-cp1@propira.test",
        employee_id=cp_emp.employee_id,
        cp_status="ACTIVE",
        is_active=True,
    )
    db_session.add(cp_row)

    # Seed a TblProperty with owner phone
    prop = TblProperty(
        propertyid_no="OP-2026-99001",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        expected_price=5500000,
        source_owner_name="Ramesh Owner",
        source_owner_mobile="9876543210",
        verified_status=0,
        is_active=0,
        recyclebin_status=0,
    )
    db_session.add(prop)
    await db_session.commit()
    await db_session.refresh(prop)

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            sa_h = {"Authorization": f"Bearer {admin_tok}"}
            mgr_h = {"Authorization": f"Bearer {mgr_tok}"}
            tc_h = {"Authorization": f"Bearer {tele1_tok}"}
            fe_h = {"Authorization": f"Bearer {sales1_tok}"}
            cp_h = {"Authorization": f"Bearer {cp_tok}"}
            ver_h = {"Authorization": f"Bearer {verif_tok}"}

            # Create 2 leads: one assigned to Telecaller 1, one assigned to CP 1
            r1 = await client.post("/v1/leads/create", headers=sa_h, json={
                "contact_name": "Buyer One",
                "mobile": "9811111111",
                "lead_type": "BUY",
                "assigned_to": tele1.employee_id,
                "lead_remark": "SECRET INTERNAL NOTE ONE",
            })
            assert r1.status_code == 201
            lead1_id = r1.json()["lead_unique_id"]

            r2 = await client.post("/v1/leads/create", headers=sa_h, json={
                "contact_name": "Buyer Two",
                "mobile": "9822222222",
                "lead_type": "BUY",
                "assigned_to": cp_emp.employee_id,
                "lead_remark": "SECRET INTERNAL NOTE TWO",
            })
            assert r2.status_code == 201
            lead2_id = r2.json()["lead_unique_id"]

            # 1. Verifier gets 403 on ALL lead endpoints
            assert (await client.get("/v1/leads/kanban", headers=ver_h)).status_code == 403
            assert (await client.get("/v1/leads/grouped", headers=ver_h)).status_code == 403
            assert (await client.get(f"/v1/leads/{lead1_id}", headers=ver_h)).status_code == 403

            # 2. Telecaller ONLY sees lead1, NOT lead2; Sales Exec sees NEITHER
            tc_kb = (await client.get("/v1/leads/kanban", headers=tc_h)).json()
            tc_names = [c["contact_name"] for col in tc_kb.values() for c in col]
            assert tc_names == ["Buyer One"]
            assert (await client.get(f"/v1/leads/{lead2_id}", headers=tc_h)).status_code == 403

            fe_kb = (await client.get("/v1/leads/kanban", headers=fe_h)).json()
            fe_names = [c["contact_name"] for col in fe_kb.values() for c in col]
            assert fe_names == []

            # 3. CP ONLY sees lead2, with MASKED buyer phone and NO internal notes
            cp_kb = (await client.get("/v1/leads/kanban", headers=cp_h)).json()
            cp_cards = [c for col in cp_kb.values() for c in col]
            assert len(cp_cards) == 1
            assert cp_cards[0]["contact_name"] == "Buyer Two"
            assert "9822222222" not in cp_cards[0]["mobile"]
            assert "XXXXXX" in cp_cards[0]["mobile"]
            assert cp_cards[0]["lead_remark"] is None

            cp_detail = (await client.get(f"/v1/leads/{lead2_id}", headers=cp_h)).json()
            assert "9822222222" not in cp_detail["mobile"]
            assert cp_detail["lead_remark"] is None

            # 4. Property Owner Phone Masking: only SuperAdmin & Verifier see unmasked owner phone
            sa_hub = (await client.get("/v1/properties/hub?tab=new_assign", headers=sa_h)).json()
            ver_hub = (await client.get("/v1/properties/hub?tab=new_assign", headers=ver_h)).json()
            mgr_hub = (await client.get("/v1/properties/hub?tab=new_assign", headers=mgr_h)).json()
            tc_hub = (await client.get("/v1/properties/hub?tab=new_assign", headers=tc_h)).json()
            cp_hub = (await client.get("/v1/properties/hub?tab=new_assign", headers=cp_h)).json()

            assert sa_hub["items"][0]["source_owner_mobile"] == "9876543210"
            assert ver_hub["items"][0]["source_owner_mobile"] == "9876543210"
            assert mgr_hub["items"][0]["source_owner_mobile"] == "9876543210"
            assert tc_hub["items"][0]["source_owner_mobile"] == "98XXXXXX10"
            # CP without view_all sees zero other-owner properties and 403 on direct property URL
            assert len(cp_hub["items"]) == 0
            assert (await client.get(f"/v1/properties/tbl/{prop.property_id}", headers=cp_h)).status_code == 403

            # 5. Core Lead Actions: stage change & reassign work without 500 & enforce RBAC
            stg_res = await client.patch(
                f"/v1/leads/{lead1_id}/stage",
                headers=tc_h,
                json={"lead_status": 1, "stage": 2, "remark": "Site visit scheduled"},
            )
            assert stg_res.status_code == 200
            assert stg_res.json()["stage"] == 2

            # Telecaller cannot reassign (403); Manager can reassign (200)
            assert (
                await client.patch(
                    f"/v1/leads/{lead1_id}/assign",
                    headers=tc_h,
                    json={"assigned_to": sales1.employee_id},
                )
            ).status_code == 403

            asg_res = await client.patch(
                f"/v1/leads/{lead1_id}/assign",
                headers=mgr_h,
                json={"assigned_to": sales1.employee_id, "remark": "Handed to field sales"},
            )
            assert asg_res.status_code == 200
            assert asg_res.json()["assigned_to"] == sales1.employee_id

            # Now Sales Exec 1 sees lead1!
            fe_kb2 = (await client.get("/v1/leads/kanban", headers=fe_h)).json()
            assert [c["contact_name"] for col in fe_kb2.values() for c in col] == ["Buyer One"]

            # 6. Duplicate protection
            dup_check = (await client.get("/v1/leads/check-duplicate?mobile=9811111111", headers=sa_h)).json()
            assert dup_check["is_duplicate"] is True

            dup_reject = await client.post("/v1/leads/create", headers=sa_h, json={
                "contact_name": "Buyer One Dup",
                "mobile": "9811111111",
                "lead_type": "BUY",
            })
            assert dup_reject.status_code == 409
            assert "first owner" in dup_reject.json()["detail"].lower()

            # 7. Live Dashboard Stats (not fixed demo numbers)
            dash_sa = (await client.get("/v1/admin/dashboard/stats", headers=sa_h)).json()
            assert dash_sa["total_leads"] == 2
            assert dash_sa["verification_pending_count"] == 1
            assert dash_sa["staff_count"] == 6

            dash_fe = (await client.get("/v1/admin/dashboard/stats", headers=fe_h)).json()
            assert dash_fe["total_leads"] == 1

            # 8. Teams & Assignment Rules
            team_res = await client.post("/v1/admin/teams", headers=sa_h, json={
                "name": "Alwar Alpha",
                "city": "Alwar",
                "leader_employee_id": mgr.employee_id,
                "member_employee_ids": [sales1.employee_id],
            })
            assert team_res.status_code == 201
            team_id = team_res.json()["id"]

            rule_res = await client.post("/v1/admin/assignment-rules", headers=sa_h, json={
                "name": "Alwar Buy Team Rule",
                "priority": 10,
                "lead_type": "BUY",
                "city": "Alwar",
                "target_type": "TEAM",
                "target_team_id": team_id,
            })
            assert rule_res.status_code == 201

            auto_lead = await client.post("/v1/leads/create", headers=sa_h, json={
                "contact_name": "Auto Assigned Buyer",
                "mobile": "9833333333",
                "lead_type": "BUY",
                "address": "Alwar",
            })
            assert auto_lead.status_code == 201
            assert auto_lead.json()["assigned_to"] == sales1.employee_id

            # 9. CP Self-Service endpoints
            cp_me = await client.get("/v1/cp/me", headers=cp_h)
            assert cp_me.status_code == 200
            assert cp_me.json()["partner"]["partner_code"] == "CP-TEST-001"
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_qa_round4_scorecard_security_and_role_fixes(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)

    admin, admin_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-SA2", name="Super Admin 2", mobile="9100000001", role_code="SUPER_ADMIN"
    )
    mgr, mgr_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-MGR2", name="Manager 2", mobile="9100000002", role_code="SALES_MANAGER"
    )
    tele, tele_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-TC2", name="Telecaller 2", mobile="9100000003", role_code="TELECALLER"
    )
    sales, sales_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-FE2", name="Sales 2", mobile="9100000004", role_code="FIELD_EXECUTIVE"
    )
    verif, verif_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-VER2", name="Verifier 2", mobile="9100000005", role_code="VERIFICATION_OFFICER"
    )

    # Seed unverified property
    prop = TblProperty(
        propertyid_no="OP-2026-99002",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        expected_price=3500000,
        source_type=2,
        transaction_type=1,
        source_owner_name="Suresh Owner",
        source_owner_mobile="9876500000",
        verified_status=0,
        is_active=0,
        recyclebin_status=0,
    )
    db_session.add(prop)
    await db_session.commit()
    await db_session.refresh(prop)

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            sa_h = {"Authorization": f"Bearer {admin_tok}"}
            mgr_h = {"Authorization": f"Bearer {mgr_tok}"}
            tc_h = {"Authorization": f"Bearer {tele_tok}"}
            fe_h = {"Authorization": f"Bearer {sales_tok}"}
            ver_h = {"Authorization": f"Bearer {verif_tok}"}

            # 1. Admin Password Reset works and revokes old session token
            rst = await client.post(
                f"/v1/admin/staff/{sales.employee_id}/reset-password",
                headers=sa_h,
                json={"new_password": "NewPass@123"},
            )
            assert rst.status_code == 200
            assert (await client.patch(f"/v1/properties/tbl/{prop.property_id}/status", headers=fe_h, json={"is_active": 0})).status_code == 401
            await db_session.refresh(sales)
            fe_h = {
                "Authorization": f"Bearer {create_access_token({'sub': sales.employee_id, 'employee_id': sales.id, 'role': 'FIELD_EXECUTIVE', 'tv': sales.token_version})}"
            }

            # 2. Manager permissions: can open Opportunities & Callbacks, CANNOT access System Settings
            mgr_role = (await db_session.execute(select(Role).where(Role.code == "SALES_MANAGER"))).scalar_one()
            assert "website_forms" in mgr_role.permissions
            assert "opportunities" in mgr_role.permissions
            assert "settings" not in mgr_role.permissions
            assert (await client.get("/v1/callbacks", headers=mgr_h)).status_code == 200
            assert (await client.get("/v1/opportunities?tab=all", headers=mgr_h)).status_code == 200

            # 3. Telecaller permissions: Callback queue & Opportunities unblocked; NO settings or masters
            tc_role = (await db_session.execute(select(Role).where(Role.code == "TELECALLER"))).scalar_one()
            assert "settings" not in tc_role.permissions
            assert "masters" not in tc_role.permissions
            assert (await client.get("/v1/callbacks", headers=tc_h)).status_code == 200
            assert (await client.get("/v1/opportunities?tab=all", headers=tc_h)).status_code == 200

            # 4. Sales agent CANNOT unpublish or delete listings (403)
            assert (
                await client.patch(
                    f"/v1/properties/tbl/{prop.property_id}/status",
                    headers=fe_h,
                    json={"is_active": 0},
                )
            ).status_code == 403
            assert (
                await client.patch(
                    f"/v1/properties/tbl/{prop.property_id}/status",
                    headers=fe_h,
                    json={"recyclebin_status": 1},
                )
            ).status_code == 403

            # 5. Verifier CANNOT make property Live before verification (400), succeeds after verified_status=1
            live_before_verify = await client.patch(
                f"/v1/properties/tbl/{prop.property_id}/status",
                headers=ver_h,
                json={"is_active": 1},
            )
            assert live_before_verify.status_code == 400

            prop.verified_status = 1
            await db_session.commit()
            live_after_verify = await client.patch(
                f"/v1/properties/tbl/{prop.property_id}/status",
                headers=ver_h,
                json={"is_active": 1},
            )
            assert live_after_verify.status_code == 200
            assert live_after_verify.json()["is_active"] == 1

            # 6. Permission saving is SuperAdmin only (R4-13)
            mgr_perm_save = await client.put(
                "/v1/admin/roles/TELECALLER/permissions",
                headers=mgr_h,
                json={"permissions": {"leads": ["view_assigned"]}},
            )
            assert mgr_perm_save.status_code == 403
            sa_perm_save = await client.put(
                "/v1/admin/roles/TELECALLER/permissions",
                headers=sa_h,
                json={"permissions": {"website_forms": ["menu_callbacks", "view"], "leads": ["view_assigned", "create", "edit_stage"]}},
            )
            assert sa_perm_save.status_code == 200

            # 7. Assignment rule budget + inactive agent fallback (R4-16, R4-17)
            sales.is_on_leave = True
            await db_session.commit()
            fb_rule = await client.post(
                "/v1/admin/assignment-rules",
                headers=sa_h,
                json={
                    "name": "High Budget Fallback Rule",
                    "priority": 1,
                    "budget_min": 5000000,
                    "target_type": "EMPLOYEE",
                    "target_employee_id": sales.employee_id,
                    "fallback_employee_id": tele.employee_id,
                },
            )
            assert fb_rule.status_code == 201
            budget_lead = await client.post(
                "/v1/leads/create",
                headers=sa_h,
                json={
                    "contact_name": "Luxury Buyer",
                    "mobile": "9844444444",
                    "lead_type": "BUY",
                    "deal_final_price": 7500000,
                },
            )
            assert budget_lead.status_code == 201
            assert budget_lead.json()["assigned_to"] == tele.employee_id

            # 8. One mobile number = one Channel Partner (R4-19)
            cp1_res = await client.post(
                "/v1/franchise/partners",
                headers=sa_h,
                json={
                    "full_name": "Unique CP One",
                    "mobile": "9855555555",
                    "city": "Alwar",
                    "cp_type": "BROKER_CP",
                },
            )
            assert cp1_res.status_code == 201
            cp2_res = await client.post(
                "/v1/franchise/partners",
                headers=sa_h,
                json={
                    "full_name": "Duplicate CP Two",
                    "mobile": "9855555555",
                    "city": "Alwar",
                    "cp_type": "BROKER_CP",
                },
            )
            assert cp2_res.status_code == 409

            # 9. Invalid 14-digit mobile rejected with 422
            bad_phone = await client.post(
                "/v1/leads/create",
                headers=sa_h,
                json={"contact_name": "Bad Phone", "mobile": "12345678901234", "lead_type": "BUY"},
            )
            assert bad_phone.status_code == 422

            # 10. Missing roles (TEAM_LEAD, FINANCE_PAYOUTS, AUDITOR) seeded
            for rcode in ("TEAM_LEAD", "FINANCE_PAYOUTS", "AUDITOR"):
                r_obj = (await db_session.execute(select(Role).where(Role.code == rcode))).scalar_one_or_none()
                assert r_obj is not None

            # 11. Logout-all-devices invalidates active token via token_version
            assert (await client.get("/v1/admin/dashboard/reports", headers=sa_h)).status_code == 200
            logout_all = await client.post("/v1/auth/admin/logout-all", headers=sa_h)
            assert logout_all.status_code == 200
            assert (await client.get("/v1/admin/dashboard/reports", headers=sa_h)).status_code == 401
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_lead_assignees_includes_sale_and_excludes_verifier_superadmin(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)

    sales_dept = (await db_session.execute(select(Department).where(Department.code == "SALES"))).scalar_one()
    sale_role = Role(
        name="Sales Executive (Legacy)",
        code="SALE",
        department_id=sales_dept.id,
        permissions={"leads": ["view_assigned", "edit_stage"], "properties": ["view_all"]},
    )
    db_session.add(sale_role)
    await db_session.commit()

    _, mgr_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-MGR-ASG", name="Manager One", mobile="9000001001", role_code="SALES_MANAGER"
    )
    sale_emp, _ = await _create_staff_with_role(
        db_session, employee_id="EMP-SALE-ASG", name="Legacy Sales Rep", mobile="9000001002", role_code="SALE"
    )
    fe_emp, _ = await _create_staff_with_role(
        db_session, employee_id="EMP-FE-ASG", name="Field Exec Rep", mobile="9000001003", role_code="FIELD_EXECUTIVE"
    )
    ver_emp, _ = await _create_staff_with_role(
        db_session, employee_id="EMP-VER-ASG", name="Verifier Staff", mobile="9000001004", role_code="VERIFICATION_OFFICER"
    )
    sa_emp, _ = await _create_staff_with_role(
        db_session, employee_id="EMP-SA-ASG", name="Super Admin Staff", mobile="9000001005", role_code="SUPER_ADMIN"
    )

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.get(
                "/v1/leads/assignees",
                headers={"Authorization": f"Bearer {mgr_tok}"},
            )
            assert res.status_code == 200
            ids = {row["employee_id"] for row in res.json()}
            assert sale_emp.employee_id in ids
            assert fe_emp.employee_id in ids
            assert ver_emp.employee_id not in ids
            assert sa_emp.employee_id not in ids
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_public_property_price_minimum_per_purpose_including_quick_submit(db_session: AsyncSession):
    from datetime import datetime, timezone
    from app.api.v1.endpoints.public_website import _sign_website_token

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    auth_headers = {
        "Authorization": "Bearer " + _sign_website_token(
            {
                "uid": "USR-PRICE01",
                "mobile": "+919811112222",
                "exp": int(datetime.now(timezone.utc).timestamp()) + 3600,
            }
        )
    }
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            base_payload = {
                "looking_type": 1,
                "looking_subcat_type": 5,
                "owner_name": "Price Test Owner",
                "owner_mobile": "9811112222",
                "city": "Alwar",
                "locality": "Tijara Road",
                "quick_submit": True,
            }
            # Sale plot with ₹0 or ₹6,500 must be rejected (minimum ₹50,000)
            r_zero = await client.post(
                "/v1/public/properties/submit",
                headers=auth_headers,
                json={**base_payload, "property_type": 2, "expected_price": 0},
            )
            assert r_zero.status_code == 422

            r_low_sale = await client.post(
                "/v1/public/properties/submit",
                headers=auth_headers,
                json={**base_payload, "property_type": 2, "expected_price": 6500},
            )
            assert r_low_sale.status_code == 422

            # Sale plot with ₹50,000+ is accepted
            r_ok_sale = await client.post(
                "/v1/public/properties/submit",
                headers=auth_headers,
                json={**base_payload, "property_type": 2, "expected_price": 500000},
            )
            assert r_ok_sale.status_code == 201

            # Rent property with ₹500 is rejected (minimum ₹1,000), ₹15,000 is accepted
            r_low_rent = await client.post(
                "/v1/public/properties/submit",
                headers=auth_headers,
                json={**base_payload, "property_type": 1, "expected_price": 500},
            )
            assert r_low_rent.status_code == 422

            r_ok_rent = await client.post(
                "/v1/public/properties/submit",
                headers=auth_headers,
                json={**base_payload, "property_type": 1, "expected_price": 15000},
            )
            assert r_ok_rent.status_code == 201
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_agri_land_serialization_and_distinct_pg_filters(db_session: AsyncSession):
    from app.models.properties import TblPayingGuest

    agri = TblProperty(
        propertyid_no="OP-2026-AGRI1",
        slug="agri-land-test-op-2026-agri1",
        project_name="Agricultural Land in Tijara",
        property_type=2,
        looking_type=3,
        looking_subcat_type=8,
        noof_bhk=2,
        baathroom=5,
        balcony=2,
        noof_floors=4,
        area="2",
        area_unit=6,
        expected_price=5000000,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    pg_boys = TblProperty(
        propertyid_no="OP-2026-PGB1",
        slug="boys-pg-op-2026-pgb1",
        project_name="Scholars Boys PG",
        property_type=3,
        looking_type=1,
        looking_subcat_type=1,
        area="200",
        area_unit=1,
        expected_price=6500,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    pg_work = TblProperty(
        propertyid_no="OP-2026-PGW1",
        slug="working-pg-op-2026-pgw1",
        project_name="Executive Co-Living",
        property_type=3,
        looking_type=1,
        looking_subcat_type=1,
        rentalallow_forid="Working Professionals",
        area="250",
        area_unit=1,
        expected_price=11000,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    db_session.add_all([agri, pg_boys, pg_work])
    await db_session.flush()
    db_session.add_all([
        TblPayingGuest(property_id=pg_boys.property_id, pg_name="Scholars Boys PG", gender=1, room_type=2, food_option=1),
        TblPayingGuest(property_id=pg_work.property_id, pg_name="Executive Co-Living", gender=3, room_type=1, food_option=1),
    ])
    await db_session.commit()

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            detail = await client.get(f"/v1/public/properties/{agri.slug}")
            assert detail.status_code == 200
            d = detail.json()
            assert d["baathroom"] == 0
            assert d["noof_floors"] == 0
            assert d["noof_bhk"] == 0
            assert d["price_per_gaj"] is None
            assert d["price_per_bigha"] is not None and d["price_per_bigha"] > 0

            bg = await client.get("/v1/public/properties", params={"property_type": 3, "pg_audience": "boys_girls"})
            wp = await client.get("/v1/public/properties", params={"property_type": 3, "pg_audience": "working_professionals"})
            assert bg.status_code == 200 and wp.status_code == 200
            bg_ids = {x["propertyid_no"] for x in bg.json()["items"]}
            wp_ids = {x["propertyid_no"] for x in wp.json()["items"]}
            assert "OP-2026-PGB1" in bg_ids and "OP-2026-PGW1" not in bg_ids
            assert "OP-2026-PGW1" in wp_ids and "OP-2026-PGB1" not in wp_ids

            girls = await client.get("/v1/public/properties", params={"property_type": 3, "pg_gender": 2})
            assert girls.status_code == 200
            girls_ids = {x["propertyid_no"] for x in girls.json()["items"]}
            assert "OP-2026-PGB1" not in girls_ids
            assert "OP-2026-PGW1" in girls_ids
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_verifier_can_complete_7_step_verification_and_edit_property(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)
    _, ver_tok = await _create_staff_with_role(
        db_session,
        employee_id="EMP-VER-HUB",
        name="Verifier Officer",
        mobile="9000002001",
        role_code="VERIFICATION_OFFICER",
    )

    prop = TblProperty(
        propertyid_no="OP-2026-VER01",
        slug="pending-verify-op-2026-ver01",
        project_name="Pending Verify Flat",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        noof_bhk=2,
        area="1100",
        area_unit=1,
        expected_price=3500000,
        is_active=0,
        verified_status=0,
        sold_status=0,
        recyclebin_status=0,
    )
    db_session.add(prop)
    await db_session.commit()
    await db_session.refresh(prop)

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = {"Authorization": f"Bearer {ver_tok}"}
            # Verifier can edit property details
            edit_res = await client.put(
                f"/v1/properties/tbl/{prop.property_id}",
                headers=h,
                json={"project_name": "Verified & Edited Flat"},
            )
            assert edit_res.status_code == 200

            # Verifier can complete 7-step verification
            ver_res = await client.patch(
                f"/v1/properties/tbl/{prop.property_id}/status",
                headers=h,
                json={
                    "verified_status": 1,
                    "document_submit": 1,
                    "verification_description": "7-step telephonic & document check passed",
                },
            )
            assert ver_res.status_code == 200
            await db_session.refresh(prop)
            assert prop.verified_status == 1
            assert prop.document_submit == 1
            assert prop.verification_description == "7-step telephonic & document check passed"
            assert prop.document_approve_date is not None
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_guide_bot_skips_test_doc_and_blocks_external_sites(db_session: AsyncSession):
    from unittest.mock import AsyncMock
    from app.models.documents import AIDocument, AIDocumentChunk
    from app.services.ai.agents.customer_support_agent import CustomerSupportAgent
    from app.services.ai.vector_store import embed_texts, search_document_chunks

    doc_test = AIDocument(title="test", filename="test.txt", category="GENERAL", chunk_count=1)
    doc_real = AIDocument(title="Propira RERA Guide", filename="rera_guide.pdf", category="RERA", chunk_count=1)
    db_session.add_all([doc_test, doc_real])
    await db_session.flush()

    vecs, _ = await embed_texts(["RERA registration Alwar", "RERA registration Alwar property"])
    db_session.add_all([
        AIDocumentChunk(document_id=doc_test.id, chunk_index=0, content="test content", embedding=vecs[0]),
        AIDocumentChunk(document_id=doc_real.id, chunk_index=0, content="RERA registration is mandatory for projects over 500 sq m.", embedding=vecs[1]),
    ])
    await db_session.commit()

    matches = await search_document_chunks(db_session, "RERA registration Alwar", top_k=5)
    titles = [m["document_title"] for m in matches]
    assert "test" not in titles
    assert "Propira RERA Guide" in titles

    agent = CustomerSupportAgent(db=db_session)
    agent.ai_client.chat_completion_json = AsyncMock(
        return_value={"answer": "You should check local listings or other real estate platforms for details.", "suggestions": []}
    )
    res = await agent.answer_from_knowledge_base("What is RERA registration rule in Alwar?")
    assert res["success"] is True
    assert "other real estate" not in res["answer"].lower()
    assert "local listings" not in res["answer"].lower()
    assert "Propira.com" in res["answer"]
    assert all(s["document_title"] != "test" for s in res["sources"])


@pytest.mark.asyncio
async def test_sync003_intake_dedup_across_mobile_formats_and_sec004_prod_otp(db_session: AsyncSession, monkeypatch):
    from app.core.config import settings

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r1 = await client.post(
                "/v1/intake/lead",
                json={"full_name": "Sync Test Buyer", "mobile": "9812345601", "source": "WEBSITE"},
            )
            assert r1.status_code == 201
            lead_id_1 = r1.json()["lead_id"]

            r2 = await client.post(
                "/v1/intake/lead",
                json={"full_name": "Sync Test Buyer", "mobile": "+919812345601", "source": "WEBSITE"},
            )
            assert r2.status_code == 200
            assert r2.json()["is_duplicate"] is True
            assert r2.json()["lead_id"] == lead_id_1

            monkeypatch.setattr(settings, "ENVIRONMENT", "production")
            otp_res = await client.post(
                "/v1/public/auth/whatsapp-otp/send",
                json={"mobile": "9812345602", "mode": "login"},
            )
            assert otp_res.status_code == 503
            assert "dev_otp" not in otp_res.json()
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_my_properties_cors_allows_demo_and_prod_origins():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        for origin in ("https://propira.com", "https://demo.propira.com", "https://propira-demo.vercel.app"):
            res = await client.options(
                "/v1/public/my-properties",
                headers={
                    "Origin": origin,
                    "Access-Control-Request-Method": "GET",
                    "Access-Control-Request-Headers": "authorization",
                },
            )
            assert res.status_code == 200
            assert res.headers.get("access-control-allow-origin") == origin


@pytest.mark.asyncio
async def test_go_live_requires_source_type_and_transaction_type(db_session: AsyncSession):
    await seed_departments_and_roles(db_session)
    _, admin_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-LIVE-CHK", name="Admin Live", mobile="9000003001", role_code="SUPER_ADMIN"
    )
    prop = TblProperty(
        propertyid_no="OP-2026-LIVE1",
        slug="live-check-op-2026-live1",
        project_name="Missing Filter Fields Flat",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        area="1100",
        area_unit=1,
        expected_price=4000000,
        source_type=0,
        transaction_type=0,
        verified_status=1,
        is_active=0,
        sold_status=0,
        recyclebin_status=0,
    )
    db_session.add(prop)
    await db_session.commit()
    await db_session.refresh(prop)

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = {"Authorization": f"Bearer {admin_tok}"}
            # Blocked when source_type == 0
            r1 = await client.patch(f"/v1/properties/tbl/{prop.property_id}/status", headers=h, json={"is_active": 1})
            assert r1.status_code == 400
            assert "Listed By" in r1.json()["detail"]

            # Set source_type=2, still blocked when transaction_type == 0 on Sale
            prop.source_type = 2
            await db_session.commit()
            r2 = await client.patch(f"/v1/properties/tbl/{prop.property_id}/status", headers=h, json={"is_active": 1})
            assert r2.status_code == 400
            assert "Transaction Type" in r2.json()["detail"]

            # Set transaction_type=1 -> now allowed to go Live
            prop.transaction_type = 1
            await db_session.commit()
            r3 = await client.patch(f"/v1/properties/tbl/{prop.property_id}/status", headers=h, json={"is_active": 1})
            assert r3.status_code == 200

            # PG go-live requires tbl_payingguest with gender, room_type, food_option
            from app.models.properties import TblPayingGuest
            pg_prop = TblProperty(
                propertyid_no="OP-2026-PGLIV",
                slug="pg-live-check-op-2026-pgliv",
                project_name="PG Live Check",
                property_type=3,
                looking_type=1,
                looking_subcat_type=1,
                area="200",
                area_unit=1,
                expected_price=7000,
                source_type=2,
                verified_status=1,
                is_active=0,
                sold_status=0,
                recyclebin_status=0,
            )
            db_session.add(pg_prop)
            await db_session.commit()
            await db_session.refresh(pg_prop)

            r_pg_fail = await client.patch(f"/v1/properties/tbl/{pg_prop.property_id}/status", headers=h, json={"is_active": 1})
            assert r_pg_fail.status_code == 400
            assert "Food Option" in r_pg_fail.json()["detail"]

            db_session.add(TblPayingGuest(property_id=pg_prop.property_id, pg_name="PG Live Check", gender=3, room_type=2, food_option=1))
            await db_session.commit()
            r_pg_ok = await client.patch(f"/v1/properties/tbl/{pg_prop.property_id}/status", headers=h, json={"is_active": 1})
            assert r_pg_ok.status_code == 200
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_public_live_localities_excludes_jaipur_and_inactive(db_session: AsyncSession):
    """GET /v1/public/live-localities returns only Alwar localities with >= 1 live listing."""
    from app.models.properties import TblProperty
    from app.core.redis_client import cache_delete_prefix

    p_alwar = TblProperty(
        propertyid_no="OP-2026-LOC1",
        slug="scheme-3-flat-op-2026-loc1",
        project_name="Alwar Greens",
        sublocality_address="Scheme No. 3",
        location="Scheme No. 3, Alwar",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        expected_price=3500000,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    p_jaipur = TblProperty(
        propertyid_no="OP-2026-LOC2",
        slug="vaishali-nagar-flat-op-2026-loc2",
        project_name="Jaipur Tower",
        sublocality_address="Vaishali Nagar",
        location="Vaishali Nagar, Jaipur",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        expected_price=4500000,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    p_inactive = TblProperty(
        propertyid_no="OP-2026-LOC3",
        slug="kala-kuan-draft-op-2026-loc3",
        project_name="Draft Colony",
        sublocality_address="Kala Kuan",
        location="Kala Kuan, Alwar",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        expected_price=2500000,
        is_active=0,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    db_session.add_all([p_alwar, p_jaipur, p_inactive])
    await db_session.commit()
    await cache_delete_prefix("pub:")

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.get("/v1/public/live-localities")
            assert res.status_code == 200
            data = res.json()
            names = [item["name"] for item in data["localities"]]
            assert "Scheme No. 3" in names
            assert "Vaishali Nagar" not in names
            assert "Kala Kuan" not in names
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_feedback_logged_in_user_skips_otp_r2_018(db_session: AsyncSession):
    """R2-018: Logged-in website user submits feedback with Bearer token -> auto-verified without OTP."""
    import base64, hashlib, hmac, json
    from datetime import datetime, timezone, timedelta
    from app.core.config import settings
    from app.models.feedback import TblFeedback

    payload_dict = {
        "uid": "u-test-1",
        "mobile": "9876543210",
        "email": "user@example.com",
        "exp": int((datetime.now(timezone.utc) + timedelta(hours=2)).timestamp()),
    }
    raw = json.dumps(payload_dict, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(settings.SECRET_KEY.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    web_token = f"am_usr_{b64}.{sig}"

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Logged-in user skips mobile/email/OTP
            r_auth = await client.post(
                "/v1/feedback/submit",
                headers={"Authorization": f"Bearer {web_token}"},
                json={"rating": "Good", "message": "Great Alwar listings!"},
            )
            assert r_auth.status_code == 200
            body = r_auth.json()
            assert body["status"] == "verified"
            assert body["verified"] is True
            assert body["mobile"] == "9876543210"

            row = (
                await db_session.execute(select(TblFeedback).where(TblFeedback.mobile == "9876543210"))
            ).scalar_one()
            assert row.verify == 1

            # Guest still goes through OTP flow
            r_guest = await client.post(
                "/v1/feedback/submit",
                json={
                    "rating": "Awesome",
                    "mobile": "9123456789",
                    "email": "guest@example.com",
                    "message": "Nice site",
                },
            )
            assert r_guest.status_code == 200
            assert r_guest.json()["status"] == "otp_sent"
            assert r_guest.json()["verified"] is False
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_rent_callback_creates_rent_lead_and_matches_kanban_counter(db_session: AsyncSession):
    """Website rent property enquiry creates/links a RENT lead and Rent tab counter == Rent list."""
    from app.models.properties import TblProperty
    from app.models.leads import Lead, TblLead

    await seed_departments_and_roles(db_session)
    _, admin_tok = await _create_staff_with_role(
        db_session, employee_id="EMP-RENT-CHK", name="Admin Rent", mobile="9000003099", role_code="SUPER_ADMIN"
    )

    rent_prop = TblProperty(
        propertyid_no="AM-SEED-012",
        slug="rent-house-am-seed-012",
        project_name="2 BHK House Scheme 8",
        sublocality_address="Scheme No. 8",
        location="Scheme No. 8, Alwar",
        property_type=1,  # 1 = Rent
        looking_type=1,
        looking_subcat_type=2,
        expected_price=12000,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    db_session.add(rent_prop)
    await db_session.flush()

    # Also seed a legacy TblLead with lead_table_name=None + Lead(lead_type="TENANT")
    legacy_lead = Lead(
        lead_id="OB-2026-RENT99",
        full_name="Legacy Tenant",
        mobile="+915000099901",
        lead_type="TENANT",
        source="Website",
        stage="NEW",
    )
    legacy_tbl = TblLead(
        lead_unique_id="OB-2026-RENT99",
        contact_name="Legacy Tenant",
        mobile="+915000099901",
        lead_table_name="TENANT",
        lead_status=0,
        stage=1,
        lead_open=1,
    )
    db_session.add_all([legacy_lead, legacy_tbl])
    await db_session.commit()

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            cb_res = await client.post(
                "/v1/intake/callback",
                json={
                    "name": "TEST R8 Tenant",
                    "mobile_number": "5000088812",
                    "property_id": rent_prop.property_id,
                    "property_code": "AM-SEED-012",
                    "message": "Interested in renting 2 BHK House",
                },
            )
            assert cb_res.status_code in (200, 201), cb_res.text

            h = {"Authorization": f"Bearer {admin_tok}"}
            all_board = (await client.get("/v1/leads/kanban", headers=h)).json()
            rent_board = (await client.get("/v1/leads/kanban?type=rent", headers=h)).json()

            all_cards = [c for col in all_board.values() for c in col]
            rent_cards_from_all = [c for c in all_cards if c.get("lead_type") == "RENT"]
            rent_cards_filtered = [c for col in rent_board.values() for c in col]

            assert len(rent_cards_from_all) == len(rent_cards_filtered) == 2
            names = {c["contact_name"] for c in rent_cards_filtered}
            assert "TEST R8 Tenant" in names
            assert "Legacy Tenant" in names
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_problem_report_not_lead_and_auto_assigned_row12(db_session: AsyncSession):
    """Row 12: PROBLEM_REPORT stays status='NEW', is_converted=False, and auto-assigns to Verifier/Manager."""
    from app.models.inquiries import WebsiteInquiry
    from app.models.leads import Lead

    await seed_departments_and_roles(db_session)
    ver_emp, _ = await _create_staff_with_role(
        db_session,
        employee_id="EMP-VER-PRB",
        name="Verifier PRB",
        mobile="9000004411",
        role_code="VERIFICATION_OFFICER",
    )

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r = await client.post(
                "/v1/intake/inquiry",
                json={
                    "inquiry_type": "PROBLEM_REPORT",
                    "full_name": "TEST R8 Report",
                    "mobile": "9876500112",
                    "details": {"property_code": "OP-2026-1001", "issue": "Wrong price shown"},
                },
            )
            assert r.status_code in (200, 201), r.text
            inq = (
                await db_session.execute(
                    select(WebsiteInquiry).where(WebsiteInquiry.full_name == "TEST R8 Report")
                )
            ).scalar_one()
            assert inq.is_converted is False
            assert inq.status == "NEW"
            assert inq.assigned_to == ver_emp.employee_id

            # Ensure NO lead was created for the problem report
            lead_row = (
                await db_session.execute(select(Lead).where(Lead.full_name == "TEST R8 Report"))
            ).scalar_one_or_none()
            assert lead_row is None
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_ai_parse_square_yards_row18():
    """Row 18: AI Auto-fill maps '200 square yards' to area='200' and area_unit=2 (Gaj/Sq.Yd)."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r = await client.post(
            "/v1/public/properties/ai-parse",
            json={"text": "200 square yards residential plot in Scheme No. 3 Alwar for 55 lakh"},
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["area"] == "200"
        assert d["area_unit"] == 2
        assert d["expected_price"] == 5500000


@pytest.mark.asyncio
async def test_compare_ai_summary_en_and_hi_t5_r13(db_session: AsyncSession):
    """T5/R13: POST /v1/public/compare-summary returns neutral pros/cons & spoken_text in EN and HI."""
    from app.models.properties import TblProperty
    from app.core.redis_client import cache_delete_prefix

    p1 = TblProperty(
        propertyid_no="OP-2026-CMP1",
        slug="tijara-flat-op-2026-cmp1",
        project_name="Tijara Road 2 BHK",
        sublocality_address="Tijara Road",
        location="Tijara Road, Alwar",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        noof_bhk=2,
        area="1100",
        area_unit=1,
        expected_price=3800000,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    p2 = TblProperty(
        propertyid_no="OP-2026-CMP2",
        slug="scheme3-flat-op-2026-cmp2",
        project_name="Scheme 3 3 BHK",
        sublocality_address="Scheme No. 3",
        location="Scheme No. 3, Alwar",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        noof_bhk=3,
        area="1450",
        area_unit=1,
        expected_price=5800000,
        is_active=1,
        verified_status=1,
        sold_status=0,
        recyclebin_status=0,
    )
    db_session.add_all([p1, p2])
    await db_session.commit()
    await db_session.refresh(p1)
    await db_session.refresh(p2)
    await cache_delete_prefix("pub:compare_ai:")

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_en = await client.post(
                "/v1/public/compare-summary",
                json={"property_ids": [p1.property_id, p2.property_id], "language": "en"},
            )
            assert r_en.status_code == 200, r_en.text
            d_en = r_en.json()
            assert d_en["language"] == "en"
            assert len(d_en["items"]) == 2
            assert d_en["disclaimer"]
            assert d_en["spoken_text"]

            r_hi = await client.post(
                "/v1/public/compare-summary",
                json={"property_ids": [p1.property_id, p2.property_id], "language": "hi"},
            )
            assert r_hi.status_code == 200, r_hi.text
            d_hi = r_hi.json()
            assert d_hi["language"] == "hi"
            assert len(d_hi["items"]) == 2
            assert any("\u0900" <= ch <= "\u097f" for ch in d_hi["spoken_text"])
    finally:
        app.dependency_overrides.clear()
