"""Tests for the Isolated Dograh AI Voice Calling Service & Env Engine Switch."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.main import app
from app.models.ai_agents import CustomerConsent
from app.models.callbacks import TblCallback
from app.models.identity import Department, Employee, Role
from app.models.opportunities import TblOpportunity
from app.models.voice_calls import VoiceCallLog
from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.callback_service import callback_service
from app.services.dograh_voice.client import (
    DograhVoiceClient,
    format_transcript_value,
    normalize_e164_indian_mobile,
)
from app.services.dograh_voice.config import (
    DograhVoiceConfig,
    get_active_voice_engine,
    get_dograh_voice_config,
)
from app.services.dograh_voice.orchestrator import DograhCallOrchestrator
from app.services.identity_seed import seed_departments_and_roles


async def _seed_admin(db: AsyncSession) -> Employee:
    await seed_departments_and_roles(db)
    role = (await db.execute(select(Role).where(Role.code == "SUPER_ADMIN"))).scalar_one()
    dept = (await db.execute(select(Department).where(Department.id == role.department_id))).scalar_one()
    emp = Employee(
        employee_id="EMP-DOGRAH-ADMIN",
        name="Dograh Admin",
        username="dograh_admin",
        email="dograh_admin@propira.test",
        mobile="919000088888",
        department_id=dept.id,
        role_id=role.id,
        is_active=True,
    )
    db.add(emp)
    await db.commit()
    await db.refresh(emp)
    return emp


def test_normalize_e164_and_engine_switch(monkeypatch):
    assert normalize_e164_indian_mobile("7742544602") == "+917742544602"
    assert normalize_e164_indian_mobile("07742544602") == "+917742544602"
    assert normalize_e164_indian_mobile("917742544602") == "+917742544602"
    assert normalize_e164_indian_mobile("+917742544602") == "+917742544602"
    assert normalize_e164_indian_mobile("+1 415-555-0199") == "+14155550199"
    assert normalize_e164_indian_mobile("") == ""

    monkeypatch.setenv("VOICE_CALL_ENGINE", "dograh")
    assert get_active_voice_engine() == "dograh"
    assert get_active_voice_engine("sarvam") == "sarvam"

    monkeypatch.setenv("VOICE_CALL_ENGINE", "unknown_engine")
    assert get_active_voice_engine() == "sarvam"

    monkeypatch.setenv("DOGRAH_API_BASE_URL", "https://api.dograh.com/")
    monkeypatch.setenv("DOGRAH_API_KEY", "dgr_test_key")
    monkeypatch.setenv("DOGRAH_WORKFLOW_ID", "17071")
    monkeypatch.setenv("DOGRAH_AGENT_UUID", "411cd1df-f4ca-5351-a941-5560815aaac6")
    monkeypatch.setenv("DOGRAH_TRIGGER_UUID", "")
    monkeypatch.setenv("DOGRAH_TRIGGER_MODE", "live")
    cfg = get_dograh_voice_config()
    assert cfg.is_configured is True
    assert cfg.build_trigger_url() == "https://api.dograh.com/api/v1/public/agent/workflow/411cd1df-f4ca-5351-a941-5560815aaac6"
    assert cfg.build_trigger_url(trigger_mode="test") == "https://api.dograh.com/api/v1/public/agent/test/workflow/411cd1df-f4ca-5351-a941-5560815aaac6"
    assert cfg.build_trigger_url(trigger_uuid="abc-123-uuid") == "https://api.dograh.com/api/v1/public/agent/abc-123-uuid"
    assert cfg.build_trigger_url(trigger_uuid="abc-123-uuid", trigger_mode="test") == "https://api.dograh.com/api/v1/public/agent/test/abc-123-uuid"


def test_format_transcript_value_handles_list_and_string():
    structured = [
        {"role": "assistant", "content": "Namaste!"},
        {"role": "user", "content": "Mujhe 2BHK flat chahiye."},
    ]
    out = format_transcript_value(structured)
    assert "AI Agent: Namaste!" in out
    assert "Customer: Mujhe 2BHK flat chahiye." in out
    assert format_transcript_value("  hello  ") == "hello"


@pytest.mark.asyncio
async def test_dograh_client_live_http_contract(monkeypatch):
    cfg = DograhVoiceConfig(
        api_base_url="https://api.dograh.com",
        api_key="dgr_live_secret",
        workflow_id="17071",
        agent_uuid="411cd1df-f4ca-5351-a941-5560815aaac6",
        trigger_uuid="",
        trigger_mode="live",
        webhook_secret="",
    )
    captured = {}

    class _FakeResp:
        status_code = 200
        text = '{"workflow_run_id": "run_9988", "status": "queued"}'

        def json(self):
            return {"workflow_run_id": "run_9988", "status": "queued"}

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

    monkeypatch.setattr("app.services.dograh_voice.client.httpx.AsyncClient", _FakeAsyncClient)

    client = DograhVoiceClient(config=cfg, mock=False)
    res = await client.trigger_outbound_call(
        to_mobile="7742544602",
        initial_context={"customer_name": "Gopal Saini", "lead_id": "OB-2026-000055"},
    )
    assert res["success"] is True
    assert res["call_sid"] == "run_9988"
    assert res["provider"] == "dograh"
    assert captured["url"] == "https://api.dograh.com/api/v1/public/agent/workflow/411cd1df-f4ca-5351-a941-5560815aaac6"
    assert captured["headers"]["X-API-Key"] == "dgr_live_secret"
    assert captured["json"]["phone_number"] == "+917742544602"
    assert captured["json"]["initial_context"]["customer_name"] == "Gopal Saini"


@pytest.mark.asyncio
async def test_voice_calling_agent_routes_to_dograh_when_env_switched(
    db_session: AsyncSession, monkeypatch
):
    await _seed_admin(db_session)
    guardrails = SafetyGuardrailsService(db_session)
    await guardrails.set_agent_mode("voice_calling_agent", "LIVE")
    await guardrails.register_consent("7742544602", channel="VOICE", is_opted_in=True, source="WEBSITE")

    monkeypatch.setenv("VOICE_CALL_ENGINE", "dograh")
    monkeypatch.setenv("DOGRAH_WORKFLOW_ID", "17071")

    cb = await callback_service.create_callback(
        db_session,
        name="Gopal Saini",
        mobile_number="7742544602",
        phone_code="+91",
        message="Interested in Scheme 3 Plot",
    )

    ist = timezone(timedelta(hours=5, minutes=30))
    daytime = datetime(2026, 12, 26, 14, 0, tzinfo=ist)
    agent = VoiceCallingAgent(db_session, guardrails=guardrails)
    res = await agent.trigger_outbound_call(
        mobile="7742544602",
        lead_name="Gopal Saini",
        callback_id=cb.callback_id,
        caller_reason="WEBSITE_CALLBACK_REQUEST",
        property_interest="Scheme 3 Plot",
        check_time=daytime,
    )

    assert res["status"] == "SUCCESS"
    assert res["engine"] == "dograh"
    assert res["call_dispatched"] is True
    assert res["call_details"]["provider"] == "dograh"
    assert res["call_details"]["call_sid"].startswith("mock-dograh-")

    # Verify VoiceCallLog saved with provider=dograh
    log_row = (
        await db_session.execute(
            select(VoiceCallLog).where(VoiceCallLog.callback_id == cb.callback_id)
        )
    ).scalar_one()
    assert log_row.provider == "dograh"
    assert log_row.ai_profile == "dograh"
    assert log_row.llm_provider == "dograh"
    assert log_row.status == "QUEUED"


@pytest.mark.asyncio
async def test_dograh_webhook_converts_hot_callback_and_updates_voice_log(db_session: AsyncSession):
    await _seed_admin(db_session)
    cb = await callback_service.create_callback(
        db_session,
        name="Vikram Singh",
        mobile_number="9829044556",
        phone_code="+91",
        message="Looking for 2BHK",
    )

    # Seed initial outbound QUEUED log as created during dispatch
    db_session.add(
        VoiceCallLog(
            call_sid="dgr-run-hot-001",
            direction="OUTBOUND",
            source_type="CALLBACK",
            callback_id=cb.callback_id,
            customer_name="Vikram Singh",
            mobile="9829044556",
            status="QUEUED",
            provider="dograh",
            ai_profile="dograh",
            llm_provider="dograh",
        )
    )
    await db_session.commit()

    orchestrator = DograhCallOrchestrator(db=db_session)
    result = await orchestrator.process_webhook_payload(
        {
            "workflow_run_id": "dgr-run-hot-001",
            "status": "completed",
            "recording_url": "https://cdn.dograh.com/rec/hot-001.mp3",
            "cost_info": {"call_duration_seconds": 84},
            "transcript": [
                {"role": "assistant", "content": "Namaste Vikram ji, main Priya Propira se bol rahi hoon."},
                {
                    "role": "user",
                    "content": "Mujhe Tijara Road par 2BHK flat kharidna hai, budget 48 lakh hai. Kal site visit book kar dijiye.",
                },
            ],
            "gathered_context": {"call_disposition": "interested"},
        }
    )

    assert result["success"] is True
    assert result["provider"] == "dograh"
    assert result["lead_id"] is not None
    assert result["conversion"]["tier"] == "HOT"
    assert result["conversion"]["opportunity_code"].startswith("OPP-")

    # Verify VoiceCallLog updated to COMPLETED with recording & opportunity_code
    log_row = (
        await db_session.execute(select(VoiceCallLog).where(VoiceCallLog.call_sid == "dgr-run-hot-001"))
    ).scalar_one()
    assert log_row.status == "COMPLETED"
    assert log_row.duration_seconds == 84
    assert log_row.recording_url == "https://cdn.dograh.com/rec/hot-001.mp3"
    assert log_row.lead_tier == "HOT"
    assert log_row.opportunity_code.startswith("OPP-")

    # Verify Opportunity exists
    opp = (
        await db_session.execute(
            select(TblOpportunity).where(TblOpportunity.opportunity_code == log_row.opportunity_code)
        )
    ).scalar_one()
    assert opp.bhk == 2


@pytest.mark.asyncio
async def test_dograh_webhook_opt_out_records_consent_and_skips_conversion(db_session: AsyncSession):
    await _seed_admin(db_session)
    cb = await callback_service.create_callback(
        db_session,
        name="OptOut User",
        mobile_number="9829066778",
        phone_code="+91",
        message="Test",
    )

    orchestrator = DograhCallOrchestrator(db=db_session)
    result = await orchestrator.process_webhook_payload(
        {
            "workflow_run_id": "dgr-run-cold-002",
            "initial_context": {
                "callback_id": cb.callback_id,
                "mobile": "+919829066778",
                "customer_name": "OptOut User",
            },
            "transcript": "Customer: Galti se click ho gaya, please band karo, mat call karna.",
            "duration_seconds": 18,
        }
    )

    assert result["opted_out"] is True
    assert result["conversion"]["tier"] == "COLD"
    assert result["conversion"]["lead_id"] is None

    consent = (
        await db_session.execute(
            select(CustomerConsent).where(
                CustomerConsent.mobile == "+919829066778",
                CustomerConsent.channel == "VOICE",
            )
        )
    ).scalar_one()
    assert consent.is_opted_in is False


def test_dograh_health_and_webhook_secret_guard(monkeypatch):
    monkeypatch.setenv("VOICE_CALL_ENGINE", "dograh")
    monkeypatch.setenv("DOGRAH_WORKFLOW_ID", "17071")
    monkeypatch.setenv("DOGRAH_WEBHOOK_SECRET", "super-secret-123")

    client = TestClient(app)

    h_dograh = client.get("/v1/dograh-voice/health")
    assert h_dograh.status_code == 200
    body = h_dograh.json()
    assert body["service"] == "dograh-voice-agent"
    assert body["active_engine"] == "dograh"
    assert body["is_active_engine"] is True
    assert body["workflow_id"] == "17071"
    assert body["webhook_secret_configured"] is True

    h_sarvam = client.get("/v1/voice/health")
    assert h_sarvam.status_code == 200
    assert h_sarvam.json()["active_engine"] == "dograh"
    assert h_sarvam.json()["is_active_engine"] is False

    # Missing secret -> 403
    bad = client.post("/v1/dograh-voice/webhook", json={"workflow_run_id": "x"})
    assert bad.status_code == 403

    # Wrong secret -> 403
    wrong = client.post(
        "/v1/dograh-voice/webhook",
        headers={"X-Dograh-Webhook-Secret": "wrong"},
        json={"workflow_run_id": "x"},
    )
    assert wrong.status_code == 403


def test_exotel_dynamic_inbound_switches_between_sarvam_and_dograh(monkeypatch):
    client = TestClient(app)

    # 1. Sarvam mode -> returns Propira Sarvam WebSocket URL directly
    monkeypatch.setenv("VOICE_CALL_ENGINE", "sarvam")
    monkeypatch.setenv("VOICE_PUBLIC_WS_BASE_URL", "wss://api.propira.com")
    r_sarvam = client.get("/v1/voice/exotel/inbound?CallSid=abc&From=07742544602&To=01414946113")
    assert r_sarvam.status_code == 200
    assert r_sarvam.json() == {"url": "wss://api.propira.com/v1/voice/ws/exotel"}

    # 2. Dograh mode -> proxies to Dograh /api/v1/telephony/inbound/run and returns Dograh WS URL
    monkeypatch.setenv("VOICE_CALL_ENGINE", "dograh")
    monkeypatch.setenv("DOGRAH_API_BASE_URL", "https://api.dograh.com")
    monkeypatch.setenv("EXOTEL_API_KEY", "test_key")
    monkeypatch.setenv("EXOTEL_API_TOKEN", "test_token")
    monkeypatch.setenv("EXOTEL_ACCOUNT_SID", "propira1")

    captured = {}

    class _FakeResp:
        status_code = 200
        text = '{"url":"wss://api.dograh.com/api/v1/telephony/ws/17071/1/2/tok"}'

        def json(self):
            return {"url": "wss://api.dograh.com/api/v1/telephony/ws/17071/1/2/tok"}

    class _FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, auth=None, params=None):
            captured["url"] = url
            captured["auth"] = auth
            captured["params"] = params
            return _FakeResp()

    import httpx as _httpx
    monkeypatch.setattr(_httpx, "AsyncClient", _FakeAsyncClient)

    r_dograh = client.get("/v1/voice/exotel/inbound?CallSid=abc&From=07742544602&To=01414946113")
    assert r_dograh.status_code == 200
    assert r_dograh.json() == {"url": "wss://api.dograh.com/api/v1/telephony/ws/17071/1/2/tok"}
    assert captured["url"] == "https://api.dograh.com/api/v1/telephony/inbound/run"
    assert captured["auth"] == ("test_key", "test_token")
    assert captured["params"]["AccountSid"] == "propira1"


def test_exotel_ws_transparently_bridges_to_dograh_when_engine_is_dograh(monkeypatch):
    import json

    monkeypatch.setenv("VOICE_CALL_ENGINE", "dograh")
    monkeypatch.setenv("DOGRAH_API_BASE_URL", "https://api.dograh.com")
    monkeypatch.setenv("EXOTEL_API_KEY", "k")
    monkeypatch.setenv("EXOTEL_API_TOKEN", "t")
    monkeypatch.setenv("EXOTEL_ACCOUNT_SID", "propira1")

    forwarded_to_dograh = []

    async def _fake_resolve(params=None, timeout=8.0):
        assert params["CallSid"] == "exo-bridge-001"
        assert params["From"] == "07742544602"
        return "wss://api.dograh.com/api/v1/telephony/ws/17071/1/2/mock"

    class _FakeDograhWS:
        def __init__(self):
            self._replies = [json.dumps({"event": "media", "stream_sid": "s1", "media": {"payload": "AAAA"}})]

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def send(self, msg):
            forwarded_to_dograh.append(json.loads(msg))

        def __aiter__(self):
            return self

        async def __anext__(self):
            if self._replies:
                return self._replies.pop(0)
            raise StopAsyncIteration

    monkeypatch.setattr(
        "app.services.dograh_voice.ws_bridge.resolve_dograh_inbound_ws_url",
        _fake_resolve,
    )
    monkeypatch.setattr(
        "app.services.dograh_voice.ws_bridge.websockets.connect",
        lambda *args, **kwargs: _FakeDograhWS(),
    )

    client = TestClient(app)
    with client.websocket_connect("/v1/voice/ws/exotel") as ws:
        ws.send_text(json.dumps({"event": "connected"}))
        ws.send_text(
            json.dumps(
                {
                    "event": "start",
                    "stream_sid": "s1",
                    "start": {"call_sid": "exo-bridge-001", "from": "07742544602", "to": "01414946113"},
                }
            )
        )
        reply = json.loads(ws.receive_text())
        assert reply["event"] == "media"
        assert reply["media"]["payload"] == "AAAA"

    assert [f["event"] for f in forwarded_to_dograh[:2]] == ["connected", "start"]
