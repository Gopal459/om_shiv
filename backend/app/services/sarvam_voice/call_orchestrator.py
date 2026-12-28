"""End-to-End Call Orchestrator for Sarvam AI Voice Calling Service (Option A).

Coordinates:
1. Outbound & Inbound call session creation (Redis / memory store).
2. Opening Hinglish greeting synthesis via Sarvam Bulbul TTS.
3. Real-time turn processing:
   - Audio -> Sarvam Saaras STT
   - Live verified property lookup (crm_tools)
   - Conversational reply -> Sarvam LLM
   - Reply -> Sarvam Bulbul TTS
4. Call completion -> automatic CRM sync via VoiceCallingAgent.process_call_transcript()
   (LeadActivity, LeadQualificationAgent 0-100 score, PR-XXXX creator code attribution,
    and opt-out recording when caller says STOP / BAND KARO).
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.leads import Lead
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.sarvam_voice.config import SarvamVoiceConfig, get_sarvam_voice_config
from app.services.sarvam_voice.crm_tools import find_lead_by_mobile
from app.services.sarvam_voice.prompts import build_opening_greeting
from app.services.sarvam_voice.sarvam_llm import SarvamLLMService
from app.services.sarvam_voice.sarvam_stt import SarvamSTTService
from app.services.sarvam_voice.sarvam_tts import SarvamTTSService
from app.services.sarvam_voice.session_store import CallSessionState, CallSessionStore
from app.services.sarvam_voice.telephony_adapter import TelephonyAdapter

logger = logging.getLogger(__name__)


# In-process cache for instant (<50ms) greeting & micro-filler audio keyed by (tts_provider, speaker, text)
_GREETING_AUDIO_CACHE: Dict[tuple[str, str, str], str] = {}

_INSTANT_FILLER_PHRASES = [
    "जी, मैं नोट कर रही हूँ।",
    "जी, बिल्कुल।",
    "अच्छा जी, नोट कर रही हूँ।",
]


class SarvamCallOrchestrator:
    """Main orchestrator inside backend/app/services/sarvam_voice/."""

    def __init__(
        self,
        db: Optional[AsyncSession] = None,
        config: Optional[SarvamVoiceConfig] = None,
        stt: Optional[SarvamSTTService] = None,
        tts: Optional[SarvamTTSService] = None,
        llm: Optional[SarvamLLMService] = None,
        telephony: Optional[TelephonyAdapter] = None,
        session_store: Optional[CallSessionStore] = None,
        mock: Optional[bool] = None,
    ):
        self.db = db
        self.config = config or get_sarvam_voice_config()
        self.stt = stt or SarvamSTTService(config=self.config, mock=mock)
        self.tts = tts or SarvamTTSService(config=self.config, mock=mock)
        self.llm = llm or SarvamLLMService(config=self.config, mock=mock)
        self.telephony = telephony or TelephonyAdapter(config=self.config, mock=mock)
        self.session_store = session_store or CallSessionStore()

    async def start_outbound_call(
        self,
        to_mobile: str,
        lead_id: Optional[str] = None,
        lead_name: Optional[str] = None,
        caller_reason: str = "NEW_LEAD_QUALIFICATION",
        callback_url: Optional[str] = None,
        provider_override: Optional[str] = None,
        callback_id: Optional[int] = None,
        inquiry_id: Optional[int] = None,
        property_interest: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Dispatch an outbound telephony call and initialize its Sarvam call session."""
        tracking_field = (
            lead_id
            or (f"CB-{callback_id}" if callback_id else None)
            or (f"INQ-{inquiry_id}" if inquiry_id else None)
        )
        dispatch_res = await self.telephony.dispatch_outbound_call(
            to_mobile=to_mobile,
            lead_id=tracking_field,
            callback_url=callback_url,
            provider_override=provider_override,
        )

        call_sid = dispatch_res.get("call_sid") or f"sarvam-call-{uuid.uuid4().hex[:12]}"
        resolved_interest = property_interest
        if self.db is not None and (property_interest or callback_id or inquiry_id):
            from app.services.sarvam_voice.crm_tools import resolve_spoken_property_details

            prop_details = await resolve_spoken_property_details(
                self.db,
                property_interest=property_interest,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
            )
            resolved_interest = prop_details.get("summary") or property_interest

        greeting_text = build_opening_greeting(
            lead_name=lead_name,
            caller_reason=caller_reason,
            property_interest=resolved_interest,
        )

        session = CallSessionState(
            call_sid=call_sid,
            lead_id=lead_id,
            callback_id=callback_id,
            inquiry_id=inquiry_id,
            property_interest=resolved_interest,
            mobile=to_mobile,
            lead_name=lead_name,
            direction="OUTBOUND",
            provider=dispatch_res.get("provider") or self.config.telephony_provider,
            caller_reason=caller_reason,
            status="QUEUED" if dispatch_res.get("success") else "FAILED",
        )
        session.append_turn("assistant", greeting_text)
        await self.session_store.save(session)

        # Pre-synthesize outbound greeting while phone is ringing so playback is instant (<50ms) on pickup
        if dispatch_res.get("success") and not self.tts.mock:
            async def _warm_outbound() -> None:
                try:
                    ck = (
                        self.config.tts_provider,
                        self.config.edge_tts_voice if self.config.tts_provider == "edge" else self.config.tts_speaker,
                        greeting_text,
                    )
                    if ck not in _GREETING_AUDIO_CACHE:
                        t_res = await self.tts.synthesize_speech(greeting_text)
                        if t_res.get("audio_base64"):
                            _GREETING_AUDIO_CACHE[ck] = t_res["audio_base64"]
                except Exception:
                    pass

            try:
                asyncio.get_running_loop().create_task(_warm_outbound())
            except RuntimeError:
                pass

        return {
            **dispatch_res,
            "call_sid": call_sid,
            "callback_id": callback_id,
            "inquiry_id": inquiry_id,
            "opening_greeting": greeting_text,
            "engine": "sarvam_voice",
        }

    async def start_inbound_session(
        self,
        call_sid: Optional[str] = None,
        mobile: str = "",
        provider: str = "exotel",
        lead_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Start a live call session (inbound or WebSocket-connected outbound) and synthesize greeting."""
        resolved_sid = call_sid or f"sarvam-in-{uuid.uuid4().hex[:12]}"
        existing = await self.session_store.get(resolved_sid)
        if existing:
            existing.status = "IN_PROGRESS"
            await self.session_store.save(existing)
            greeting = (
                existing.turns[0]["content"]
                if existing.turns
                else build_opening_greeting(lead_name=existing.lead_name, caller_reason=existing.caller_reason)
            )
            ck = (
                self.config.tts_provider,
                self.config.edge_tts_voice if self.config.tts_provider == "edge" else self.config.tts_speaker,
                greeting,
            )
            audio_b64 = _GREETING_AUDIO_CACHE.pop(ck, None)
            if not audio_b64:
                tts_res = await self.tts.synthesize_speech(greeting)
                audio_b64 = tts_res.get("audio_base64", "")
            return {
                "call_sid": resolved_sid,
                "lead_id": existing.lead_id,
                "greeting_text": greeting,
                "audio_base64": audio_b64,
                "session": existing.to_dict(),
            }

        lead_name: Optional[str] = None
        resolved_lead_id = lead_id
        resolved_mobile = (mobile or "").strip()

        # Exotel AgentStream start events sometimes omit caller 'from'; fetch via Call Details API
        if not resolved_mobile and resolved_sid and provider.lower() == "exotel":
            meta = await self.telephony.fetch_exotel_call_metadata(resolved_sid)
            resolved_mobile = str(meta.get("from") or "").strip()

        if self.db is not None:
            if resolved_lead_id:
                lead = (
                    await self.db.execute(select(Lead).where(Lead.lead_id == resolved_lead_id))
                ).scalar_one_or_none()
                if lead:
                    lead_name = getattr(lead, "name", None) or getattr(lead, "full_name", None)
            elif resolved_mobile:
                lead = await find_lead_by_mobile(self.db, resolved_mobile)
                if lead:
                    resolved_lead_id = lead.lead_id
                    lead_name = getattr(lead, "name", None) or getattr(lead, "full_name", None)
                else:
                    resolved_lead_id = await self._ensure_inbound_lead(
                        mobile=resolved_mobile,
                        call_sid=resolved_sid,
                        provider=provider,
                    )

        greeting = build_opening_greeting(lead_name=lead_name, caller_reason="INBOUND_CALL")
        session = CallSessionState(
            call_sid=resolved_sid,
            lead_id=resolved_lead_id,
            mobile=resolved_mobile,
            lead_name=lead_name,
            direction="INBOUND",
            provider=provider,
            caller_reason="INBOUND_CALL",
            status="IN_PROGRESS",
        )
        session.append_turn("assistant", greeting)
        await self.session_store.save(session)

        # Synthesize (or serve cached) greeting and record IN_PROGRESS log in parallel
        cache_key = (
            self.config.tts_provider,
            self.config.edge_tts_voice if self.config.tts_provider == "edge" else self.config.tts_speaker,
            greeting,
        )
        cached_b64 = _GREETING_AUDIO_CACHE.get(cache_key)

        async def _log_in_progress() -> None:
            if self.db is not None:
                from app.services.sarvam_voice.call_tracker import upsert_voice_call_progress

                await upsert_voice_call_progress(
                    self.db,
                    call_sid=resolved_sid,
                    mobile=resolved_mobile,
                    status="IN_PROGRESS",
                    direction="INBOUND",
                    lead_id=resolved_lead_id,
                    customer_name=lead_name,
                    caller_reason="INBOUND_CALL",
                    provider=provider,
                )

        if cached_b64:
            await _log_in_progress()
            audio_b64 = cached_b64
        else:
            tts_res, _ = await asyncio.gather(
                self.tts.synthesize_speech(greeting),
                _log_in_progress(),
            )
            audio_b64 = tts_res.get("audio_base64", "")
            if audio_b64 and not lead_name and len(_GREETING_AUDIO_CACHE) < 16:
                _GREETING_AUDIO_CACHE[cache_key] = audio_b64

        return {
            "call_sid": resolved_sid,
            "lead_id": resolved_lead_id,
            "greeting_text": greeting,
            "audio_base64": audio_b64,
            "session": session.to_dict(),
        }

    async def get_instant_cached_greeting(self) -> tuple[str, str]:
        """Return (greeting_text, audio_base64) for generic inbound greeting, cached in memory for <50ms start."""
        greeting = build_opening_greeting(lead_name=None, caller_reason="INBOUND_CALL")
        cache_key = (
            self.config.tts_provider,
            self.config.edge_tts_voice if self.config.tts_provider == "edge" else self.config.tts_speaker,
            greeting,
        )
        cached = _GREETING_AUDIO_CACHE.get(cache_key)
        if cached:
            return greeting, cached
        tts_res = await self.tts.synthesize_speech(greeting)
        audio_b64 = tts_res.get("audio_base64", "")
        if audio_b64:
            _GREETING_AUDIO_CACHE[cache_key] = audio_b64
        return greeting, audio_b64

    async def prewarm_audio_cache(self) -> None:
        """Pre-synthesize opening greeting and short natural fillers into RAM at startup."""
        await self.get_instant_cached_greeting()
        speaker = self.config.edge_tts_voice if self.config.tts_provider == "edge" else self.config.tts_speaker
        for phrase in _INSTANT_FILLER_PHRASES:
            ck = (self.config.tts_provider, speaker, phrase)
            if ck not in _GREETING_AUDIO_CACHE:
                t_res = await self.tts.synthesize_speech(phrase)
                if t_res.get("audio_base64"):
                    _GREETING_AUDIO_CACHE[ck] = t_res["audio_base64"]

    def get_cached_filler_audio(self, turn_index: int = 0) -> str:
        """Return pre-cached filler WAV base64 synchronously (<1ms) if warmed, else empty string."""
        speaker = self.config.edge_tts_voice if self.config.tts_provider == "edge" else self.config.tts_speaker
        phrase = _INSTANT_FILLER_PHRASES[turn_index % len(_INSTANT_FILLER_PHRASES)]
        return _GREETING_AUDIO_CACHE.get((self.config.tts_provider, speaker, phrase), "")

    async def enrich_session_background(
        self,
        *,
        call_sid: str,
        mobile: str = "",
        provider: str = "exotel",
        lead_id: Optional[str] = None,
    ) -> None:
        """Resolve Exotel caller ID, CRM lead, and VoiceCallLog AFTER instant greeting starts playing."""
        try:
            session = await self.session_store.get(call_sid)
            if not session:
                return

            resolved_mobile = (mobile or session.mobile or "").strip()
            if not resolved_mobile and call_sid and provider.lower() == "exotel":
                meta = await self.telephony.fetch_exotel_call_metadata(call_sid)
                resolved_mobile = str(meta.get("from") or "").strip()

            resolved_lead_id = lead_id or session.lead_id
            lead_name = session.lead_name

            if self.db is not None:
                from app.db.session import AsyncSessionLocal
                from app.services.sarvam_voice.call_tracker import upsert_voice_call_progress

                async with AsyncSessionLocal() as bg_db:
                    if resolved_lead_id:
                        lead = (
                            await bg_db.execute(select(Lead).where(Lead.lead_id == resolved_lead_id))
                        ).scalar_one_or_none()
                        if lead:
                            lead_name = getattr(lead, "name", None) or getattr(lead, "full_name", None)
                    elif resolved_mobile:
                        lead = await find_lead_by_mobile(bg_db, resolved_mobile)
                        if lead:
                            resolved_lead_id = lead.lead_id
                            lead_name = getattr(lead, "name", None) or getattr(lead, "full_name", None)
                        else:
                            # Create new inbound lead cleanly on bg_db
                            orig_db = self.db
                            self.db = bg_db
                            try:
                                resolved_lead_id = await self._ensure_inbound_lead(
                                    mobile=resolved_mobile,
                                    call_sid=call_sid,
                                    provider=provider,
                                )
                            finally:
                                self.db = orig_db

                    await upsert_voice_call_progress(
                        bg_db,
                        call_sid=call_sid,
                        mobile=resolved_mobile,
                        status="IN_PROGRESS",
                        direction=session.direction,
                        lead_id=resolved_lead_id,
                        callback_id=session.callback_id,
                        inquiry_id=session.inquiry_id,
                        customer_name=lead_name,
                        caller_reason=session.caller_reason,
                        provider=provider,
                    )

            # Re-read latest session before updating so we never clobber caller turns
            latest = await self.session_store.get(call_sid) or session
            if resolved_mobile:
                latest.mobile = resolved_mobile
            if resolved_lead_id:
                latest.lead_id = resolved_lead_id
            if lead_name:
                latest.lead_name = lead_name
            await self.session_store.save(latest)
        except Exception as exc:
            logger.warning("[sarvam_voice] Background session enrichment failed for %s: %s", call_sid, exc)

    async def process_turn(
        self,
        call_sid: str,
        user_text: Optional[str] = None,
        audio_bytes: Optional[bytes] = None,
        audio_mime: str = "audio/wav",
        synthesize_audio: bool = True,
    ) -> Dict[str, Any]:
        """Process one caller turn: Audio -> Saaras STT -> Live CRM Lookup -> Sarvam LLM -> Bulbul TTS."""
        session = await self.session_store.get(call_sid)
        if not session:
            session = CallSessionState(call_sid=call_sid, status="IN_PROGRESS")

        t0 = time.perf_counter()
        transcript_text = (user_text or "").strip()
        stt_meta: Optional[Dict[str, Any]] = None
        if not transcript_text and audio_bytes:
            stt_meta = await self.stt.transcribe_audio(audio_bytes, mime_type=audio_mime)
            transcript_text = str(stt_meta.get("transcript") or "").strip()
        t_stt = time.perf_counter() - t0

        if not transcript_text:
            return {
                "success": False,
                "call_sid": call_sid,
                "error": "No speech transcript detected in turn.",
            }

        # Fast lead-capture mode: zero blocking DB lookup; pass in-memory inquired property details if available
        t1 = time.perf_counter()
        in_mem_ctx = (
            f"INQUIRED_PROPERTY: {session.property_interest}"
            if session.property_interest
            else None
        )
        llm_res = await self.llm.generate_reply(
            conversation_history=session.turns,
            user_text=transcript_text,
            crm_context=in_mem_ctx,
        )
        t_llm = time.perf_counter() - t1
        reply_text = str(llm_res.get("reply") or "")
        signals = llm_res.get("signals") or {}
        should_end_call = bool(llm_res.get("should_end_call", False))

        session.status = "IN_PROGRESS"
        session.append_turn("user", transcript_text)
        session.append_turn("assistant", reply_text)

        if signals.get("creator_code") and not session.creator_code:
            session.creator_code = signals["creator_code"]
        if signals.get("opt_out"):
            session.opted_out = True
        if signals.get("escalate_human"):
            session.escalated_to_human = True

        # Run Redis session save and TTS synthesis in parallel so session I/O never delays audio
        t2 = time.perf_counter()
        tts_res: Dict[str, Any] = {}
        if synthesize_audio and reply_text:
            _, tts_res = await asyncio.gather(
                self.session_store.save(session),
                self.tts.synthesize_speech(reply_text),
            )
        else:
            await self.session_store.save(session)
        t_tts = time.perf_counter() - t2

        # Record instant TRAI opt-out in CustomerConsent if caller asked to stop
        if session.opted_out and self.db is not None and session.mobile:
            try:
                guardrails = SafetyGuardrailsService(self.db)
                await guardrails.record_opt_out(session.mobile, channel="VOICE", source="SARVAM_VOICE_CALL")
            except Exception as exc:
                logger.warning("Failed to persist voice opt-out for %s: %s", session.mobile, exc)

        logger.info(
            "[sarvam_voice] TIMING call=%s stt=%.2fs(%s) llm=%.2fs(%s) tts=%.2fs(%s) total=%.2fs",
            call_sid,
            t_stt,
            (stt_meta or {}).get("provider") or "text",
            t_llm,
            llm_res.get("provider") or llm_res.get("model"),
            t_tts,
            tts_res.get("provider") or "none",
            time.perf_counter() - t0,
        )

        return {
            "success": True,
            "call_sid": call_sid,
            "caller_text": transcript_text,
            "reply_text": reply_text,
            "audio_base64": tts_res.get("audio_base64", ""),
            "should_end_call": should_end_call,
            "signals": signals,
            "stt": stt_meta,
            "llm_model": llm_res.get("model"),
            "tts_model": tts_res.get("model"),
            "timing": {"stt": round(t_stt, 2), "llm": round(t_llm, 2), "tts": round(t_tts, 2)},
        }

    async def finalize_call(
        self,
        call_sid: str,
        call_status: str = "COMPLETED",
        recording_url: Optional[str] = None,
        call_duration: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Finalize call session and sync full transcript to existing VoiceCallingAgent & CRM."""
        session = await self.session_store.get(call_sid)
        if not session:
            return {"success": False, "call_sid": call_sid, "error": "Call session not found"}

        session.status = call_status
        session.ended_at = datetime.now(timezone.utc).isoformat()
        if recording_url:
            session.recording_url = recording_url

        # Backfill mobile & recording_url from Exotel Call Details API if missing
        if session.provider.lower() == "exotel" and (not session.mobile or not session.recording_url):
            meta = await self.telephony.fetch_exotel_call_metadata(call_sid)
            if not session.mobile and meta.get("from"):
                session.mobile = str(meta["from"])
            if not session.recording_url and meta.get("recording_url"):
                session.recording_url = str(meta["recording_url"])

        await self.session_store.save(session)

        full_transcript = session.build_transcript_text()
        duration = call_duration if call_duration is not None else session.duration_seconds()

        crm_sync_result: Optional[Dict[str, Any]] = None
        conversion_result: Optional[Dict[str, Any]] = None
        if self.db is not None:
            from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
            from app.services.sarvam_voice.conversion_service import apply_post_call_auto_conversion

            try:
                # Clear any aborted/stale transaction state from long-lived WebSocket queries (critical on PostgreSQL)
                await self.db.rollback()

                # 1. For Callback / WebsiteInquiry / Existing Lead calls, run Option 1 auto-conversion
                if session.callback_id or session.inquiry_id:
                    conversion_result = await apply_post_call_auto_conversion(
                        self.db,
                        transcript=full_transcript,
                        call_duration=duration,
                        recording_url=session.recording_url,
                        lead_id=session.lead_id,
                        callback_id=session.callback_id,
                        inquiry_id=session.inquiry_id,
                        mobile=session.mobile,
                        lead_name=session.lead_name,
                        opted_out=session.opted_out,
                    )
                    if conversion_result.get("lead_id") and not session.lead_id:
                        session.lead_id = str(conversion_result["lead_id"])
                        await self.session_store.save(session)
                elif not session.lead_id and session.mobile:
                    # Pure inbound unknown caller -> create/dedup Lead directly
                    session.lead_id = await self._ensure_inbound_lead(
                        mobile=session.mobile,
                        call_sid=call_sid,
                        provider=session.provider,
                        creator_code=session.creator_code,
                    )
                    if session.lead_id:
                        await self.session_store.save(session)

                # 2. Persist VOICE_CALL transcript, recording, AI log & LeadQualificationAgent scoring
                if session.lead_id:
                    agent = VoiceCallingAgent(self.db)
                    crm_sync_result = await agent.process_call_transcript(
                        lead_id=session.lead_id,
                        transcript=full_transcript,
                        call_duration=duration,
                        recording_url=session.recording_url,
                    )
                    # 3. For Meta / Direct Leads that became HOT on the call, auto-create Opportunity (Option 1)
                    if not conversion_result:
                        conversion_result = await apply_post_call_auto_conversion(
                            self.db,
                            transcript=full_transcript,
                            call_duration=duration,
                            recording_url=session.recording_url,
                            lead_id=session.lead_id,
                            mobile=session.mobile,
                            lead_name=session.lead_name,
                            opted_out=session.opted_out,
                            qual_res=(crm_sync_result or {}).get("qualification"),
                        )
                    logger.info(
                        "[sarvam_voice] Finalized call %s -> Lead %s synced (success=%s, conversion=%s)",
                        call_sid,
                        session.lead_id,
                        (crm_sync_result or {}).get("success"),
                        (conversion_result or {}).get("action"),
                    )

                # 4. Always update persistent VoiceCallLog with final status, duration, recording, transcript & conversion
                from app.services.sarvam_voice.call_tracker import upsert_voice_call_progress

                await upsert_voice_call_progress(
                    self.db,
                    call_sid=call_sid,
                    mobile=session.mobile,
                    status=session.status,
                    direction=session.direction,
                    lead_id=session.lead_id,
                    callback_id=session.callback_id,
                    inquiry_id=session.inquiry_id,
                    customer_name=session.lead_name,
                    caller_reason=session.caller_reason,
                    provider=session.provider,
                    duration_seconds=duration,
                    recording_url=session.recording_url,
                    transcript=full_transcript,
                    lead_tier=(conversion_result or {}).get("tier"),
                    conversion_action=(conversion_result or {}).get("action"),
                    opportunity_id=(conversion_result or {}).get("opportunity_id"),
                    opportunity_code=(conversion_result or {}).get("opportunity_code"),
                    ended=True,
                )
            except Exception as exc:
                logger.exception("[sarvam_voice] CRM sync failed on finalize_call %s: %s", call_sid, exc)
                try:
                    await self.db.rollback()
                except Exception:
                    pass

        return {
            "success": True,
            "call_sid": call_sid,
            "lead_id": session.lead_id,
            "callback_id": session.callback_id,
            "inquiry_id": session.inquiry_id,
            "status": session.status,
            "call_duration": duration,
            "turn_count": len(session.turns),
            "transcript": full_transcript,
            "creator_code": session.creator_code,
            "opted_out": session.opted_out,
            "escalated_to_human": session.escalated_to_human,
            "crm_sync": crm_sync_result,
            "conversion": conversion_result,
        }

    async def _ensure_inbound_lead(
        self,
        mobile: str,
        call_sid: str,
        provider: str = "exotel",
        creator_code: Optional[str] = None,
    ) -> Optional[str]:
        """Auto-create or deduplicate a CRM Lead for new inbound Sarvam voice callers."""
        if self.db is None or not mobile:
            return None
        try:
            import re as _re
            from app.services.intake_service import intake_service

            digits = _re.sub(r"\D", "", mobile)
            clean_mobile = digits[-10:] if len(digits) >= 10 else digits
            if len(clean_mobile) < 10:
                return None

            res = await intake_service.create_or_dedup_lead(
                db=self.db,
                source="AI_VOICE_CALL",
                full_name=f"Voice Caller {clean_mobile[-4:]}",
                mobile=clean_mobile,
                preferred_city="Alwar",
                idempotency_key=f"voice:{call_sid}",
                referral_code=creator_code,
                source_channel="VOICE",
                source_detail=f"Inbound Sarvam AI Call ({provider})",
                consent_flag=True,
            )
            lead_id = res.get("lead_id")
            logger.info("[sarvam_voice] Inbound caller %s linked to CRM Lead %s", clean_mobile, lead_id)
            return str(lead_id) if lead_id else None
        except Exception as exc:
            logger.warning("[sarvam_voice] Failed to auto-create CRM lead for %s: %s", mobile, exc)
            return None
