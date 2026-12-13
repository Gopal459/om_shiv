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
            assert mgr_hub["items"][0]["source_owner_mobile"] == "98XXXXXX10"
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
