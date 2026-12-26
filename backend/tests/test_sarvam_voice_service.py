"""Unit & Integration Tests for Isolated Sarvam AI Voice Service (Option A)."""

from __future__ import annotations

import base64
import json
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.sarvam_voice.call_orchestrator import SarvamCallOrchestrator
from app.services.sarvam_voice.prompts import build_opening_greeting
from app.services.sarvam_voice.sarvam_llm import SarvamLLMService, extract_voice_signals
from app.services.sarvam_voice.sarvam_stt import SarvamSTTService, pcm16_to_wav_bytes
from app.services.sarvam_voice.sarvam_tts import SarvamTTSService
from app.services.sarvam_voice.telephony_adapter import TelephonyAdapter


@pytest.mark.asyncio
async def test_sarvam_stt_and_tts_mock_roundtrip():
    stt = SarvamSTTService(mock=True)
    tts = SarvamTTSService(mock=True)

    tts_res = await tts.synthesize_speech("Namaste Rahul ji! Propira mein aapka swagat hai.")
    assert tts_res["success"] is True
    assert tts_res["mock"] is True
    wav_bytes = base64.b64decode(tts_res["audio_base64"])
    assert wav_bytes[:4] == b"RIFF"

    stt_res = await stt.transcribe_audio(
        wav_bytes,
        mock_transcript="Alwar mein 40 lakh mein 2BHK flat chahiye PR-AMIT21",
    )
    assert stt_res["success"] is True
    assert "2BHK" in stt_res["transcript"]
    assert "PR-AMIT21" in stt_res["transcript"]


@pytest.mark.asyncio
async def test_sarvam_llm_signals_opt_out_and_escalation():
    llm = SarvamLLMService(mock=True)

    # Creator code & property intent
    signals = extract_voice_signals("Neemrana road par 2BHK flat chahiye code PR-RAHUL21")
    assert signals["creator_code"] == "PR-RAHUL21"
    assert signals["wants_property_search"] is True
    assert signals["opt_out"] is False

    # Opt-out guardrail
    opt_out_res = await llm.generate_reply([], "Band karo mujhe call mat karo")
    assert opt_out_res["should_end_call"] is True
    assert opt_out_res["signals"]["opt_out"] is True
    assert "opt-out" in opt_out_res["reply"].lower()

    # Human escalation guardrail
    esc_res = await llm.generate_reply([], "Mujhe kisi human manager se baat karni hai")
    assert esc_res["should_end_call"] is True
    assert esc_res["signals"]["escalate_human"] is True

    # Goodbye, feminine AI grammar & gender-neutral caller grammar enforcement
    from app.services.sarvam_voice.sarvam_llm import _sanitize_spoken_reply
    from app.services.sarvam_voice.sarvam_tts import _prepare_edge_tts_text
    from app.services.sarvam_voice.prompts import PROPIRA_VOICE_SYSTEM_PROMPT

    bye_res = await llm.generate_reply([], "Haan sab bata diya thank you")
    assert bye_res["should_end_call"] is True
    assert _sanitize_spoken_reply("Main check kar raha hoon [END_CALL]") == "Main check kar rahi hoon"
    assert _sanitize_spoken_reply("मैं आपकी मदद कर सकता हूँ") == "मैं आपकी मदद कर सकती हूँ"
    assert (
        _sanitize_spoken_reply("Aap plot bechne ke liye bol rahi hain, kya aap bata sakti hain?")
        == "Aap plot bechne ke liye bol rahe hain, kya aap bata sakte hain?"
    )
    assert _sanitize_spoken_reply("Kya aap site visit chahengi?") == "Kya aap site visit chahenge?"

    # Edge-TTS phonetic normalization keeps "main Alwar" vs Hindi "मैं" / "में" / "दूँ" / "हूँ" crisp
    assert _prepare_edge_tts_text("Plot main Alwar mein hai") == "Plot मेन Alwar में hai"
    assert (
        _prepare_edge_tts_text("Main WhatsApp par details bhej doon? Main Priya bol rahi hoon.")
        == "मैं WhatsApp par details bhej दूँ? मैं Priya bol rahi हूँ."
    )
    assert "IF SELLER" in PROPIRA_VOICE_SYSTEM_PROMPT
    assert 'NEVER say the word "budget" to a seller' in PROPIRA_VOICE_SYSTEM_PROMPT


@pytest.mark.asyncio
async def test_sarvam_call_orchestrator_full_lifecycle():
    orchestrator = SarvamCallOrchestrator(db=None, mock=True)

    # 1. Start outbound call
    out = await orchestrator.start_outbound_call(
        to_mobile="9876543210",
        lead_id="LEAD-TEST-001",
        lead_name="Rahul",
        caller_reason="NEW_LEAD_QUALIFICATION",
    )
    assert out["success"] is True
    assert out["engine"] == "sarvam_voice"
    assert "record ki ja rahi hai" in out["opening_greeting"]
    call_sid = out["call_sid"]

    # 2. Process Hinglish buyer turn with creator code
    turn1 = await orchestrator.process_turn(
        call_sid=call_sid,
        user_text="Mujhe Neemrana road par 38 lakh mein 2BHK flat dekhna hai. Code PR-AMIT21.",
        synthesize_audio=True,
    )
    assert turn1["success"] is True
    assert "PR-AMIT21" in turn1["reply_text"]
    assert turn1["audio_base64"]

    # 3. Process site visit turn
    turn2 = await orchestrator.process_turn(
        call_sid=call_sid,
        user_text="Kal subah 11 baje site visit book kar dijiye.",
        synthesize_audio=False,
    )
    assert turn2["success"] is True
    assert "site visit" in turn2["reply_text"].lower()

    # 4. Finalize call and check accumulated transcript
    final = await orchestrator.finalize_call(call_sid=call_sid, call_status="COMPLETED", call_duration=85)
    assert final["success"] is True
    assert final["creator_code"] == "PR-AMIT21"
    assert final["call_duration"] == 85
    assert "Customer: Mujhe Neemrana road" in final["transcript"]
    assert "AI Agent:" in final["transcript"]


