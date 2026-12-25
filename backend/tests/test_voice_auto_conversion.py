"""End-to-End Tests for Option 1 Post-Call Auto-Conversion (Callback / Inquiry / Meta -> Lead / Opportunity)."""

from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.callbacks import TblCallback
from app.models.identity import Department, Employee, Role
from app.models.inquiries import WebsiteInquiry
from app.models.leads import Lead
from app.models.opportunities import TblOpportunity
from app.services.callback_service import callback_service
from app.services.identity_seed import seed_departments_and_roles
from app.services.intake_service import intake_service
from app.services.sarvam_voice.conversion_service import (
    apply_post_call_auto_conversion,
    extract_structured_call_outcome,
)


async def _seed_admin_actor(db: AsyncSession) -> Employee:
    await seed_departments_and_roles(db)
    role = (await db.execute(select(Role).where(Role.code == "SUPER_ADMIN"))).scalar_one()
    dept = (await db.execute(select(Department).where(Department.id == role.department_id))).scalar_one()
    emp = Employee(
        employee_id="EMP-VOICE-ADMIN",
        name="Voice Admin",
        username="voice_admin",
        email="voice_admin@propira.test",
        mobile="919000099999",
        department_id=dept.id,
        role_id=role.id,
        is_active=True,
    )
    db.add(emp)
    await db.commit()
    await db.refresh(emp)
    return emp


def test_extract_structured_call_outcome_rent_buy_cold():
    # 1. HOT Rental with hazaar budget + site visit
    rent_res = extract_structured_call_outcome(
        "AI Agent: Namaste!\nCustomer: Mujhe Neemrana Road par 2BHK flat rent par chahiye, budget 15 hazaar hai. Kal site visit book kar dijiye."
    )
    assert rent_res["tier"] == "HOT"
    assert rent_res["customer_type"] == "RENT"
    assert rent_res["looking_type"] == 2
    assert rent_res["budget_max"] == 15000.0
    assert rent_res["bhk"] == 2
    assert rent_res["locality"] == "Neemrana Road"

    # 2. WARM Buy without budget/visit yet
    warm_res = extract_structured_call_outcome(
        "AI Agent: Namaste!\nCustomer: Alwar mein plot ke baare mein jaankari chahiye thi, baad mein dekhenge."
    )
    assert warm_res["tier"] == "WARM"
    assert warm_res["customer_type"] == "BUY"

    # 3. COLD / Not Interested
    cold_res = extract_structured_call_outcome(
        "AI Agent: Namaste!\nCustomer: Galti se form bhar diya, not interested, band karo."
    )
    assert cold_res["tier"] == "COLD"


@pytest.mark.asyncio
async def test_hot_callback_auto_converts_to_lead_and_opportunity(db_session: AsyncSession):
    await _seed_admin_actor(db_session)

    cb = await callback_service.create_callback(
        db_session,
        name="Ramesh Kumar",
        mobile_number="9829011122",
        phone_code="+91",
        message="Interested in 2BHK flat",
    )
    cb_id = cb.callback_id

    res = await apply_post_call_auto_conversion(
        db_session,
        transcript=(
            "AI Agent: Namaste Ramesh ji!\n"
            "Customer: Mujhe Alwar mein Tijara Road par 2BHK flat kharidna hai, budget 45 lakh hai. Kal site visit karwa do."
        ),
        call_duration=95,
        recording_url="https://recordings.exotel.com/test/hot1.mp3",
        callback_id=cb_id,
        mobile="9829011122",
        lead_name="Ramesh Kumar",
    )

    assert res["tier"] == "HOT"
    assert res["action"] == "CONVERTED_TO_LEAD_AND_OPPORTUNITY"
    assert res["lead_id"] is not None
    assert res["opportunity_id"] is not None
    assert res["opportunity_code"].startswith("OPP-")

    # Verify Callback marked Converted + Opportunity Converted
    cb_row = (await db_session.execute(select(TblCallback).where(TblCallback.callback_id == cb_id))).scalar_one()
    assert cb_row.lead_converted == 1
    assert cb_row.opportunity_converted == 1
    assert cb_row.converted_lead_id == res["lead_id"]

    # Verify Opportunity exists in DB
    opp_row = (
        await db_session.execute(select(TblOpportunity).where(TblOpportunity.opportunity_id == res["opportunity_id"]))
    ).scalar_one()
    assert opp_row.budget_to == 4_500_000.0
    assert opp_row.bhk == 2


@pytest.mark.asyncio
async def test_warm_inquiry_auto_converts_to_lead_only(db_session: AsyncSession):
    await _seed_admin_actor(db_session)

    inq = WebsiteInquiry(
        inquiry_type="SERVICE_LOAN",
        full_name="Suresh Verma",
        mobile="919829033344",
        email="suresh@test.com",
        details={"message": "Looking for rental options"},
        is_converted=False,
    )
    db_session.add(inq)
    await db_session.commit()
    await db_session.refresh(inq)

    res = await apply_post_call_auto_conversion(
        db_session,
        transcript="AI Agent: Namaste!\nCustomer: Alwar mein rent ke liye ghar dekhna hai, abhi sirf options jaanna chahta hoon.",
        call_duration=50,
        inquiry_id=inq.id,
        mobile="9829033344",
        lead_name="Suresh Verma",
    )

    assert res["tier"] == "WARM"
    assert res["action"] == "CONVERTED_INQUIRY_TO_LEAD"
    assert res["lead_id"] is not None
    assert res["opportunity_id"] is None

    inq_row = (await db_session.execute(select(WebsiteInquiry).where(WebsiteInquiry.id == inq.id))).scalar_one()
    assert inq_row.is_converted is True
    assert inq_row.converted_lead_id == res["lead_id"]


@pytest.mark.asyncio
async def test_cold_callback_does_not_convert(db_session: AsyncSession):
    await _seed_admin_actor(db_session)

    cb = await callback_service.create_callback(
        db_session,
        name="Cold Caller",
        mobile_number="9829055566",
        phone_code="+91",
        message="Clicked by mistake",
    )
    cb_id = cb.callback_id

    res = await apply_post_call_auto_conversion(
        db_session,
        transcript="AI Agent: Namaste!\nCustomer: Galti se click ho gaya, not interested, band karo.",
        call_duration=20,
        recording_url="https://recordings.exotel.com/test/cold1.mp3",
        callback_id=cb_id,
        mobile="9829055566",
        lead_name="Cold Caller",
    )

    assert res["tier"] == "COLD"
    assert res["action"] == "LOGGED_COLD_NO_CONVERSION"
    assert res["lead_id"] is None
    assert res["opportunity_id"] is None

    cb_row = (await db_session.execute(select(TblCallback).where(TblCallback.callback_id == cb_id))).scalar_one()
    assert cb_row.lead_converted == 0
    assert cb_row.lead_open == 1
    assert "AI Voice Call - COLD" in (cb_row.last_remark or "")
