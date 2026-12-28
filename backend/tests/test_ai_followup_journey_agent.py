import pytest
from datetime import datetime, timezone, timedelta
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.leads import Lead, LeadActivity, TblLead
from app.models.ai_agents import AIAgentConfig, CustomerConsent, AIAgentExecutionLog
from app.models.whatsapp import WhatsAppMessage
from app.services.ai.agents.followup_journey_agent import FollowupJourneyAgent
from app.services.ai.agents.whatsapp_agent import WhatsAppAgent
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from tests.ai_mocks import MockAIClientService


class _ConfirmedWhatsAppAgent:
    """Test double returning confirmed Meta WhatsApp Cloud API responses."""

    def __init__(self, response=None):
        self.calls = []
        self._response = response

    async def dispatch_outbound_message(self, mobile: str, text: str, lead_id=None):
        self.calls.append({"mobile": mobile, "text": text, "lead_id": lead_id})
        if self._response is not None:
            return dict(self._response)
        return {
            "status": "SUCCESS",
            "mode": "LIVE",
            "dispatched_live": True,
            "confirmed": True,
            "mock": False,
            "wamid": f"wamid.confirmed.{lead_id or mobile}.{len(self.calls)}",
            "text": text,
        }


class _ConfirmedGateway:
    """Gateway stub returning a real (non-mock) Meta Cloud API confirmation."""

    async def send_message_detailed(self, mobile: str, text: str, preview_url: bool = False):
        return {
            "ok": True,
            "mock": False,
            "wamid": f"wamid.HBgM.{mobile}.1",
            "status_code": 200,
            "response": {"messages": [{"id": f"wamid.HBgM.{mobile}.1"}]},
            "error": None,
        }


@pytest.mark.asyncio
async def test_post_visit_future_prospect_handled(db_session: AsyncSession):
    lead = Lead(
        lead_id="OB-2026-000007",
        full_name="Manish",
        mobile="9829099999",
        stage="SITE_VISIT_DONE",
        temperature="WARM",
    )
    db_session.add(lead)
    await db_session.commit()

    mock_ai = MockAIClientService()
    mock_ai.set_canned_response({
        "intent": "FUTURE_PROSPECT",
        "timeline_months": 3,
        "feedback_summary": "Liked property but planning purchase in 3 months",
        "scheduled_follow_up_days": 60,
    })

    agent = FollowupJourneyAgent(db_session, ai_client=mock_ai)
    res = await agent.process_post_visit_feedback(
        "OB-2026-000007", "SV-1", "Property acchi lagi lekin abhi 3 mahine baad lenge."
    )
    assert res["success"] is True
    assert res["intent"] == "FUTURE_PROSPECT"
    assert res["scheduled_follow_up_days"] >= 60

    await db_session.refresh(lead)
    assert lead.temperature == "FUTURE_PROSPECT"

    # Verify LeadActivity was created
    act_stmt = select(LeadActivity).where(
        LeadActivity.lead_id == "OB-2026-000007",
        LeadActivity.action_type == "POST_VISIT_FEEDBACK",
    )
    act = (await db_session.execute(act_stmt)).scalar_one_or_none()
    assert act is not None
    assert act.outcome == "FUTURE_PROSPECT"
    assert "3 months" in act.note
    assert act.follow_up_date is not None


@pytest.mark.asyncio
async def test_post_visit_interested_hot(db_session: AsyncSession):
    lead = Lead(
        lead_id="OB-2026-000008",
        full_name="Pooja Sharma",
        mobile="9829088888",
        stage="SITE_VISIT_DONE",
        temperature="WARM",
    )
    db_session.add(lead)
    await db_session.commit()

    mock_ai = MockAIClientService()
    mock_ai.set_canned_response({
        "intent": "INTERESTED",
        "timeline_months": 0,
        "feedback_summary": "Ready to book, liked the location and floor plan",
        "scheduled_follow_up_days": 2,
    })

    agent = FollowupJourneyAgent(db_session, ai_client=mock_ai)
    res = await agent.process_post_visit_feedback(
        "OB-2026-000008", "SV-2", "Location bohot acchi hai, booking token kab dena hai?"
    )
    assert res["success"] is True
    assert res["intent"] == "INTERESTED"

    await db_session.refresh(lead)
    assert lead.temperature == "HOT"

    act_stmt = select(LeadActivity).where(
        LeadActivity.lead_id == "OB-2026-000008",
        LeadActivity.action_type == "POST_VISIT_FEEDBACK",
    )
    act = (await db_session.execute(act_stmt)).scalar_one_or_none()
    assert act is not None
    assert act.outcome == "INTERESTED"