def test_voice_health_and_websocket_stream():
    from app.core.database import get_db

    async def _no_db():
        yield None

    app.dependency_overrides[get_db] = _no_db
    client = TestClient(app)
    try:
        # Health endpoint
        resp = client.get("/v1/voice/health")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "healthy"
        assert body["service"] == "sarvam-voice-agent"
        assert "stt" in body["models"]
        assert "tts" in body["models"]

        # WebSocket real-time Exotel stream simulation
        with client.websocket_connect("/v1/voice/ws/exotel") as ws:
            ws.send_text(
                json.dumps(
                    {
                        "event": "start",
                        "stream_sid": "stream-001",
                        "start": {
                            "call_sid": "ws-call-001",
                            "from": "9876543210",
                        },
                    }
                )
            )
            greeting_frame = json.loads(ws.receive_text())
            assert greeting_frame["event"] == "media"
            assert greeting_frame["stream_sid"] == "stream-001"
            assert greeting_frame["media"]["payload"]

            mark_frame = json.loads(ws.receive_text())
            assert mark_frame["event"] == "mark"
            assert mark_frame["stream_sid"] == "stream-001"

            # Send simulated caller utterance
            ws.send_text(
                json.dumps(
                    {
                        "event": "media",
                        "stream_sid": "stream-001",
                        "media": {"text": "Alwar mein 2BHK flat chahiye"},
                    }
                )
            )
            reply_frame = json.loads(ws.receive_text())
            assert reply_frame["event"] == "media"
            assert reply_frame["media"]["payload"]

            ws.send_text(json.dumps({"event": "stop", "stream_sid": "stream-001"}))
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_telephony_adapter_twilio_and_exotel_framing():
    exotel_frame = TelephonyAdapter.build_ws_media_frame("exotel", "s1", "AAAA")
    assert exotel_frame["stream_sid"] == "s1"

    twilio_frame = TelephonyAdapter.build_ws_media_frame("twilio", "s2", "BBBB")
    assert twilio_frame["streamSid"] == "s2"

    greeting = build_opening_greeting(lead_name="Amit", caller_reason="INBOUND_CALL")
    assert "Amit ji" in greeting
    assert "record ki ja rahi hai" in greeting

    wav = pcm16_to_wav_bytes(b"\x00\x00" * 160, sample_rate=8000)
    assert wav[:4] == b"RIFF"

    chunks = TelephonyAdapter.wav_base64_to_pcm_chunks(base64.b64encode(wav).decode("ascii"))
    assert len(chunks) == 1
    raw_chunk = base64.b64decode(chunks[0])
    assert raw_chunk[:4] != b"RIFF"
    assert len(raw_chunk) % 320 == 0


def test_voice_ai_profile_env_switching(monkeypatch):
    from app.core.config import settings
    from app.services.sarvam_voice.config import get_sarvam_voice_config

    monkeypatch.delenv("VOICE_STT_PROVIDER", raising=False)
    monkeypatch.delenv("VOICE_LLM_PROVIDER", raising=False)
    monkeypatch.delenv("VOICE_TTS_PROVIDER", raising=False)
    monkeypatch.setattr(settings, "VOICE_STT_PROVIDER", "", raising=False)
    monkeypatch.setattr(settings, "VOICE_LLM_PROVIDER", "", raising=False)
    monkeypatch.setattr(settings, "VOICE_TTS_PROVIDER", "", raising=False)

    # 1. Full Sarvam AI
    monkeypatch.setenv("VOICE_AI_PROFILE", "full_sarvam")
    cfg1 = get_sarvam_voice_config()
    assert (cfg1.profile, cfg1.stt_provider, cfg1.llm_provider, cfg1.tts_provider) == (
        "full_sarvam", "sarvam", "sarvam", "sarvam"
    )

    # 2. Hybrid Low-Cost (Groq STT + Sarvam-105B LLM + free edge-tts)
    monkeypatch.setenv("VOICE_AI_PROFILE", "hybrid_low_cost")
    cfg2 = get_sarvam_voice_config()
    assert (cfg2.profile, cfg2.stt_provider, cfg2.llm_provider, cfg2.tts_provider) == (
        "hybrid_low_cost", "groq", "sarvam", "edge"
    )

    # 3. Hybrid Best-Balance (Groq STT + Sarvam-105B LLM + Sarvam Bulbul TTS)
    monkeypatch.setenv("VOICE_AI_PROFILE", "hybrid_best_balance")
    cfg3 = get_sarvam_voice_config()
    assert (cfg3.profile, cfg3.stt_provider, cfg3.llm_provider, cfg3.tts_provider) == (
        "hybrid_best_balance", "groq", "sarvam", "sarvam"
    )

    # 4. Individual override on top of profile
    monkeypatch.setenv("VOICE_LLM_PROVIDER", "openai")
    monkeypatch.setenv("VOICE_TTS_PROVIDER", "edge")
    cfg4 = get_sarvam_voice_config()
    assert cfg4.llm_provider == "openai"
    assert cfg4.tts_provider == "edge"
