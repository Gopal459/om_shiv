"""Tests for the Isolated OmniDimension AI Voice Calling Service & Env Engine Switch."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.main import app
from app.models.ai_agents import CustomerConsent
from app.models.identity import Department, Employee, Role
from app.models.opportunities import TblOpportunity
from app.models.voice_calls import VoiceCallLog
from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.callback_service import callback_service
from app.services.dograh_voice.config import get_active_voice_engine
from app.services.identity_seed import seed_departments_and_roles
from app.services.omnidim_voice.client import OmniDimVoiceClient, format_omnidim_transcript
from app.services.omnidim_voice.config import OmniDimVoiceConfig, get_omnidim_voice_config
from app.services.omnidim_voice.orchestrator import OmniDimCallOrchestrator


async def _seed_admin(db: AsyncSession) -> Employee:
    await seed_departments_and_roles(db)
    role = (await db.execute(select(Role).where(Role.code == "SUPER_ADMIN"))).scalar_one()
    dept = (await db.execute(select(Department).where(Department.id == role.department_id))).scalar_one()
    emp = Employee(
        employee_id="EMP-OMNIDIM-ADMIN",
        name="OmniDim Admin",
        username="omnidim_admin",
        email="omnidim_admin@propira.test",
        mobile="919000066666",
        department_id=dept.id,
        role_id=role.id,
        is_active=True,
    )
    db.add(emp)
    await db.commit()
    await db.refresh(emp)
    return emp


def test_omnidim_config_recording_url_and_engine_switch(monkeypatch):
    monkeypatch.setenv("VOICE_CALL_ENGINE", "omnidim")
    assert get_active_voice_engine() == "omnidim"
    assert get_active_voice_engine("dograh") == "dograh"
    assert get_active_voice_engine("sarvam") == "sarvam"

    monkeypatch.setenv("OMNIDIM_API_BASE_URL", "https://backend.omnidim.io/api/v1/")
    monkeypatch.setenv("OMNIDIM_API_KEY", "test_key_123")
    monkeypatch.setenv("OMNIDIM_AGENT_ID", "297956")
    monkeypatch.setenv("OMNIDIM_OUTBOUND_AGENT_ID", "298369")
    cfg = get_omnidim_voice_config()
    assert cfg.is_configured is True
    assert cfg.agent_id == "297956"
    assert cfg.outbound_agent_id == "298369"
    assert cfg.effective_outbound_agent_id == "298369"
    assert cfg.dispatch_url == "https://backend.omnidim.io/api/v1/calls/dispatch"
    assert (
        cfg.resolve_recording_url("/api/v1/recording/14328328?token=abc")
        == "https://backend.omnidim.io/api/v1/recording/14328328?token=abc"
    )
    assert (
        cfg.resolve_recording_url("https://cdn.omnidim.io/r.mp3")
        == "https://cdn.omnidim.io/r.mp3"
    )


def test_format_omnidim_transcript_interactions_and_fallback():
    payload = {
        "call_report": {
            "interactions": [
                {"sequence": 1, "user_query": False, "bot_response": "Namaste!"},
                {"sequence": 2, "user_query": "Mujhe 2BHK flat chahiye.", "bot_response": "Budget kya hai?"},
            ]
        }
    }
    txt = format_omnidim_transcript(payload)
    assert "AI Agent: Namaste!" in txt
    assert "Customer: Mujhe 2BHK flat chahiye." in txt
    assert "AI Agent: Budget kya hai?" in txt

    assert format_omnidim_transcript({"call_conversation": "Direct transcript"}) == "Direct transcript"


@pytest.mark.asyncio
async def test_omnidim_client_live_http_contract(monkeypatch):
    cfg = OmniDimVoiceConfig(
        api_base_url="https://backend.omnidim.io/api/v1",
        api_key="omnidim_live_secret",
        agent_id="297956",
        from_number_id="5544",
        exotel_ws_url="wss://live.omnidim.io/media_exotel_community",
        webhook_secret="",
    )
    captured = {}

    class _FakeResp:
        status_code = 200
        text = '{"call_id": 14329999, "status": "dispatched"}'

        def json(self):
            return {"call_id": 14329999, "status": "dispatched"}

    class _FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["headers"] = headers
            captured["json"] = json
            return _FakeResp()

    monkeypatch.setattr("app.services.omnidim_voice.client.httpx.AsyncClient", _FakeAsyncClient)

    client = OmniDimVoiceClient(config=cfg, mock=False)
    res = await client.dispatch_outbound_call(
        to_mobile="7742544602",
        call_context={"customer_name": "Gopal Saini", "lead_id": "OB-2026-000055"},
        metadata={"lead_id": "OB-2026-000055"},
    )
    assert res["success"] is True
    assert res["call_sid"] == "14329999"
    assert res["status"] == "QUEUED"
    assert res["provider"] == "omnidim"
    assert captured["url"] == "https://backend.omnidim.io/api/v1/calls/dispatch"
    assert captured["headers"]["Authorization"] == "Bearer omnidim_live_secret"
    assert captured["json"]["agent_id"] == 297956
    assert captured["json"]["from_number_id"] == 5544
    assert captured["json"]["to_number"] == "+917742544602"
    assert captured["json"]["call_context"]["customer_name"] == "Gopal Saini"


@pytest.mark.asyncio
async def test_voice_calling_agent_routes_to_omnidim_when_env_switched(
    db_session: AsyncSession, monkeypatch
):
    await _seed_admin(db_session)
    guardrails = SafetyGuardrailsService(db_session)
    await guardrails.set_agent_mode("voice_calling_agent", "LIVE")
    await guardrails.register_consent("7742544602", channel="VOICE", is_opted_in=True, source="WEBSITE")

    monkeypatch.setenv("VOICE_CALL_ENGINE", "omnidim")
    monkeypatch.setenv("OMNIDIM_AGENT_ID", "297956")
    monkeypatch.setenv("OMNIDIM_OUTBOUND_AGENT_ID", "298369")

    cb = await callback_service.create_callback(
        db_session,
        name="Gopal Saini",
        mobile_number="7742544602",
        phone_code="+91",
        message="Interested in Alwar Plot",
    )

    ist = timezone(timedelta(hours=5, minutes=30))
    daytime = datetime(2026, 12, 27, 14, 0, tzinfo=ist)
    agent = VoiceCallingAgent(db_session, guardrails=guardrails)
    res = await agent.trigger_outbound_call(
        mobile="7742544602",
        lead_name="Gopal Saini",
        callback_id=cb.callback_id,
        caller_reason="WEBSITE_CALLBACK_REQUEST",
        property_interest="Alwar Plot",
        check_time=daytime,
    )

    assert res["status"] == "SUCCESS"
    assert res["engine"] == "omnidim"
    assert res["call_dispatched"] is True
    assert res["call_details"]["provider"] == "omnidim"
    assert res["call_details"]["agent_id"] == "298369"
    assert res["call_details"]["call_sid"].startswith("mock-omnidim-")

    log_row = (
        await db_session.execute(
            select(VoiceCallLog).where(VoiceCallLog.callback_id == cb.callback_id)
        )
    ).scalar_one()
    assert log_row.provider == "omnidim"
    assert log_row.ai_profile == "omnidim"
    assert log_row.llm_provider == "omnidim"
    assert log_row.status == "QUEUED"


@pytest.mark.asyncio
async def test_omnidim_webhook_converts_hot_callback_and_updates_voice_log(db_session: AsyncSession):
    await _seed_admin(db_session)
    cb = await callback_service.create_callback(
        db_session,
        name="Rajesh Gupta",
        mobile_number="9829033445",
        phone_code="+91",
        message="Looking for 2BHK Flat",
    )

    db_session.add(
        VoiceCallLog(
            call_sid="14328999",
            direction="OUTBOUND",
            source_type="CALLBACK",
            callback_id=cb.callback_id,
            customer_name="Rajesh Gupta",
            mobile="9829033445",
            status="QUEUED",
            provider="omnidim",
            ai_profile="omnidim",
            llm_provider="omnidim",
        )
    )
    await db_session.commit()

    orchestrator = OmniDimCallOrchestrator(db=db_session)
    result = await orchestrator.process_webhook_payload(
        {
            "call_id": 14328999,
            "bot_id": 297956,
            "phone_number": "+919829033445",
            "call_status": "completed",
            "call_duration_in_seconds": 92,
            "recording_url": "/api/v1/recording/14328999?token=xyz",
            "call_report": {
                "summary": "Interested in 2BHK flat on Neemrana Road",
                "extracted_variables": {"name": "Rajesh Gupta", "locality": "Neemrana Road"},
                "interactions": [
                    {"sequence": 1, "user_query": False, "bot_response": "Namaste Rajesh ji!"},
                    {
                        "sequence": 2,
                        "user_query": "Mujhe Neemrana Road par 2BHK flat kharidna hai, budget 50 lakh hai. Kal site visit karwa dijiye.",
                        "bot_response": "Ji bilkul, main note kar rahi hoon.",
                    },
                ],
            },
        }
    )

    assert result["success"] is True
    assert result["provider"] == "omnidim"
    assert result["recording_url"] == "https://backend.omnidim.io/api/v1/recording/14328999?token=xyz"
    assert result["conversion"]["tier"] == "HOT"
    assert result["conversion"]["opportunity_code"].startswith("OPP-")

    log_row = (
        await db_session.execute(select(VoiceCallLog).where(VoiceCallLog.call_sid == "14328999"))
    ).scalar_one()
    assert log_row.status == "COMPLETED"
    assert log_row.duration_seconds == 92
    assert log_row.lead_tier == "HOT"
    assert log_row.opportunity_code.startswith("OPP-")

    opp = (
        await db_session.execute(
            select(TblOpportunity).where(TblOpportunity.opportunity_code == log_row.opportunity_code)
        )
    ).scalar_one()
    assert opp.bhk == 2


@pytest.mark.asyncio
async def test_omnidim_webhook_opt_out_records_voice_consent(db_session: AsyncSession):
    await _seed_admin(db_session)
    orchestrator = OmniDimCallOrchestrator(db=db_session)
    res = await orchestrator.process_webhook_payload(
        {
            "call_id": 14329000,
            "phone_number": "+919829077889",
            "call_duration_in_seconds": 14,
            "call_report": {
                "full_conversation": "Customer: Please band karo, mat call karna.",
            },
        }
    )
    assert res["opted_out"] is True
    consent = (
        await db_session.execute(
            select(CustomerConsent).where(
                CustomerConsent.mobile == "+919829077889",
                CustomerConsent.channel == "VOICE",
            )
        )
    ).scalar_one()
    assert consent.is_opted_in is False


def test_omnidim_health_webhook_guard_and_exotel_bridge(monkeypatch):
    monkeypatch.setenv("VOICE_CALL_ENGINE", "omnidim")
    monkeypatch.setenv("OMNIDIM_AGENT_ID", "297956")
    monkeypatch.setenv("OMNIDIM_OUTBOUND_AGENT_ID", "298369")
    monkeypatch.setenv("OMNIDIM_WEBHOOK_SECRET", "omnidim-secret-123")
    monkeypatch.setenv("OMNIDIM_EXOTEL_WS_URL", "wss://live.omnidim.io/media_exotel_community")

    client = TestClient(app)

    h = client.get("/v1/omnidim-voice/health")
    assert h.status_code == 200
    body = h.json()
    assert body["service"] == "omnidim-voice-agent"
    assert body["active_engine"] == "omnidim"
    assert body["is_active_engine"] is True
    assert body["agent_id"] == "297956"
    assert body["inbound_agent_id"] == "297956"
    assert body["outbound_agent_id"] == "298369"

    # Dynamic Exotel inbound endpoint returns OmniDim WS URL
    inb = client.get("/v1/voice/exotel/inbound?CallSid=abc&From=07742544602&To=01414946113")
    assert inb.status_code == 200
    assert inb.json() == {"url": "wss://live.omnidim.io/media_exotel_community"}

    # Missing/wrong webhook secret -> 403
    assert client.post("/v1/omnidim-voice/webhook", json={"call_id": 1}).status_code == 403
    assert (
        client.post(
            "/v1/omnidim-voice/webhook",
            headers={"X-OmniDim-Webhook-Secret": "wrong"},
            json={"call_id": 1},
        ).status_code
        == 403
    )

    # Transparent Exotel WS bridge to OmniDim
    forwarded = []

    class _FakeOmniWS:
        def __init__(self):
            self._replies = [json.dumps({"event": "media", "stream_sid": "s2", "media": {"payload": "BBBB"}})]

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def send(self, msg):
            forwarded.append(json.loads(msg))

        def __aiter__(self):
            return self

        async def __anext__(self):
            if self._replies:
                return self._replies.pop(0)
            raise StopAsyncIteration

    monkeypatch.setattr(
        "app.services.omnidim_voice.ws_bridge.websockets.connect",
        lambda *args, **kwargs: _FakeOmniWS(),
    )

    with client.websocket_connect("/v1/voice/ws/exotel") as ws:
        ws.send_text(json.dumps({"event": "connected"}))
        ws.send_text(
            json.dumps(
                {
                    "event": "start",
                    "stream_sid": "s2",
                    "start": {"call_sid": "exo-omni-001", "from": "07742544602"},
                }
            )
        )
        reply = json.loads(ws.receive_text())
        assert reply["media"]["payload"] == "BBBB"

    assert [f["event"] for f in forwarded[:2]] == ["connected", "start"]


@pytest.mark.asyncio
async def test_omnidim_real_inbound_payload_matches_exotel_call_sid_and_ignores_na_name(
    db_session: AsyncSession,
):
    await _seed_admin(db_session)
    # Seed INBOUND log created by Exotel WS bridge with Exotel call_sid
    db_session.add(
        VoiceCallLog(
            call_sid="b756aa9106c71d1ef972cf08aa951acr",
            direction="INBOUND",
            source_type="INBOUND_CALL",
            mobile="+918949634719",
            status="COMPLETED",
            provider="omnidim",
            ai_profile="omnidim",
            llm_provider="omnidim",
        )
    )
    await db_session.commit()

    orchestrator = OmniDimCallOrchestrator(db=db_session)
    res = await orchestrator.process_webhook_payload(
        {
            "call_id": 14412622,
            "call_sid": "b756aa9106c71d1ef972cf08aa951acr",
            "bot_id": 297956,
            "phone_number": "+918949634719",
            "call_direction": "inbound",
            "to_number": "+911414946113",
            "call_request_id": False,
            "from_number": "+918949634719",
            "call_duration": 130,
            "call_status": "completed",
            "recording_url": "https://omnidim.io/api/v1/recording/14412622?token=abc",
            "call_report": {
                "summary": "User wants to buy a plot in Lajpat Nagar, Alwar around 100 lakh.",
                "extracted_variables": {
                    "enquiry_category": "buy",
                    "requirements_or_listing_details": "Plot, budget around 100 lakh",
                    "preferred_area": "Lajpat Nagar, Alwar",
                    "caller_name": "NA",
                    "phone_number": "NA",
                },
                "interactions": [
                    {"sequence": 1, "user_query": "", "bot_response": "Namaste, Priya bol rahi hoon."},
                    {"sequence": 2, "user_query": "Mujhe Lajpat Nagar Alwar mein plot kharidna hai, budget 100 lakh hai.", "bot_response": "Ji bilkul."},
                ],
            },
        }
    )

    assert res["success"] is True
    assert res["call_sid"] == "b756aa9106c71d1ef972cf08aa951acr"
    assert res["duration_seconds"] == 130
    assert res["lead_id"] is not None

    # Verify it updated the SAME VoiceCallLog row (no duplicate row created)
    rows = (await db_session.execute(select(VoiceCallLog))).scalars().all()
    assert len(rows) == 1
    assert rows[0].duration_seconds == 130
    assert rows[0].recording_url == "https://omnidim.io/api/v1/recording/14412622?token=abc"
    assert rows[0].customer_name is None
    assert "Lajpat Nagar" in (rows[0].transcript or "")


@pytest.mark.asyncio
async def test_omnidim_webhook_call_result_dnd_and_voicemail_status(db_session: AsyncSession):
    await _seed_admin(db_session)
    orchestrator = OmniDimCallOrchestrator(db=db_session)

    dnd_res = await orchestrator.process_webhook_payload(
        {
            "call_id": 14419901,
            "bot_id": 298369,
            "phone_number": "+919829088990",
            "call_status": "completed",
            "call_duration_in_seconds": 18,
            "call_report": {
                "extracted_variables": {"call_result": "dnd"},
                "full_conversation": "Customer: कृपया दोबारा कॉल मत कीजिए।",
            },
        }
    )
    assert dnd_res["opted_out"] is True
    consent = (
        await db_session.execute(
            select(CustomerConsent).where(
                CustomerConsent.mobile == "+919829088990",
                CustomerConsent.channel == "VOICE",
            )
        )
    ).scalar_one()
    assert consent.is_opted_in is False

    vm_res = await orchestrator.process_webhook_payload(
        {
            "call_id": 14419902,
            "bot_id": 298369,
            "phone_number": "+919829088991",
            "call_status": "voicemail_detected",
            "call_duration_in_seconds": 5,
            "call_report": {"summary": "Reached voicemail"},
        }
    )
    assert vm_res["status"] == "FAILED"


@pytest.mark.asyncio
async def test_outbound_call_resolves_property_code_to_spoken_villa_location_price(
    db_session: AsyncSession, monkeypatch
):
    from app.models.properties import TblProperty
    from app.services.sarvam_voice.crm_tools import resolve_spoken_property_details
    from app.services.sarvam_voice.prompts import build_opening_greeting

    await _seed_admin(db_session)
    guardrails = SafetyGuardrailsService(db_session)
    await guardrails.set_agent_mode("voice_calling_agent", "LIVE")
    await guardrails.register_consent("9829055441", channel="VOICE", is_opted_in=True, source="WEBSITE")
    await guardrails.register_consent("9829055442", channel="VOICE", is_opted_in=True, source="WEBSITE")

    villa = TblProperty(
        propertyid_no="OP-2026-00777",
        property_type=2,  # Sale
        looking_type=1,  # Residential
        looking_subcat_type=2,  # House / Villa
        noof_bhk=3,
        sublocality_address="Lajpat Nagar",
        area="180",
        area_unit=2,  # Gaj
        expected_price=8500000,
        is_active=1,
        verified_status=1,
    )
    rent_flat = TblProperty(
        propertyid_no="OP-2026-00778",
        property_type=1,  # Rent
        looking_type=1,
        looking_subcat_type=1,  # Flat
        noof_bhk=2,
        sublocality_address="Scheme 2",
        area="1100",
        area_unit=1,
        expected_price=12000,
        is_active=1,
        verified_status=1,
    )
    db_session.add_all([villa, rent_flat])
    await db_session.commit()

    # 1. Direct resolver checks
    v_det = await resolve_spoken_property_details(db_session, property_code="OP-2026-00777")
    assert "OP-2026-00777" not in v_det["summary"]
    assert "Lajpat Nagar, Alwar" in v_det["summary"]
    assert "3 BHK" in v_det["summary"]
    assert "Villa" in v_det["summary"]
    assert "85 Lakh" in v_det["summary"]

    r_det = await resolve_spoken_property_details(db_session, property_code="OP-2026-00778")
    assert "OP-2026-00778" not in r_det["summary"]
    assert "Scheme 2, Alwar" in r_det["summary"]
    assert "2 BHK Flat" in r_det["summary"]
    assert "rent 12 Hazaar" in r_det["summary"]

    # 2. Unknown raw property code must NEVER be spoken in opening greeting
    fallback_greet = build_opening_greeting(lead_name="Amit", property_interest="OP-2026-99999")
    assert "OP-2026-99999" not in fallback_greet
    assert "Propira par property inquiry" in fallback_greet

    # 3. OmniDim outbound call receives spoken Villa/Location/Price instead of raw OP code
    monkeypatch.setenv("VOICE_CALL_ENGINE", "omnidim")
    monkeypatch.setenv("OMNIDIM_OUTBOUND_AGENT_ID", "298369")
    ist = timezone(timedelta(hours=5, minutes=30))
    daytime = datetime(2026, 12, 27, 14, 0, tzinfo=ist)

    agent = VoiceCallingAgent(db_session, guardrails=guardrails)
    omni_res = await agent.trigger_outbound_call(
        mobile="9829055441",
        lead_name="Amit Sharma",
        caller_reason="WEBSITE_LEAD_INTAKE",
        property_interest="OP-2026-00777",
        check_time=daytime,
    )
    ctx = omni_res["call_details"]["call_context"]
    assert "OP-2026-00777" not in ctx["property_interest"]
    assert "Lajpat Nagar, Alwar" in ctx["property_interest"]
    assert "Villa" in ctx["property_interest"]
    assert "85 Lakh" in ctx["property_interest"]
    assert ctx["property_location"] == "Lajpat Nagar, Alwar"
    assert ctx["property_price"] == "price 85 Lakh"

    # 4. Sarvam outbound call greeting speaks Villa/Location/Price instead of raw OP code
    monkeypatch.setenv("VOICE_CALL_ENGINE", "sarvam")
    sarvam_res = await agent.trigger_outbound_call(
        mobile="9829055442",
        lead_name="Amit Sharma",
        caller_reason="WEBSITE_LEAD_INTAKE",
        property_interest="OP-2026-00777",
        check_time=daytime,
    )
    greeting = sarvam_res["call_details"]["opening_greeting"]
    assert "OP-2026-00777" not in greeting
    assert "Lajpat Nagar, Alwar" in greeting
    assert "Villa" in greeting
    assert "85 Lakh" in greeting


@pytest.mark.asyncio
async def test_admin_created_and_bulk_imported_leads_never_get_ai_calls(
    db_session: AsyncSession, monkeypatch
):
    from app.models.leads import Lead, TblLead

    await _seed_admin(db_session)
    guardrails = SafetyGuardrailsService(db_session)
    await guardrails.set_agent_mode("voice_calling_agent", "LIVE")

    # Even when VOICE consent already exists, admin-created leads must be blocked
    for mobile in ("9829091111", "9829092222", "9829093333"):
        await guardrails.register_consent(mobile, channel="VOICE", is_opted_in=True, source="WEBSITE")

    admin_lead = Lead(
        lead_id="OB-2026-091111",
        full_name="Manual Admin Lead",
        mobile="9829091111",
        source="SOURCE_1",
        source_channel="ADMIN",
        stage="NEW",
    )
    bulk_lead = Lead(
        lead_id="OB-2026-092222",
        full_name="Bulk Imported Lead",
        mobile="9829092222",
        source="BULK_IMPORT",
        source_channel="ADMIN",
        stage="NEW",
    )
    legacy_admin_lead = Lead(
        lead_id="OB-2026-093333",
        full_name="Legacy Admin Lead",
        mobile="9829093333",
        source="MANUAL",
        stage="NEW",
    )
    legacy_tbl = TblLead(
        lead_unique_id="OB-2026-093333",
        contact_name="Legacy Admin Lead",
        mobile="919829093333",
        create_by="EMP-OMNIDIM-ADMIN",
    )
    db_session.add_all([admin_lead, bulk_lead, legacy_admin_lead, legacy_tbl])
    await db_session.commit()

    monkeypatch.setenv("VOICE_CALL_ENGINE", "omnidim")
    ist = timezone(timedelta(hours=5, minutes=30))
    daytime = datetime(2026, 12, 29, 14, 0, tzinfo=ist)
    agent = VoiceCallingAgent(db_session, guardrails=guardrails)

    for lid in ("OB-2026-091111", "OB-2026-092222", "OB-2026-093333"):
        res = await agent.trigger_outbound_call(lead_id=lid, check_time=daytime)
        assert res["status"] == "BLOCKED_ADMIN_LEAD"
        assert res["call_dispatched"] is False