@pytest.mark.asyncio
async def test_post_visit_opt_out(db_session: AsyncSession):
    lead = Lead(
        lead_id="OB-2026-000009",
        full_name="Vikram Singh",
        mobile="9829077777",
        stage="SITE_VISIT_DONE",
    )
    consent = CustomerConsent(
        mobile="9829077777",
        channel="WHATSAPP",
        is_opted_in=True,
    )
    db_session.add_all([lead, consent])
    await db_session.commit()

    mock_ai = MockAIClientService()
    mock_ai.set_canned_response({
        "intent": "NOT_INTERESTED",
        "timeline_months": 0,
        "feedback_summary": "Customer explicitly requested STOP messaging and calls",
        "scheduled_follow_up_days": 0,
    })

    agent = FollowupJourneyAgent(db_session, ai_client=mock_ai)
    res = await agent.process_post_visit_feedback(
        "OB-2026-000009", "SV-3", "STOP calling me, I am not interested at all."
    )
    assert res["success"] is True
    assert res["intent"] == "NOT_INTERESTED"

    # Verify CustomerConsent updated to opted out
    guardrails = SafetyGuardrailsService(db_session)
    has_consent = await guardrails.verify_consent("9829077777", channel="WHATSAPP")
    assert has_consent is False


@pytest.mark.asyncio
async def test_evaluate_nurturing_step_lifecycle(db_session: AsyncSession):
    now = datetime.now(timezone.utc)
    leads_data = [
        ("OB-2026-000010", "Lead0", "9829000000", now, "DAY_0"),
        ("OB-2026-000011", "Lead1", "9829000001", now - timedelta(days=1), "DAY_1"),
        ("OB-2026-000012", "Lead3", "9829000002", now - timedelta(days=4), "DAY_3"),
        ("OB-2026-000013", "Lead7", "9829000003", now - timedelta(days=8), "DAY_7"),
        ("OB-2026-000014", "Lead15", "9829000004", now - timedelta(days=18), "DAY_15"),
        ("OB-2026-000015", "Lead30", "9829000005", now - timedelta(days=35), "DAY_30"),
    ]

    for lid, name, mobile, created, _ in leads_data:
        lead = Lead(
            lead_id=lid,
            full_name=name,
            mobile=mobile,
            stage="CONNECTED",
            preferred_city="Jaipur",
            created_at=created,
        )
        consent = CustomerConsent(
            mobile=mobile,
            channel="WHATSAPP",
            is_opted_in=True,
        )
        db_session.add_all([lead, consent])
    await db_session.commit()

    confirmed_wa = _ConfirmedWhatsAppAgent()
    agent = FollowupJourneyAgent(
        db_session,
        whatsapp_agent=confirmed_wa,
        allow_live_send=True,
    )

    for lid, _, _, _, expected_step in leads_data:
        res = await agent.evaluate_nurturing_step(lid)
        assert res["success"] is True, f"Failed for {lid}"
        assert res["sent"] is True, f"Expected confirmed send for {lid}"
        assert res["step"] == expected_step, f"Expected {expected_step} for {lid}, got {res['step']}"
        assert res["message"] is not None
        assert len(res["message"]) > 0
        assert res["mode"] == "LIVE"
        assert res.get("wamid")


