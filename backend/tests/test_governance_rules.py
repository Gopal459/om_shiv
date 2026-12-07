import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import Department, Employee, Role
from app.models.leads import AttributionEvent, Lead
from app.models.settings import AuditLog, ExportLog
from app.services.identity_seed import seed_admin_user, seed_departments_and_roles
from app.services.intake_service import intake_service


@pytest.mark.asyncio
async def test_blank_lead_source_becomes_explicit_unknown(db_session: AsyncSession):
    res = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="",
        full_name="Blank Source Lead",
        mobile="9876111222",
    )
    assert res["status"] == "created"
    lead = (
        await db_session.execute(select(Lead).where(Lead.lead_id == res["lead_id"]))
    ).scalar_one()
    assert lead.source == "UNKNOWN"


@pytest.mark.asyncio
async def test_first_recorded_owner_wins_on_repeat_inquiry(db_session: AsyncSession):
    first = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="WEBSITE",
        full_name="Repeat Customer",
        mobile="9876333444",
        assigned_to="EMP-0001",
    )
    assert first["status"] == "created"

    second = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="META",
        full_name="Repeat Customer",
        mobile="9876333444",
        assigned_to="EMP-0099",
    )
    assert second["status"] == "duplicate"

    lead = (
        await db_session.execute(select(Lead).where(Lead.lead_id == first["lead_id"]))
    ).scalar_one()
    assert lead.assigned_to == "EMP-0001"


@pytest.mark.asyncio
async def test_export_admin_only_and_logged_plus_governance_dashboard(
    test_client, db_session: AsyncSession
):
    await seed_departments_and_roles(db_session)
    await seed_admin_user(db_session)

    # Create a non-admin SALES_MANAGER user
    sales_role = (
        await db_session.execute(select(Role).where(Role.code == "SALES_MANAGER"))
    ).scalar_one()
    from app.core.passwords import hash_password

    sales_emp = Employee(
        employee_id="EMP-9001",
        name="Sales User",
        username="salesuser",
        password_hash=hash_password("Sales@123"),
        mobile="9899001122",
        role_id=sales_role.id,
        department_id=sales_role.department_id,
        is_active=True,
    )
    db_session.add(sales_emp)
    await db_session.commit()

    # Login as salesuser
    sales_login = await test_client.post(
        "/v1/auth/admin/login", json={"username": "salesuser", "password": "Sales@123"}
    )
    sales_token = sales_login.json()["access_token"]

    # Non-admin cannot export or access Super Admin governance tracking
    exp_forbidden = await test_client.get(
        "/v1/opportunities/export",
        headers={"Authorization": f"Bearer {sales_token}"},
    )
    assert exp_forbidden.status_code == 403

    gov_forbidden = await test_client.get(
        "/v1/auth/admin/governance-tracking",
        headers={"Authorization": f"Bearer {sales_token}"},
    )
    assert gov_forbidden.status_code == 403

    # Login as SUPER_ADMIN
    admin_login = await test_client.post(
        "/v1/auth/admin/login", json={"username": "admin", "password": "Admin@123"}
    )
    admin_token = admin_login.json()["access_token"]

    exp_ok = await test_client.get(
        "/v1/opportunities/export",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert exp_ok.status_code == 200

    # Export should be logged in AuditLog
    export_log = (
        await db_session.execute(
            select(AuditLog).where(
                AuditLog.entity_name == "EXPORT_OPPORTUNITIES"
            )
        )
    ).scalar_one_or_none()
    assert export_log is not None

    # Governance tracking endpoint works for SUPER_ADMIN
    gov_ok = await test_client.get(
        "/v1/auth/admin/governance-tracking",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert gov_ok.status_code == 200
    data = gov_ok.json()
    assert data["exports"]["total_exports"] >= 1
    assert "lead_sources" in data
    assert "attribution" in data
    assert "payouts" in data

    # Unified Admin export endpoint works for SUPER_ADMIN, logs to ExportLog, and blocks salesuser
    unified_forbidden = await test_client.get(
        "/v1/auth/admin/export/leads",
        headers={"Authorization": f"Bearer {sales_token}"},
    )
    assert unified_forbidden.status_code == 403

    unified_ok = await test_client.get(
        "/v1/auth/admin/export/leads",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert unified_ok.status_code == 200
    exp_row = (
        await db_session.execute(select(ExportLog).where(ExportLog.module == "LEADS"))
    ).scalar_one_or_none()
    assert exp_row is not None

    # Admin owner override endpoint: non-admin blocked, admin succeeds & logs AuditLog
    created = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="WEB_REF_LINK",
        full_name="Override Target",
        mobile="9876777888",
        assigned_to="EMP-9001",
    )
    override_forbidden = await test_client.patch(
        f"/v1/leads/{created['lead_id']}/owner",
        json={"assigned_to": "EMP-0001", "reason": "Reassign attempt"},
        headers={"Authorization": f"Bearer {sales_token}"},
    )
    assert override_forbidden.status_code == 403

    override_ok = await test_client.patch(
        f"/v1/leads/{created['lead_id']}/owner",
        json={"assigned_to": "EMP-0001", "reason": "Admin verified reassignment"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert override_ok.status_code == 200
    assert override_ok.json()["assigned_to"] == "EMP-0001"

    attr_events = (
        await db_session.execute(
            select(AttributionEvent).where(AttributionEvent.lead_id == created["lead_id"])
        )
    ).scalars().all()
    assert len(attr_events) >= 1
