"""Dedicated FastAPI Router for Sarvam AI Voice Calling Service.

Mounted at `/v1/voice`:
  - GET  /v1/voice/health                : Service status, models, mock vs live indicator
  - POST /v1/voice/outbound              : Trigger outbound AI call (enforces TRAI/Consent/SHADOW/LIVE gates)
  - POST /v1/voice/simulate              : Dry-run Hinglish multi-turn call simulator (for testing)
  - GET  /v1/voice/sessions/{call_sid}   : Inspect live/recent call session transcript & metadata
  - WS   /v1/voice/ws/{provider}         : Real-time bidirectional audio stream (exotel / twilio)
"""

from __future__ import annotations

import array
import asyncio
import json
import logging
import math
import time
from collections import deque
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect, status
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
    lead_id: Optional[str] = Field(default=None, description="CRM Lead ID to dial")
    callback_id: Optional[int] = Field(default=None, description="Open Website Callback ID to dial & auto-convert")
    inquiry_id: Optional[int] = Field(default=None, description="Open Website Inquiry ID to dial & auto-convert")
    mobile: Optional[str] = Field(default=None, description="Customer mobile (required if lead_id is omitted)")
    lead_name: Optional[str] = Field(default=None)
    caller_reason: str = Field(default="NEW_LEAD_QUALIFICATION")
    bypass_quiet_hours: bool = Field(default=False, description="Internal test override only")
    allow_recall: bool = Field(default=False, description="Set true to manually re-call an already-called customer")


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
    from app.services.dograh_voice.config import get_active_voice_engine

    cfg = get_sarvam_voice_config()
    active_engine = get_active_voice_engine()
    return {
        "status": "healthy",
        "service": "sarvam-voice-agent",
        "active_engine": active_engine,
        "is_active_engine": active_engine == "sarvam",
        "mode": "live" if not cfg.use_mock else "mock",
        "profile": cfg.profile,
        "providers": {
            "stt": cfg.stt_provider,
            "llm": cfg.llm_provider,
            "tts": cfg.tts_provider,
        },
        "sarvam_configured": cfg.is_configured,
        "models": {
            "stt": cfg.groq_stt_model if cfg.stt_provider == "groq" else cfg.stt_model,
            "llm": cfg.openai_model if cfg.llm_provider == "openai" else cfg.llm_model,
            "tts": "edge-tts" if cfg.tts_provider == "edge" else cfg.tts_model,
            "speaker": cfg.edge_tts_voice if cfg.tts_provider == "edge" else cfg.tts_speaker,
            "language": cfg.language_code,
        },
        "telephony_provider": cfg.telephony_provider,
    }