@pytest.mark.asyncio
async def test_evaluate_nurturing_cooldown_within_24h(db_session: AsyncSession):
    now = datetime.now(timezone.utc)
    lead = Lead(
        lead_id="OB-2026-000016",
        full_name="Anjali",
        mobile="9829011112",
        stage="CONNECTED",
        created_at=now - timedelta(days=5),
    )
    consent = CustomerConsent(
        mobile="9829011112",
        channel="WHATSAPP",
        is_opted_in=True,
    )
    recent_activity = LeadActivity(
        lead_id="OB-2026-000016",
        action_type="FOLLOW_UP_NURTURE",
        outcome="SENT",
        note="Nurturing step Day 3 sent",
        created_at=now - timedelta(hours=6),
    )
    db_session.add_all([lead, consent, recent_activity])
    await db_session.commit()

    agent = FollowupJourneyAgent(db_session)
    res = await agent.evaluate_nurturing_step("OB-2026-000016")
    assert res["success"] is True
    assert res["action"] == "COOLDOWN_ACTIVE"


@pytest.mark.asyncio
async def test_evaluate_nurturing_skipped_terminal_stage(db_session: AsyncSession):
    terminal_stages = ["WON", "CLOSED_WON", "LOST", "CLOSED_LOST", "BOOKED", "JUNK", "DROPPED"]
    for i, stage in enumerate(terminal_stages):
        lid = f"OB-2026-00002{i}"
        mobile = f"982902222{i}"
        lead = Lead(
            lead_id=lid,
            full_name=f"Terminal {stage}",
            mobile=mobile,
            stage=stage,
        )
        consent = CustomerConsent(
            mobile=mobile,
            channel="WHATSAPP",
            is_opted_in=True,
        )
        db_session.add_all([lead, consent])
    await db_session.commit()

    agent = FollowupJourneyAgent(db_session)
    for i, stage in enumerate(terminal_stages):
        lid = f"OB-2026-00002{i}"
        res = await agent.evaluate_nurturing_step(lid)
        assert res["success"] is True
        assert res["action"] == "SKIPPED_TERMINAL_STAGE"


@pytest.mark.asyncio
async def test_evaluate_nurturing_no_consent(db_session: AsyncSession):
    lead = Lead(
        lead_id="OB-2026-000030",
        full_name="No Consent Lead",
        mobile="9829033330",
        stage="CONNECTED",
    )
    db_session.add(lead)
    await db_session.commit()

    agent = FollowupJourneyAgent(db_session)
    res = await agent.evaluate_nurturing_step("OB-2026-000030")
    assert res["success"] is False
    assert res["reason"] == "NO_CONSENT"


@pytest.mark.asyncio
async def test_shadow_mode_no_crm_mutation(db_session: AsyncSession):
    now = datetime.now(timezone.utc)
    lead = Lead(
        lead_id="OB-2026-000040",
        full_name="Shadow Test Lead",
        mobile="9829044440",
        stage="CONNECTED",
        temperature="WARM",
        created_at=now - timedelta(days=2),
    )
    consent = CustomerConsent(
        mobile="9829044440",
        channel="WHATSAPP",
        is_opted_in=True,
    )
    db_session.add_all([lead, consent])
    await db_session.commit()

    guardrails = SafetyGuardrailsService(db_session)
    await guardrails.set_agent_mode("followup_journey_agent", "SHADOW")

    mock_ai = MockAIClientService()
    mock_ai.set_canned_response({
        "intent": "FUTURE_PROSPECT",
        "timeline_months": 3,
        "feedback_summary": "Looking to buy after 3 months",
        "scheduled_follow_up_days": 60,
    })

    agent = FollowupJourneyAgent(db_session, guardrails=guardrails, ai_client=mock_ai)

    # 1. Test evaluate_nurturing_step in SHADOW mode
    eval_res = await agent.evaluate_nurturing_step("OB-2026-000040")
    assert eval_res["success"] is True
    assert eval_res["mode"] == "SHADOW"
    assert eval_res["step"] == "DAY_1"

    # Verify no LeadActivity created for nurture
    act_stmt = select(LeadActivity).where(
        LeadActivity.lead_id == "OB-2026-000040",
        LeadActivity.action_type == "FOLLOW_UP_NURTURE",
    )
    assert (await db_session.execute(act_stmt)).scalar_one_or_none() is None

    # 2. Test process_post_visit_feedback in SHADOW mode
    fb_res = await agent.process_post_visit_feedback(
        "OB-2026-000040", "SV-10", "3 mahine baad lenge"
    )
    assert fb_res["success"] is True
    assert fb_res["mode"] == "SHADOW"
    assert fb_res["intent"] == "FUTURE_PROSPECT"

    # Verify lead.temperature was NOT mutated in database
    await db_session.refresh(lead)
    assert lead.temperature == "WARM"

    # Verify audit log in AIAgentExecutionLog
    log_stmt = select(AIAgentExecutionLog).where(
        AIAgentExecutionLog.agent_name == "followup_journey_agent",
        AIAgentExecutionLog.lead_id == "OB-2026-000040",
        AIAgentExecutionLog.status == "SHADOW_LOGGED",
    )
    logs = (await db_session.execute(log_stmt)).scalars().all()
    assert len(logs) >= 2


