"""Dedicated FastAPI Router for Sarvam AI Voice Calling Service.

Mounted at `/v1/voice`:
  - GET  /v1/voice/health                : Service status, models, mock vs live indicator
  - POST /v1/voice/outbound              : Trigger outbound AI call (enforces TRAI/Consent/SHADOW/LIVE gates)
  - POST /v1/voice/simulate              : Dry-run Hinglish multi-turn call simulator (for testing)
  - GET  /v1/voice/sessions/{call_sid}   : Inspect live/recent call session transcript & metadata
  - WS   /v1/voice/ws/{provider}         : Real-time bidirectional audio stream (exotel / twilio)
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.callbacks import get_current_employee
from app.core.database import get_db
from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
from app.services.sarvam_voice.call_orchestrator import SarvamCallOrchestrator
from app.services.sarvam_voice.config import get_sarvam_voice_config
from app.services.sarvam_voice.session_store import CallSessionStore
from app.services.sarvam_voice.telephony_adapter import TelephonyAdapter

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/v1/voice", tags=["sarvam-voice"])


class OutboundCallRequest(BaseModel):
    lead_id: str = Field(..., min_length=1, description="CRM Lead ID to dial")
    caller_reason: str = Field(default="NEW_LEAD_QUALIFICATION")
    bypass_quiet_hours: bool = Field(default=False, description="Internal test override only")


class SimulateVoiceTurnRequest(BaseModel):
    call_sid: Optional[str] = Field(default=None, description="Existing call_sid or omit to start a new simulated call")
    lead_id: Optional[str] = Field(default=None)
    mobile: str = Field(default="9876543210")
    lead_name: Optional[str] = Field(default="Rahul")
    user_text: Optional[str] = Field(default=None, description="Caller utterance in Hindi/Hinglish/English")
    finalize: bool = Field(default=False, description="If true, ends call and syncs transcript to CRM")
    synthesize_audio: bool = Field(default=False, description="Set true to return base64 Bulbul TTS audio")


@router.get("/health", summary="Sarvam AI Voice Service Health & Configuration")
async def voice_health() -> Dict[str, Any]:
    cfg = get_sarvam_voice_config()
    return {
        "status": "healthy",
        "service": "sarvam-voice-agent",
        "mode": "live" if not cfg.use_mock else "mock",
        "sarvam_configured": cfg.is_configured,
        "models": {
            "stt": cfg.stt_model,
            "llm": cfg.llm_model,
            "tts": cfg.tts_model,
            "speaker": cfg.tts_speaker,
            "language": cfg.language_code,
        },
        "telephony_provider": cfg.telephony_provider,
    }


@router.post(
    "/outbound",
    summary="Trigger Outbound Sarvam AI Call (TRAI & Feature-Flag Gated)",
    dependencies=[Depends(get_current_employee)],
)
async def trigger_outbound_voice_call(
    payload: OutboundCallRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    agent = VoiceCallingAgent(db)
    return await agent.trigger_outbound_call(
        lead_id=payload.lead_id,
        caller_reason=payload.caller_reason,
        bypass_quiet_hours=payload.bypass_quiet_hours,
    )


@router.post(
    "/simulate",
    summary="Simulate a Sarvam AI Hinglish Phone Call Turn (Dry Run)",
    dependencies=[Depends(get_current_employee)],
)
async def simulate_voice_call(
    payload: SimulateVoiceTurnRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    orchestrator = SarvamCallOrchestrator(db=db)
    call_sid = payload.call_sid

    greeting_res: Optional[Dict[str, Any]] = None
    if not call_sid:
        greeting_res = await orchestrator.start_inbound_session(
            mobile=payload.mobile,
            provider="simulator",
            lead_id=payload.lead_id,
        )
        call_sid = greeting_res["call_sid"]

    turn_res: Optional[Dict[str, Any]] = None
    if payload.user_text:
        turn_res = await orchestrator.process_turn(
            call_sid=call_sid,
            user_text=payload.user_text,
            synthesize_audio=payload.synthesize_audio,
        )

    final_res: Optional[Dict[str, Any]] = None
    if payload.finalize or (turn_res and turn_res.get("should_end_call")):
        final_res = await orchestrator.finalize_call(call_sid=call_sid, call_status="COMPLETED")

    return {
        "call_sid": call_sid,
        "greeting": greeting_res,
        "turn": turn_res,
        "finalized": final_res,
    }


@router.get(
    "/sessions/{call_sid}",
    summary="Get Live or Recent Sarvam Voice Call Session",
    dependencies=[Depends(get_current_employee)],
)
async def get_voice_session(call_sid: str) -> Dict[str, Any]:
    store = CallSessionStore()
    session = await store.get(call_sid)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Voice call session not found")
    return {
        **session.to_dict(),
        "transcript": session.build_transcript_text(),
        "duration_seconds": session.duration_seconds(),
    }


async def _stream_tts_audio(
    websocket: WebSocket,
    provider: str,
    stream_sid: str,
    audio_base64: str,
) -> None:
    """Stream synthesized TTS audio as Exotel/Twilio-compliant raw PCM chunks."""
    chunks = TelephonyAdapter.wav_base64_to_pcm_chunks(audio_base64, chunk_size=3200)
    for chunk_b64 in chunks:
        frame = TelephonyAdapter.build_ws_media_frame(provider, stream_sid, chunk_b64)
        await websocket.send_text(json.dumps(frame))


@router.websocket("/ws/{provider}")
async def voice_media_websocket(
    websocket: WebSocket,
    provider: str,
    lead_id: Optional[str] = Query(default=None),
    call_sid: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Real-time bidirectional telephony WebSocket (Exotel AgentStream / Twilio Media Streams)."""
    normalized_provider = (provider or "exotel").lower()
    if normalized_provider not in ("exotel", "twilio", "simulator"):
        await websocket.close(code=1008, reason="Unsupported telephony provider")
        return

    await websocket.accept()
    orchestrator = SarvamCallOrchestrator(db=db)
    active_call_sid: Optional[str] = call_sid
    stream_sid: str = ""
    audio_buffer = bytearray()

    try:
        while True:
            raw_text = await websocket.receive_text()
            try:
                message = json.loads(raw_text)
            except Exception:
                continue

            parsed = TelephonyAdapter.parse_ws_event(normalized_provider, message)
            evt = parsed.get("event")

            if evt == "start":
                stream_sid = str(parsed.get("stream_sid") or "")
                active_call_sid = str(parsed.get("call_sid") or active_call_sid or "")
                resolved_lead = parsed.get("lead_id") or lead_id
                mobile = str(parsed.get("mobile") or "")

                start_res = await orchestrator.start_inbound_session(
                    call_sid=active_call_sid or None,
                    mobile=mobile,
                    provider=normalized_provider,
                    lead_id=resolved_lead,
                )
                active_call_sid = start_res["call_sid"]

                if start_res.get("audio_base64"):
                    await _stream_tts_audio(
                        websocket, normalized_provider, stream_sid, start_res["audio_base64"]
                    )

            elif evt == "media":
                if not active_call_sid:
                    start_res = await orchestrator.start_inbound_session(
                        provider=normalized_provider,
                        lead_id=lead_id,
                    )
                    active_call_sid = start_res["call_sid"]

                chunk = parsed.get("audio_bytes") or b""
                text_input = parsed.get("text")
                if chunk:
                    audio_buffer.extend(chunk)

                # Trigger STT->LLM->TTS turn when text simulator message arrives or >= ~1.5s of 8kHz PCM (~24KB) buffered
                if text_input or len(audio_buffer) >= 24000:
                    pcm_payload = bytes(audio_buffer)
                    audio_buffer.clear()

                    turn_res = await orchestrator.process_turn(
                        call_sid=active_call_sid,
                        user_text=text_input,
                        audio_bytes=pcm_payload if not text_input else None,
                        audio_mime="audio/pcm",
                        synthesize_audio=True,
                    )
                    if turn_res.get("audio_base64"):
                        await _stream_tts_audio(
                            websocket, normalized_provider, stream_sid, turn_res["audio_base64"]
                        )

                    if turn_res.get("should_end_call"):
                        await orchestrator.finalize_call(call_sid=active_call_sid, call_status="COMPLETED")
                        await websocket.close(code=1000)
                        return

            elif evt == "stop":
                if active_call_sid:
                    await orchestrator.finalize_call(call_sid=active_call_sid, call_status="COMPLETED")
                break

    except WebSocketDisconnect:
        logger.info("Voice WebSocket disconnected (provider=%s, call_sid=%s)", normalized_provider, active_call_sid)
        if active_call_sid:
            await orchestrator.finalize_call(call_sid=active_call_sid, call_status="COMPLETED")
    except Exception as exc:
        logger.exception("Voice WebSocket error (call_sid=%s): %s", active_call_sid, exc)
        if active_call_sid:
            await orchestrator.finalize_call(call_sid=active_call_sid, call_status="FAILED")
