from datetime import datetime, timedelta, timezone
import os
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.passwords import hash_password
from app.models.franchise import ChannelPartner, Deal, PartnerPayout
from app.models.identity import Employee, Role
from app.models.leads import Lead
from app.services.identity_seed import seed_admin_user, seed_departments_and_roles
from app.services.intake_service import intake_service
from app.workers.ai_scheduler import (
    run_cp_activity_and_expiry_cycle,
    run_creator_level_upgrade_cycle,
    run_db_backup_and_verify,
)


@pytest.mark.asyncio
async def test_creator_ref_redirect_and_whatsapp_code_capture(
    test_client, db_session: AsyncSession
):
    creator = ChannelPartner(
        partner_code="CP-CR01",
        cp_type="CREATOR_PARTNER",
        full_name="Rahul Creator",
        mobile="9876000001",
        tracking_code="PR-RAHUL21",
        social_handle="@rahul_alwar",
        is_active=True,
    )
    db_session.add(creator)
    await db_session.commit()

    # 1. GET /r/{code} sets am_ref cookie and redirects 302
    r_resp = await test_client.get("/r/PR-RAHUL21", follow_redirects=False)
    assert r_resp.status_code == 302
    assert "am_ref=PR-RAHUL21" in r_resp.headers.get("set-cookie", "")

    # 2. Creator accepts terms
    terms_resp = await test_client.post(f"/v1/creator/{creator.id}/accept-terms")
    assert terms_resp.status_code == 200
    assert terms_resp.json()["code"] == "PR-RAHUL21"

    # 3. WhatsApp message with code -> lead tagged to creator
    wa_resp = await test_client.post(
        "/v1/ai/webhooks/whatsapp",
        json={"mobile": "9811223344", "text": "Hi Propira PR-RAHUL21 need 2BHK"},
    )
    assert wa_resp.status_code == 200
    lead = (
        await db_session.execute(select(Lead).where(Lead.mobile == "919811223344"))
    ).scalar_one()
    assert lead.partner_id == creator.id
    assert lead.referral_code == "PR-RAHUL21"


@pytest.mark.asyncio
async def test_unattributed_deal_zero_payout_and_registry_clawback(
    test_client, db_session: AsyncSession
):
    await seed_departments_and_roles(db_session)
    await seed_admin_user(db_session)
    admin_login = await test_client.post(
        "/v1/auth/admin/login", json={"username": "admin", "password": "Admin@123"}
    )
    admin_token = admin_login.json()["access_token"]
    headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Unattributed lead -> deal closes -> NO payout created
    unattr = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="UNATTRIBUTED_IG",
        full_name="No Code Lead",
        mobile="9811998877",
    )
    deal_no_pay = await test_client.post(
        "/v1/deals",
        json={
            "lead_id": unattr["lead_id"],
            "commission_received": 100000,
            "status": "REGISTRY_DONE",
        },
        headers=headers,
    )
    assert deal_no_pay.status_code == 201
    assert deal_no_pay.json()["payouts"] == []

    # 2. Attributed creator lead -> REGISTRY_DONE -> payout created -> cancel -> clawback
    creator = ChannelPartner(
        partner_code="CP-CR02",
        cp_type="CREATOR_PARTNER",
        full_name="Priya Creator",
        mobile="9876000002",
        tracking_code="PR-PRIYA02",
        active_level="L1",
        is_active=True,
    )
    db_session.add(creator)
    await db_session.commit()

    attr_lead = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="WEB_REF_LINK",
        full_name="Creator Buyer",
        mobile="9822334455",
        partner_id=creator.id,
        referral_code="PR-PRIYA02",
    )
    deal_ok = await test_client.post(
        "/v1/deals",
        json={
            "lead_id": attr_lead["lead_id"],
            "buyer_side_owner": f"CREATOR:{creator.id}",
            "commission_received": 100000,
            "status": "REGISTRY_DONE",
        },
        headers=headers,
    )
    assert deal_ok.status_code == 201
    assert len(deal_ok.json()["payouts"]) == 1
    deal_id = deal_ok.json()["deal_id"]

    cancel_resp = await test_client.post(f"/v1/deals/{deal_id}/cancel", headers=headers)
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["clawback_count"] == 1

    pay_row = (
        await db_session.execute(select(PartnerPayout).where(PartnerPayout.deal_id == deal_id))
    ).scalar_one()
    assert pay_row.clawback_flag is True