@pytest.mark.asyncio
async def test_disabled_mode_rejected(db_session: AsyncSession):
    lead = Lead(
        lead_id="OB-2026-000050",
        full_name="Disabled Test Lead",
        mobile="9829055550",
        stage="CONNECTED",
    )
    db_session.add(lead)
    await db_session.commit()

    guardrails = SafetyGuardrailsService(db_session)
    await guardrails.set_agent_mode("followup_journey_agent", "DISABLED")

    agent = FollowupJourneyAgent(db_session, guardrails=guardrails)

    res1 = await agent.evaluate_nurturing_step("OB-2026-000050")
    assert res1["success"] is False
    assert res1["reason"] == "AGENT_DISABLED"

    res2 = await agent.process_post_visit_feedback("OB-2026-000050", "SV-50", "Some feedback")
    assert res2["success"] is False
    assert res2["reason"] == "AGENT_DISABLED"


@pytest.mark.asyncio
async def test_lead_not_found(db_session: AsyncSession):
    agent = FollowupJourneyAgent(db_session)
    res1 = await agent.evaluate_nurturing_step("OB-NON-EXISTENT")
    assert res1["success"] is False
    assert res1["reason"] == "LEAD_NOT_FOUND"

    res2 = await agent.process_post_visit_feedback("OB-NON-EXISTENT", "SV-0", "Feedback")
    assert res2["success"] is False
    assert res2["reason"] == "LEAD_NOT_FOUND"


@pytest.mark.asyncio
async def test_live_send_disabled_by_default_never_marks_sent(db_session: AsyncSession):
    """Real sending must stay off by default until approved, and never mark SENT."""
    now = datetime.now(timezone.utc)
    lead = Lead(
        lead_id="OB-2026-000010",
        full_name="Test Buyer",
        mobile="9829066610",
        stage="CONNECTED",
        created_at=now - timedelta(days=3),
    )
    consent = CustomerConsent(mobile="9829066610", channel="WHATSAPP", is_opted_in=True)
    cfg = AIAgentConfig(agent_name="followup_journey_agent", display_name="Followup", mode="LIVE")
    db_session.add_all([lead, consent, cfg])
    await db_session.commit()

    wa = _ConfirmedWhatsAppAgent()
    agent = FollowupJourneyAgent(db_session, whatsapp_agent=wa)
    res = await agent.evaluate_nurturing_step("OB-2026-000010")

    assert res["success"] is True
    assert res["mode"] == "SHADOW"
    assert res["sent"] is False
    assert res["reason"] == "LIVE_SEND_DISABLED"
    assert len(wa.calls) == 0

    act = (
        await db_session.execute(
            select(LeadActivity).where(
                LeadActivity.lead_id == "OB-2026-000010",
                LeadActivity.action_type == "FOLLOW_UP_NURTURE",
            )
        )
    ).scalar_one_or_none()
    assert act is None