@router.api_route(
    "/exotel/inbound",
    methods=["GET", "POST"],
    summary="Dynamic Exotel Voicebot URL Router (Env-Switched: sarvam | dograh)",
)
async def exotel_dynamic_inbound_url(request: Request) -> Dict[str, Any]:
    """Dynamic HTTP endpoint for Exotel's Voicebot Applet.

    Configure Exotel App Bazaar -> Voicebot Applet URL ONCE to:
        https://api.propira.com/v1/voice/exotel/inbound

    Then switching `VOICE_CALL_ENGINE` in `.env` automatically routes BOTH
    outbound and inbound calls:
      - `sarvam` -> returns `{"url": "wss://api.propira.com/v1/voice/ws/exotel"}`
      - `dograh` -> proxies Exotel's query params with Exotel Basic Auth to
                    `{DOGRAH_API_BASE_URL}/api/v1/telephony/inbound/run` and returns
                    Dograh's `{"url": "wss://api.dograh.com/api/v1/telephony/ws/..."}`.
    """
    import os
    import httpx
    from app.core.config import settings
    from app.services.dograh_voice.config import get_active_voice_engine, get_dograh_voice_config

    sarvam_cfg = get_sarvam_voice_config()
    ws_base = (sarvam_cfg.public_ws_base_url or "wss://api.propira.com").rstrip("/")
    sarvam_ws_url = f"{ws_base}/v1/voice/ws/exotel"

    active_engine = get_active_voice_engine()
    if active_engine != "dograh":
        return {"url": sarvam_ws_url}

    dograh_cfg = get_dograh_voice_config()
    exotel_key = (
        os.environ.get("EXOTEL_API_KEY") or getattr(settings, "EXOTEL_API_KEY", "") or ""
    ).strip()
    exotel_token = (
        os.environ.get("EXOTEL_API_TOKEN") or getattr(settings, "EXOTEL_API_TOKEN", "") or ""
    ).strip()
    exotel_sid = (
        os.environ.get("EXOTEL_ACCOUNT_SID") or getattr(settings, "EXOTEL_ACCOUNT_SID", "") or ""
    ).strip()

    params: Dict[str, Any] = dict(request.query_params)
    if request.method == "POST":
        try:
            body_data = await request.json()
            if isinstance(body_data, dict):
                params.update(body_data)
        except Exception:
            try:
                form_data = await request.form()
                params.update(dict(form_data))
            except Exception:
                pass
    if exotel_sid and "AccountSid" not in params:
        params["AccountSid"] = exotel_sid

    target_url = f"{dograh_cfg.api_base_url.rstrip('/')}/api/v1/telephony/inbound/run"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                target_url,
                auth=(exotel_key, exotel_token) if (exotel_key and exotel_token) else None,
                params=params,
            )
            if resp.status_code == 200:
                data = resp.json()
                ws_url = data.get("url") if isinstance(data, dict) else None
                if ws_url:
                    logger.info("[exotel_inbound] Routed inbound call to Dograh WS: %s", ws_url[:80])
                    return {"url": ws_url}
            logger.warning(
                "[exotel_inbound] Dograh inbound/run returned HTTP %s: %s — falling back to Sarvam",
                resp.status_code,
                resp.text[:200],
            )
    except Exception as exc:
        logger.warning("[exotel_inbound] Dograh inbound/run failed (%s) — falling back to Sarvam", exc)

    return {"url": sarvam_ws_url}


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
        callback_id=payload.callback_id,
        inquiry_id=payload.inquiry_id,
        mobile=payload.mobile,
        lead_name=payload.lead_name,
        caller_reason=payload.caller_reason,
        bypass_quiet_hours=payload.bypass_quiet_hours,
        allow_recall=payload.allow_recall,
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