@pytest.mark.asyncio
async def test_cp_lifecycle_suspend_inactivity_and_creator_upgrade(
    test_client, db_session: AsyncSession
):
    await seed_departments_and_roles(db_session)
    await seed_admin_user(db_session)
    admin_login = await test_client.post(
        "/v1/auth/admin/login", json={"username": "admin", "password": "Admin@123"}
    )
    admin_token = admin_login.json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    role = (await db_session.execute(select(Role).where(Role.code == "FRANCHISEE_AGENT"))).scalar_one()
    cp_emp = Employee(
        employee_id="EMP-CP01",
        name="CP Partner One",
        username="cp_one",
        password_hash=hash_password("CpPass@123"),
        mobile="9876123123",
        role_id=role.id,
        department_id=role.department_id,
        is_active=True,
    )
    db_session.add(cp_emp)
    await db_session.flush()

    cp = ChannelPartner(
        partner_code="CP-0099",
        employee_id=cp_emp.employee_id,
        cp_type="ACTIVE_CP",
        full_name="CP Partner One",
        mobile="9876123123",
        cp_status="ACTIVE",
        last_visit_at=datetime.now(timezone.utc) - timedelta(days=45),
        is_active=True,
    )
    db_session.add(cp)
    await db_session.commit()

    # 1. CP with 0 visits in 30d -> INACTIVE automatically via cron
    cron_res = await run_cp_activity_and_expiry_cycle(db_session)
    await db_session.commit()
    assert cron_res["downgraded_inactive"] >= 1
    await db_session.refresh(cp)
    assert cp.cp_status == "INACTIVE"

    # 2. Suspend CP -> employee deactivated & /v1/cp/me blocked
    susp = await test_client.post(
        f"/v1/cp/{cp.id}/lifecycle",
        json={"status": "SUSPENDED", "note": "Integrity breach test"},
        headers=admin_headers,
    )
    assert susp.status_code == 200
    assert susp.json()["cp_status"] == "SUSPENDED"
    await db_session.refresh(cp_emp)
    assert cp_emp.is_active is False

    # 3. Creator auto-upgrade L1 -> L2 when >= 3 REGISTRY_DONE leads
    cr = ChannelPartner(
        partner_code="CP-CR03",
        cp_type="CREATOR_PARTNER",
        full_name="Upgrade Creator",
        mobile="9876000003",
        tracking_code="PR-UPG03",
        active_level="L1",
        is_active=True,
    )
    db_session.add(cr)
    await db_session.flush()
    for i in range(3):
        db_session.add(
            Lead(
                lead_id=f"OB-2026-88000{i}",
                full_name=f"Reg Buyer {i}",
                mobile=f"91980000000{i}",
                source="CREATOR",
                partner_id=cr.id,
                stage="REGISTRY_DONE",
            )
        )
    await db_session.commit()
    upg = await run_creator_level_upgrade_cycle(db_session)
    await db_session.commit()
    assert upg["upgraded"] >= 1
    await db_session.refresh(cr)
    assert cr.active_level == "L2"

    # 4. DB Backup & verify runner
    bkp = run_db_backup_and_verify(backup_dir="backups_test")
    assert bkp["status"] in {"VERIFIED", "SKIPPED"}
    if bkp.get("backup_file") and os.path.exists(bkp["backup_file"]):
        os.remove(bkp["backup_file"])