@pytest.mark.asyncio
async def test_unconfirmed_whatsapp_never_marks_sent(db_session: AsyncSession):
    """If WhatsApp dispatcher is missing, fails, returns mock, or is in SHADOW, never mark SENT."""
    now = datetime.now(timezone.utc)
    scenarios = [
        ("OB-2026-000043", "9829066643", None),
        (
            "OB-2026-000044",
            "9829066644",
            _ConfirmedWhatsAppAgent({"status": "DELIVERY_FAILED", "mode": "LIVE", "dispatched_live": False, "confirmed": False, "wamid": None}),
        ),
        (
            "OB-2026-000045",
            "9829066645",
            _ConfirmedWhatsAppAgent({"status": "SUCCESS", "mode": "LIVE", "dispatched_live": True, "confirmed": False, "mock": True, "wamid": "wamid.mock.1"}),
        ),
        (
            "OB-2026-000046",
            "9829066646",
            _ConfirmedWhatsAppAgent({"status": "SUCCESS", "mode": "SHADOW", "dispatched_live": False}),
        ),
    ]
    cfg = AIAgentConfig(agent_name="followup_journey_agent", display_name="Followup", mode="LIVE")
    db_session.add(cfg)
    for lid, mobile, _ in scenarios:
        db_session.add(Lead(lead_id=lid, full_name="Buyer", mobile=mobile, stage="CONNECTED", created_at=now - timedelta(days=3)))
        db_session.add(CustomerConsent(mobile=mobile, channel="WHATSAPP", is_opted_in=True))
    await db_session.commit()

    for lid, _, wa in scenarios:
        agent = FollowupJourneyAgent(db_session, whatsapp_agent=wa, allow_live_send=True)
        res = await agent.evaluate_nurturing_step(lid)
        assert res["sent"] is False, f"Should not mark sent for {lid}: {res}"

        act = (
            await db_session.execute(
                select(LeadActivity).where(
                    LeadActivity.lead_id == lid,
                    LeadActivity.action_type == "FOLLOW_UP_NURTURE",
                    LeadActivity.outcome == "SENT",
                )
            )
        ).scalar_one_or_none()
        assert act is None, f"LeadActivity SENT must not exist for unconfirmed {lid}"


@pytest.mark.asyncio
async def test_confirmed_whatsapp_marks_sent_and_writes_whatsapp_log(db_session: AsyncSession):
    """Only after Meta WhatsApp Cloud API confirms with real wamid: mark SENT & record tbl_whatsapp_messages."""
    now = datetime.now(timezone.utc)
    lead = Lead(
        lead_id="OB-2026-000099",
        full_name="Confirmed Buyer",
        mobile="9829099991",
        stage="CONNECTED",
        created_at=now - timedelta(days=3),
    )
    consent = CustomerConsent(mobile="9829099991", channel="WHATSAPP", is_opted_in=True)
    db_session.add_all([
        lead,
        consent,
        AIAgentConfig(agent_name="followup_journey_agent", display_name="Followup", mode="LIVE"),
        AIAgentConfig(agent_name="whatsapp_agent", display_name="WhatsApp", mode="LIVE"),
    ])
    await db_session.commit()

    wa_agent = WhatsAppAgent(db_session, gateway=_ConfirmedGateway())
    agent = FollowupJourneyAgent(db_session, whatsapp_agent=wa_agent, allow_live_send=True)
    res = await agent.evaluate_nurturing_step("OB-2026-000099")

    assert res["success"] is True
    assert res["sent"] is True
    assert res["wamid"] == "wamid.HBgM.9829099991.1"

    act = (
        await db_session.execute(
            select(LeadActivity).where(
                LeadActivity.lead_id == "OB-2026-000099",
                LeadActivity.action_type == "FOLLOW_UP_NURTURE",
            )
        )
    ).scalar_one_or_none()
    assert act is not None
    assert act.outcome == "SENT"
    assert "wamid.HBgM.9829099991.1" in (act.note or "")

    wa_log = (
        await db_session.execute(
            select(WhatsAppMessage).where(WhatsAppMessage.lead_id == "OB-2026-000099")
        )
    ).scalar_one_or_none()
    assert wa_log is not None
    assert wa_log.direction == "OUTBOUND"
    assert wa_log.status == "sent"
    assert wa_log.wamid == "wamid.HBgM.9829099991.1"


