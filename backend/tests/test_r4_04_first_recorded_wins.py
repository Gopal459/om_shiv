import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.callbacks import TblCallback
from app.models.identity import Employee
from app.models.leads import Lead
from app.services.callback_service import callback_service
from app.services.identity_seed import seed_admin_user, seed_departments_and_roles
from app.services.intake_service import intake_service


@pytest.mark.asyncio
async def test_r4_04_repeat_cp_submission_cannot_steal_unassigned_or_owned_lead(
    db_session: AsyncSession,
):
    """R4-04: First-recorded wins even when original organic lead is unassigned."""
    first = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="WEBSITE",
        full_name="Original Buyer",
        mobile="9876001122",
        assigned_to=None,
    )
    assert first["status"] == "created"

    # CP attempts to claim the same mobile under a different name & CP owner
    second = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="CP_PORTAL",
        full_name="Overwritten CP Name",
        mobile="+91 9876001122",
        assigned_to="EMP-CP-01",
        partner_id=42,
        source_owner_type="CP",
        source_owner_id="42",
    )
    assert second["status"] == "duplicate"
    assert second["lead_id"] == first["lead_id"]

    lead = (
        await db_session.execute(select(Lead).where(Lead.lead_id == first["lead_id"]))
    ).scalar_one()
    assert lead.full_name == "Original Buyer"
    assert lead.assigned_to is None
    assert lead.partner_id is None
    assert lead.source_owner_type == "ORGANIC"


@pytest.mark.asyncio
async def test_r4_04_convert_callback_preserves_first_recorded_name_and_owner(
    db_session: AsyncSession,
):
    """R4-04: Converting a duplicate callback never overwrites name or moves owner."""
    await seed_departments_and_roles(db_session)
    await seed_admin_user(db_session)
    admin = (
        await db_session.execute(select(Employee).where(Employee.username == "admin"))
    ).scalar_one()

    first = await intake_service.create_or_dedup_lead(
        db=db_session,
        source="WEBSITE",
        full_name="First Owner Customer",
        mobile="9876003344",
        assigned_to="EMP-0001",
    )
    assert first["status"] == "created"

    cb = TblCallback(
        lead_unique_id="CB-DUP-01",
        name="Different Name From CP",
        mobile_number="9876003344",
        property_code="OTHER-PROP",
        message="CP callback for same customer",
        lead_status=0,
        lead_open=1,
        lead_converted=0,
    )
    db_session.add(cb)
    await db_session.commit()
    await db_session.refresh(cb)

    conv = await callback_service.convert_callback_to_lead(
        db=db_session,
        actor=admin,
        callback_id=cb.callback_id,
        customer_type="BUY",
        name="Different Name From CP",
        email=None,
        mobile="9876003344",
        alternate_mobile=None,
        address="Alwar",
        refer_by_relation=None,
        refer_by_name=None,
        refer_by_mobile=None,
        source="CP_PORTAL",
        assigned_to=admin.employee_id,
    )
    assert conv["lead_id"] == first["lead_id"]
    assert conv["is_duplicate"] is True
    assert "warning" in conv

    # Ensure only 1 lead exists for this mobile and name + owner are unchanged
    all_leads = (
        await db_session.execute(select(Lead).where(Lead.mobile == "919876003344"))
    ).scalars().all()
    assert len(all_leads) == 1
    assert all_leads[0].full_name == "First Owner Customer"
    assert all_leads[0].assigned_to == "EMP-0001"