@router.get(
    "/logs",
    summary="List All AI Voice Call Logs & Summary Metrics (Who Was Called / Blocked / Failed / Converted)",
    dependencies=[Depends(get_current_employee)],
)
async def list_voice_call_logs(
    call_status: Optional[str] = Query(default=None, alias="status"),
    direction: Optional[str] = Query(default=None),
    source_type: Optional[str] = Query(default=None),
    lead_id: Optional[str] = Query(default=None),
    callback_id: Optional[int] = Query(default=None),
    inquiry_id: Optional[int] = Query(default=None),
    mobile: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    from sqlalchemy import desc, func, select
    from app.models.voice_calls import VoiceCallLog

    stmt = select(VoiceCallLog)
    if call_status:
        stmt = stmt.where(VoiceCallLog.status == call_status.strip().upper())
    if direction:
        stmt = stmt.where(VoiceCallLog.direction == direction.strip().upper())
    if source_type:
        stmt = stmt.where(VoiceCallLog.source_type == source_type.strip().upper())
    if lead_id:
        stmt = stmt.where(VoiceCallLog.lead_id == lead_id.strip())
    if callback_id is not None:
        stmt = stmt.where(VoiceCallLog.callback_id == callback_id)
    if inquiry_id is not None:
        stmt = stmt.where(VoiceCallLog.inquiry_id == inquiry_id)
    if mobile:
        clean_m = "".join(ch for ch in mobile if ch.isdigit())[-10:]
        if clean_m:
            stmt = stmt.where(VoiceCallLog.mobile.ilike(f"%{clean_m}%"))

    rows = (
        await db.execute(stmt.order_by(desc(VoiceCallLog.created_at), desc(VoiceCallLog.id)).offset(offset).limit(limit))
    ).scalars().all()

    # Global summary counts for Admin visibility
    status_counts_rows = (
        await db.execute(select(VoiceCallLog.status, func.count(VoiceCallLog.id)).group_by(VoiceCallLog.status))
    ).all()
    counts = {str(s): int(c) for s, c in status_counts_rows}
    opp_converted = (
        await db.execute(
            select(func.count(VoiceCallLog.id)).where(VoiceCallLog.opportunity_code.is_not(None))
        )
    ).scalar() or 0

    return {
        "summary": {
            "total": sum(counts.values()),
            "completed": counts.get("COMPLETED", 0),
            "in_progress": counts.get("IN_PROGRESS", 0),
            "queued": counts.get("QUEUED", 0),
            "failed": counts.get("FAILED", 0),
            "shadow": counts.get("SHADOW_LOGGED", 0),
            "blocked": (
                counts.get("BLOCKED_QUIET_HOURS", 0)
                + counts.get("BLOCKED_NO_CONSENT", 0)
                + counts.get("BLOCKED_FLAG", 0)
                + counts.get("RATE_LIMITED", 0)
            ),
            "by_status": counts,
            "opportunities_created": int(opp_converted),
        },
        "items": [
            {
                "id": r.id,
                "call_sid": r.call_sid,
                "direction": r.direction,
                "source_type": r.source_type,
                "lead_id": r.lead_id,
                "callback_id": r.callback_id,
                "inquiry_id": r.inquiry_id,
                "opportunity_id": r.opportunity_id,
                "opportunity_code": r.opportunity_code,
                "customer_name": r.customer_name,
                "mobile": r.mobile,
                "status": r.status,
                "caller_reason": r.caller_reason,
                "block_reason": r.block_reason,
                "provider": r.provider,
                "ai_profile": r.ai_profile,
                "llm_provider": r.llm_provider,
                "duration_seconds": r.duration_seconds,
                "recording_url": r.recording_url,
                "transcript": r.transcript,
                "lead_tier": r.lead_tier,
                "conversion_action": r.conversion_action,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "ended_at": r.ended_at.isoformat() if r.ended_at else None,
            }
            for r in rows
        ],
    }


@router.get(
    "/uncalled",
    summary="List Open Callbacks & Website Inquiries That Have NOT Received a Completed AI Call Yet",
    dependencies=[Depends(get_current_employee)],
)
async def list_uncalled_records(
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    from sqlalchemy import desc, select
    from app.models.callbacks import TblCallback
    from app.models.inquiries import WebsiteInquiry
    from app.models.voice_calls import VoiceCallLog

    called_cb_ids = set(
        (
            await db.execute(
                select(VoiceCallLog.callback_id).where(
                    VoiceCallLog.callback_id.is_not(None),
                    VoiceCallLog.status.in_(("COMPLETED", "IN_PROGRESS", "QUEUED")),
                )
            )
        ).scalars().all()
    )
    called_inq_ids = set(
        (
            await db.execute(
                select(VoiceCallLog.inquiry_id).where(
                    VoiceCallLog.inquiry_id.is_not(None),
                    VoiceCallLog.status.in_(("COMPLETED", "IN_PROGRESS", "QUEUED")),
                )
            )
        ).scalars().all()
    )

    # Latest attempt status per callback/inquiry so Admin knows WHY it wasn't called (e.g. BLOCKED_QUIET_HOURS)
    latest_cb_attempt: Dict[int, VoiceCallLog] = {}
    for row in (
        await db.execute(
            select(VoiceCallLog)
            .where(VoiceCallLog.callback_id.is_not(None))
            .order_by(desc(VoiceCallLog.id))
            .limit(500)
        )
    ).scalars().all():
        if row.callback_id not in latest_cb_attempt:
            latest_cb_attempt[row.callback_id] = row

    latest_inq_attempt: Dict[int, VoiceCallLog] = {}
    for row in (
        await db.execute(
            select(VoiceCallLog)
            .where(VoiceCallLog.inquiry_id.is_not(None))
            .order_by(desc(VoiceCallLog.id))
            .limit(500)
        )
    ).scalars().all():
        if row.inquiry_id not in latest_inq_attempt:
            latest_inq_attempt[row.inquiry_id] = row

    open_cbs = (
        await db.execute(
            select(TblCallback)
            .where(TblCallback.deleted_at.is_(None), TblCallback.lead_open == 1)
            .order_by(desc(TblCallback.callback_id))
            .limit(limit)
        )
    ).scalars().all()
    uncalled_callbacks = []
    for cb in open_cbs:
        if cb.callback_id in called_cb_ids:
            continue
        last_try = latest_cb_attempt.get(cb.callback_id)
        uncalled_callbacks.append(
            {
                "callback_id": cb.callback_id,
                "name": cb.name,
                "mobile": cb.mobile_number,
                "created_date": cb.created_date.isoformat() if cb.created_date else None,
                "last_attempt_status": last_try.status if last_try else "NEVER_ATTEMPTED",
                "last_block_reason": last_try.block_reason if last_try else None,
            }
        )

    open_inqs = (
        await db.execute(
            select(WebsiteInquiry)
            .where(
                WebsiteInquiry.is_converted.is_(False),
                WebsiteInquiry.inquiry_type != "PROBLEM_REPORT",
            )
            .order_by(desc(WebsiteInquiry.id))
            .limit(limit)
        )
    ).scalars().all()
    uncalled_inquiries = []
    for inq in open_inqs:
        if inq.id in called_inq_ids:
            continue
        last_try = latest_inq_attempt.get(inq.id)
        uncalled_inquiries.append(
            {
                "inquiry_id": inq.id,
                "inquiry_type": inq.inquiry_type,
                "full_name": inq.full_name,
                "mobile": inq.mobile,
                "created_at": inq.created_at.isoformat() if inq.created_at else None,
                "last_attempt_status": last_try.status if last_try else "NEVER_ATTEMPTED",
                "last_block_reason": last_try.block_reason if last_try else None,
            }
        )

    return {
        "uncalled_callbacks_count": len(uncalled_callbacks),
        "uncalled_inquiries_count": len(uncalled_inquiries),
        "uncalled_callbacks": uncalled_callbacks,
        "uncalled_inquiries": uncalled_inquiries,
    }


# Real-time 8 kHz 16-bit PCM Adaptive Voice Activity Detection (VAD) tuning
_PCM_BYTES_PER_SEC = 16000  # 8000 samples/sec * 2 bytes/sample (16-bit mono)
_MIN_ONSET_RMS = 700.0  # Minimum RMS to start speech (filters PSTN fan/office hum)
_MIN_CONTINUE_RMS = 480.0  # Hysteresis threshold while user is mid-sentence
_ONSET_NOISE_MULT = 2.0  # Speech must exceed adaptive noise floor by 2.0x
_CONTINUE_NOISE_MULT = 1.45
_MAX_NOISE_FLOOR_RMS = 450.0  # Strict cap so threshold never drifts above ~900 RMS
_ONSET_CONSECUTIVE_CHUNKS = 2  # Require ~200 ms sustained voice before entering speaking state
_END_OF_SPEECH_SILENCE_BYTES = 14400  # ~900 ms pause prevents interrupting natural mid-sentence thinking pauses ("Alwar mein ... highway road par hai")
_MIN_SPEECH_BYTES = 4800  # ~300 ms minimum voiced audio (catches short replies like "Haan", "2BHK")
_MAX_UTTERANCE_BYTES = 144000  # ~9 s hard cap per caller turn
_PRE_ROLL_CHUNKS = 3  # Keep ~300 ms before speech onset
_POST_SPEECH_ECHO_BUFFER_SEC = 0.25  # Snappy echo release after AI finishes speaking


def _pcm16_rms(pcm_bytes: bytes) -> float:
    """Compute root-mean-square energy of 16-bit signed little-endian PCM bytes."""
    n_bytes = len(pcm_bytes) - (len(pcm_bytes) % 2)
    if n_bytes < 2:
        return 0.0
    samples = array.array("h")
    samples.frombytes(pcm_bytes[:n_bytes])
    if not samples:
        return 0.0
    mean_sq = sum(s * s for s in samples) / len(samples)
    return math.sqrt(mean_sq)


async def _stream_tts_audio(
    websocket: WebSocket,
    provider: str,
    stream_sid: str,
    audio_base64: str,
    mark_name: Optional[str] = None,
) -> float:
    """Stream synthesized TTS audio as Exotel/Twilio-compliant raw PCM chunks.

    Also sends an Exotel/Twilio `mark` event after the last chunk so the carrier
    notifies us at the exact moment playback completes on the caller's phone.
    """
    chunks = TelephonyAdapter.wav_base64_to_pcm_chunks(audio_base64, chunk_size=3200)
    total_pcm_bytes = 0
    for chunk_b64 in chunks:
        frame = TelephonyAdapter.build_ws_media_frame(provider, stream_sid, chunk_b64)
        await websocket.send_text(json.dumps(frame))
        total_pcm_bytes += (len(chunk_b64) * 3) // 4

    if mark_name and stream_sid:
        mark_key = "streamSid" if (provider or "").lower() == "twilio" else "stream_sid"
        await websocket.send_text(
            json.dumps({"event": "mark", mark_key: stream_sid, "mark": {"name": mark_name}})
        )

    return total_pcm_bytes / _PCM_BYTES_PER_SEC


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

    # Adaptive VAD & echo-suppression state
    audio_buffer = bytearray()
    pre_roll: deque[bytes] = deque(maxlen=_PRE_ROLL_CHUNKS)
    is_user_speaking = False
    onset_streak = 0
    voiced_bytes = 0
    silence_bytes = 0
    noise_floor_rms = 400.0
    ai_speaking_until = 0.0
    pending_mark: Optional[str] = None
    turn_counter = 0
    finalized = False

    async def _finalize_once(call_status: str = "COMPLETED") -> None:
        nonlocal finalized
        if not finalized and active_call_sid:
            finalized = True
            await orchestrator.finalize_call(call_sid=active_call_sid, call_status=call_status)

    def _reset_vad() -> None:
        nonlocal is_user_speaking, onset_streak, voiced_bytes, silence_bytes
        audio_buffer.clear()
        pre_roll.clear()
        is_user_speaking = False
        onset_streak = 0
        voiced_bytes = 0
        silence_bytes = 0

    try:
        while True:
            raw_text = await websocket.receive_text()
            try:
                message = json.loads(raw_text)
            except Exception:
                continue

            parsed = TelephonyAdapter.parse_ws_event(normalized_provider, message)
            evt = parsed.get("event")

            if evt == "mark":
                # Exotel/Twilio notifies exact playback end -> release echo lock after short 250ms tail
                mark_obj = message.get("mark") or {}
                if pending_mark and mark_obj.get("name") == pending_mark:
                    pending_mark = None
                    ai_speaking_until = time.monotonic() + 0.25
                    _reset_vad()
                continue

            if evt == "start":
                stream_sid = str(parsed.get("stream_sid") or "")
                active_call_sid = str(parsed.get("call_sid") or active_call_sid or "")
                resolved_lead = parsed.get("lead_id") or lead_id
                mobile = str(parsed.get("mobile") or "")

                # Fast path for inbound calls: play pre-cached greeting in <50ms, resolve Exotel/CRM lead in background!
                existing_sess = await orchestrator.session_store.get(active_call_sid) if active_call_sid else None
                if existing_sess:
                    start_res = await orchestrator.start_inbound_session(
                        call_sid=active_call_sid,
                        mobile=mobile,
                        provider=normalized_provider,
                        lead_id=resolved_lead,
                    )
                    active_call_sid = start_res["call_sid"]
                    greeting_b64 = start_res.get("audio_base64", "")
                else:
                    import uuid as _uuid
                    from app.services.sarvam_voice.session_store import CallSessionState

                    active_call_sid = active_call_sid or f"sarvam-in-{_uuid.uuid4().hex[:12]}"
                    greeting_text, greeting_b64 = await orchestrator.get_instant_cached_greeting()
                    fast_session = CallSessionState(
                        call_sid=active_call_sid,
                        lead_id=resolved_lead,
                        mobile=mobile,
                        direction="INBOUND",
                        provider=normalized_provider,
                        caller_reason="INBOUND_CALL",
                        status="IN_PROGRESS",
                    )
                    fast_session.append_turn("assistant", greeting_text)
                    await orchestrator.session_store.save(fast_session)

                    # Enrich Exotel caller mobile, CRM Lead & VoiceCallLog concurrently while greeting plays
                    asyncio.create_task(
                        orchestrator.enrich_session_background(
                            call_sid=active_call_sid,
                            mobile=mobile,
                            provider=normalized_provider,
                            lead_id=resolved_lead,
                        )
                    )

                _reset_vad()

                if greeting_b64:
                    turn_counter += 1
                    mark_id = f"ai_turn_{turn_counter}"
                    pending_mark = mark_id
                    dur_sec = await _stream_tts_audio(
                        websocket, normalized_provider, stream_sid, greeting_b64, mark_name=mark_id
                    )
                    # Fallback safety window in case carrier doesn't echo mark
                    ai_speaking_until = time.monotonic() + dur_sec + _POST_SPEECH_ECHO_BUFFER_SEC

            elif evt == "media":
                if not active_call_sid:
                    start_res = await orchestrator.start_inbound_session(
                        provider=normalized_provider,
                        lead_id=lead_id,
                    )
                    active_call_sid = start_res["call_sid"]

                chunk = parsed.get("audio_bytes") or b""
                text_input = parsed.get("text")

                # Simulator text shortcut (used in automated tests & dry-runs)
                if text_input:
                    turn_res = await orchestrator.process_turn(
                        call_sid=active_call_sid,
                        user_text=text_input,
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
                    continue

                if not chunk:
                    continue

                # Ignore incoming echo/line-noise while Exotel is still playing AI's speech
                if time.monotonic() < ai_speaking_until:
                    continue
                pending_mark = None

                rms = _pcm16_rms(chunk)
                onset_thresh = max(_MIN_ONSET_RMS, noise_floor_rms * _ONSET_NOISE_MULT)
                continue_thresh = max(_MIN_CONTINUE_RMS, noise_floor_rms * _CONTINUE_NOISE_MULT)

                if not is_user_speaking:
                    if rms >= onset_thresh:
                        onset_streak += 1
                        pre_roll.append(chunk)
                        if onset_streak >= _ONSET_CONSECUTIVE_CHUNKS:
                            is_user_speaking = True
                            for prev in pre_roll:
                                audio_buffer.extend(prev)
                            voiced_bytes = len(audio_buffer)
                            silence_bytes = 0
                            pre_roll.clear()
                    else:
                        onset_streak = 0
                        # Adapt noise floor slowly to room/PSTN ambient level (strictly capped at 450 RMS)
                        noise_floor_rms = min(_MAX_NOISE_FLOOR_RMS, (noise_floor_rms * 0.92) + (rms * 0.08))
                        pre_roll.append(chunk)
                    continue

                # Already in speaking state
                audio_buffer.extend(chunk)
                if rms >= continue_thresh:
                    voiced_bytes += len(chunk)
                    silence_bytes = 0
                else:
                    silence_bytes += len(chunk)

                # End-of-turn: user spoke enough AND paused ~900ms (or hit 10s cap)
                turn_ready = (
                    voiced_bytes >= _MIN_SPEECH_BYTES
                    and (
                        silence_bytes >= _END_OF_SPEECH_SILENCE_BYTES
                        or len(audio_buffer) >= _MAX_UTTERANCE_BYTES
                    )
                )
                if not turn_ready:
                    if silence_bytes >= _END_OF_SPEECH_SILENCE_BYTES and voiced_bytes < _MIN_SPEECH_BYTES:
                        _reset_vad()
                    continue

                pcm_payload = bytes(audio_buffer)
                _reset_vad()

                # Instantly play pre-cached micro-filler ("Ji, main note kar rahi hoon...") while STT+LLM+TTS run!
                filler_b64 = orchestrator.get_cached_filler_audio(turn_counter)
                filler_dur = 0.0
                if filler_b64:
                    filler_dur = await _stream_tts_audio(
                        websocket, normalized_provider, stream_sid, filler_b64
                    )
                    ai_speaking_until = time.monotonic() + filler_dur + 0.15

                turn_res = await orchestrator.process_turn(
                    call_sid=active_call_sid,
                    audio_bytes=pcm_payload,
                    audio_mime="audio/pcm",
                    synthesize_audio=True,
                )
                caller_text = str(turn_res.get("caller_text") or "").strip()
                logger.info(
                    "[sarvam_voice] call=%s floor=%.0f bytes=%d caller=%r",
                    active_call_sid,
                    noise_floor_rms,
                    len(pcm_payload),
                    caller_text[:120],
                )
                if not turn_res.get("success") or len(caller_text) < 3:
                    continue

                if turn_res.get("audio_base64"):
                    remaining_filler = max(0.0, ai_speaking_until - time.monotonic())
                    turn_counter += 1
                    mark_id = f"ai_turn_{turn_counter}"
                    pending_mark = mark_id
                    dur_sec = await _stream_tts_audio(
                        websocket, normalized_provider, stream_sid, turn_res["audio_base64"], mark_name=mark_id
                    )
                    ai_speaking_until = time.monotonic() + remaining_filler + dur_sec + _POST_SPEECH_ECHO_BUFFER_SEC
                else:
                    dur_sec = 0.0

                if turn_res.get("should_end_call"):
                    # Persist lead, transcript & AI log immediately so hangup mid-goodbye never loses CRM data
                    await _finalize_once("COMPLETED")
                    if dur_sec > 0:
                        await asyncio.sleep(min(dur_sec + 1.2, 14.0))
                    await websocket.close(code=1000)
                    return

            elif evt == "stop":
                await _finalize_once("COMPLETED")
                break

    except WebSocketDisconnect:
        logger.info("Voice WebSocket disconnected (provider=%s, call_sid=%s)", normalized_provider, active_call_sid)
        await _finalize_once("COMPLETED")
    except Exception as exc:
        logger.exception("Voice WebSocket error (call_sid=%s): %s", active_call_sid, exc)
        await _finalize_once("FAILED")