@pytest.mark.asyncio
async def test_evaluate_nurturing_skips_disqualified_leads(db_session: AsyncSession):
    """Disqualified leads (modern stage DISQUALIFIED/CONVERTED or legacy tbl_leads.lead_status=2) must be skipped."""
    now = datetime.now(timezone.utc)
    lead_disq = Lead(lead_id="OB-2026-000071", full_name="Disq Stage", mobile="9829077701", stage="DISQUALIFIED", created_at=now - timedelta(days=3))
    lead_conv = Lead(lead_id="OB-2026-000072", full_name="Conv Stage", mobile="9829077702", stage="CONVERTED", created_at=now - timedelta(days=3))
    lead_tbl_disq = Lead(lead_id="OB-2026-000073", full_name="Legacy Disq", mobile="9829077703", stage="CONNECTED", created_at=now - timedelta(days=3))
    tbl_disq = TblLead(lead_unique_id="OB-2026-000073", contact_name="Legacy Disq", mobile="9829077703", lead_status=2, disqualified_reason=2)

    db_session.add_all([
        lead_disq,
        lead_conv,
        lead_tbl_disq,
        tbl_disq,
        CustomerConsent(mobile="9829077701", channel="WHATSAPP", is_opted_in=True),
        CustomerConsent(mobile="9829077702", channel="WHATSAPP", is_opted_in=True),
        CustomerConsent(mobile="9829077703", channel="WHATSAPP", is_opted_in=True),
    ])
    await db_session.commit()

    wa = _ConfirmedWhatsAppAgent()
    agent = FollowupJourneyAgent(db_session, whatsapp_agent=wa, allow_live_send=True)
    for lid in ("OB-2026-000071", "OB-2026-000072", "OB-2026-000073"):
        res = await agent.evaluate_nurturing_step(lid)
        assert res["success"] is True
        assert res["action"] == "SKIPPED_TERMINAL_STAGE", f"Expected terminal skip for {lid}, got {res}"
    assert len(wa.calls) == 0


@pytest.mark.asyncio
async def test_evaluate_nurturing_skips_dnd_leads(db_session: AsyncSession):
    """DND leads (VOICE/WHATSAPP opt-out, DND stage/temperature/lost_reason) must be skipped."""
    now = datetime.now(timezone.utc)
    # 1. VOICE opted out even though WHATSAPP is opted in
    lead_voice_dnd = Lead(lead_id="OB-2026-000081", full_name="Voice DND", mobile="9829088801", stage="CONNECTED", created_at=now - timedelta(days=3))
    # 2. WHATSAPP explicitly opted out
    lead_wa_dnd = Lead(lead_id="OB-2026-000082", full_name="WA DND", mobile="9829088802", stage="CONNECTED", created_at=now - timedelta(days=3))
    # 3. Lead stage or temperature or lost_reason marked DND
    lead_stage_dnd = Lead(lead_id="OB-2026-000083", full_name="Stage DND", mobile="9829088803", stage="DND", created_at=now - timedelta(days=3))
    lead_reason_dnd = Lead(lead_id="OB-2026-000084", full_name="Reason DND", mobile="9829088804", stage="CONNECTED", lost_reason="Customer on DND list", created_at=now - timedelta(days=3))

    db_session.add_all([
        lead_voice_dnd,
        lead_wa_dnd,
        lead_stage_dnd,
        lead_reason_dnd,
        CustomerConsent(mobile="9829088801", channel="WHATSAPP", is_opted_in=True),
        CustomerConsent(mobile="9829088801", channel="VOICE", is_opted_in=False, opt_out_reason="DND"),
        CustomerConsent(mobile="9829088802", channel="WHATSAPP", is_opted_in=False, opt_out_reason="STOP"),
        CustomerConsent(mobile="9829088803", channel="WHATSAPP", is_opted_in=True),
        CustomerConsent(mobile="9829088804", channel="WHATSAPP", is_opted_in=True),
    ])
    await db_session.commit()

    wa = _ConfirmedWhatsAppAgent()
    agent = FollowupJourneyAgent(db_session, whatsapp_agent=wa, allow_live_send=True)
    for lid in ("OB-2026-000081", "OB-2026-000082", "OB-2026-000083", "OB-2026-000084"):
        res = await agent.evaluate_nurturing_step(lid)
        assert res["success"] is True
        assert res["action"] == "SKIPPED_DND", f"Expected SKIPPED_DND for {lid}, got {res}"
    assert len(wa.calls) == 0
