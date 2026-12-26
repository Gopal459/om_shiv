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


@pytest.mark.asyncio
async def test_voice_call_log_tracks_called_and_uncalled(db_session: AsyncSession):
    from datetime import datetime, timezone, timedelta
    from app.models.voice_calls import VoiceCallLog
    from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
    from app.api.v1.endpoints.sarvam_voice import list_voice_call_logs, list_uncalled_records

    await _seed_admin_actor(db_session)

    # Create 2 open callbacks: CB1 will be blocked (no consent), CB2 never attempted
    cb1 = await callback_service.create_callback(
        db_session, name="Blocked Caller", mobile_number="9829077788", phone_code="+91", message="Test"
    )
    cb2 = await callback_service.create_callback(
        db_session, name="Never Called", mobile_number="9829088899", phone_code="+91", message="Test"
    )

    # Attempt outbound call on CB1 during daytime (no consent -> BLOCKED_NO_CONSENT)
    ist = timezone(timedelta(hours=5, minutes=30))
    daytime = datetime(2026, 12, 26, 14, 0, tzinfo=ist)
    agent = VoiceCallingAgent(db_session)
    res = await agent.trigger_outbound_call(
        mobile="9829077788",
        lead_name="Blocked Caller",
        callback_id=cb1.callback_id,
        caller_reason="WEBSITE_CALLBACK_REQUEST",
        check_time=daytime,
    )
    assert res["status"] == "BLOCKED_NO_CONSENT"

    # Verify /v1/voice/logs reports the blocked attempt
    logs_res = await list_voice_call_logs(
        call_status=None, direction=None, source_type=None, lead_id=None,
        callback_id=None, inquiry_id=None, mobile=None, limit=50, offset=0, db=db_session
    )
    assert logs_res["summary"]["blocked"] == 1
    assert logs_res["items"][0]["callback_id"] == cb1.callback_id
    assert logs_res["items"][0]["status"] == "BLOCKED_NO_CONSENT"

    # Verify /v1/voice/uncalled reports BOTH CB1 (with BLOCKED_NO_CONSENT reason) and CB2 (NEVER_ATTEMPTED)
    uncalled_res = await list_uncalled_records(limit=50, db=db_session)
    by_id = {c["callback_id"]: c for c in uncalled_res["uncalled_callbacks"]}
    assert by_id[cb1.callback_id]["last_attempt_status"] == "BLOCKED_NO_CONSENT"
    assert by_id[cb2.callback_id]["last_attempt_status"] == "NEVER_ATTEMPTED"

    # Mark CB2 as COMPLETED in VoiceCallLog -> duplicate auto-call must be BLOCKED_ALREADY_CALLED
    db_session.add(
        VoiceCallLog(
            call_sid="done-cb2-001",
            direction="OUTBOUND",
            source_type="CALLBACK",
            callback_id=cb2.callback_id,
            mobile="9829088899",
            status="COMPLETED",
        )
    )
    await db_session.commit()

    dup_res = await agent.trigger_outbound_call(
        mobile="9829088899",
        lead_name="Never Called",
        callback_id=cb2.callback_id,
        caller_reason="WEBSITE_CALLBACK_REQUEST",
        check_time=daytime,
    )
    assert dup_res["status"] == "BLOCKED_ALREADY_CALLED"
    assert dup_res["call_dispatched"] is False

    # And CB2 should no longer appear in /v1/voice/uncalled
    uncalled_after = await list_uncalled_records(limit=50, db=db_session)
    assert cb2.callback_id not in {c["callback_id"] for c in uncalled_after["uncalled_callbacks"]}


@pytest.mark.asyncio
async def test_migration_0057_voice_call_logs_registered_and_idempotent(db_session: AsyncSession):
    from app.db.migrations.runner import MIGRATION_STEPS
    from app.db.migrations import __name__ as _mig_pkg  # noqa: F401
    import importlib

    assert "app.db.migrations.0057_voice_call_logs" in MIGRATION_STEPS
    mod = importlib.import_module("app.db.migrations.0057_voice_call_logs")
    # Calling upgrade against an existing engine must succeed idempotently
    await mod.upgrade(db_session.bind)


@pytest.mark.asyncio
async def test_active_queued_call_blocks_duplicate_dial_same_mobile(db_session: AsyncSession):
    from datetime import datetime, timezone, timedelta
    from app.models.voice_calls import VoiceCallLog
    from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent

    await _seed_admin_actor(db_session)
    db_session.add(
        VoiceCallLog(
            call_sid="queued-mob-001",
            direction="OUTBOUND",
            source_type="WEBSITE_LEAD",
            lead_id="OB-2026-009999",
            mobile="9829099911",
            status="QUEUED",
        )
    )
    await db_session.commit()

    ist = timezone(timedelta(hours=5, minutes=30))
    daytime = datetime(2026, 12, 26, 14, 0, tzinfo=ist)
    agent = VoiceCallingAgent(db_session)
    res = await agent.trigger_outbound_call(
        mobile="9829099911",
        lead_name="Double Form User",
        callback_id=999,
        caller_reason="WEBSITE_CALLBACK_REQUEST",
        check_time=daytime,
    )
    assert res["status"] == "BLOCKED_ALREADY_CALLED"
    assert res["call_dispatched"] is False


@pytest.mark.asyncio
async def test_schedule_outbound_ai_call_coalesces_lead_and_callback(monkeypatch):
    import asyncio
    from app.services.sarvam_voice import conversion_service

    # Temporarily bypass pytest suppression to exercise coalescing scheduler
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    monkeypatch.delenv("TESTING", raising=False)
    conversion_service._PENDING_OUTBOUND_CALLS.clear()

    dispatched = []

    class _FakeAgent:
        def __init__(self, db):
            self.db = db

        async def trigger_outbound_call(self, **kwargs):
            dispatched.append(kwargs)
            return {"status": "SUCCESS"}

    class _FakeSessionCtx:
        async def __aenter__(self):
            return object()

        async def __aexit__(self, *args):
            return False

    monkeypatch.setattr("app.db.session.AsyncSessionLocal", lambda: _FakeSessionCtx())
    monkeypatch.setattr("app.services.ai.agents.voice_calling_agent.VoiceCallingAgent", _FakeAgent)

    # Simulate Book Site Visit firing /intake/lead then /intake/callback back-to-back
    conversion_service.schedule_outbound_ai_call(
        mobile="7742544602",
        full_name="Gopal Saini",
        lead_id="OB-2026-000055",
        caller_reason="WEBSITE_LEAD_INTAKE",
        property_interest="OP-2026-00010",
        delay_seconds=0.05,
    )
    conversion_service.schedule_outbound_ai_call(
        mobile="7742544602",
        full_name="Gopal Saini",
        callback_id=37,
        caller_reason="WEBSITE_CALLBACK_REQUEST",
        property_interest="OP-2026-00010 - Plot in Alwar",
        delay_seconds=0.05,
    )

    await asyncio.sleep(0.15)
    assert len(dispatched) == 1
    assert dispatched[0]["lead_id"] == "OB-2026-000055"
    assert dispatched[0]["callback_id"] == 37
    assert dispatched[0]["property_interest"] == "OP-2026-00010 - Plot in Alwar"
