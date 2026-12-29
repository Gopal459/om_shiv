"""Agent 13: AI Voice Calling Agent (Exotel Contract & TRAI Pre-Dial Gate).

Responsible for:
- Pre-Dial Gate 1: TRAI Quiet Hours enforcement (21:00 - 09:00 IST).
- Pre-Dial Gate 2: Customer Consent verification (channel: VOICE).
- Pre-Dial Gate 3: Feature flag mode enforcement (DISABLED, SHADOW, LIVE).
- Outbound Call Dispatch via Exotel Telephony.
- Speech-to-Text transcript ingestion and lead qualification parsing via LeadQualificationAgent.
- Audit logging (AIAgentExecutionLog) and CRM LeadActivity tracking.
"""

from __future__ import annotations
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, List

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.leads import Lead, LeadActivity, TblLead
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.ai.telephony_client import ExotelTelephonyClient
from app.services.ai.agents.lead_qualification_agent import LeadQualificationAgent
from app.workers.sla_worker import is_quiet_hours

logger = logging.getLogger(__name__)

IST = timezone(timedelta(hours=5, minutes=30))


class VoiceCallingAgent:
    """Agent 13: AI Voice Calling Agent."""

    def __init__(
        self,
        db: AsyncSession,
        telephony_client: Optional[Any] = None,
        guardrails: Optional[SafetyGuardrailsService] = None,
        lead_qualification_agent: Optional[LeadQualificationAgent] = None,
    ):
        self.db = db
        self.guardrails = guardrails or SafetyGuardrailsService(db)
        self._custom_telephony_client = telephony_client is not None
        self.telephony_client = telephony_client or ExotelTelephonyClient()
        self.lead_qualification_agent = (
            lead_qualification_agent
            or LeadQualificationAgent(db, guardrails=self.guardrails)
        )
        self.agent_name = "voice_calling_agent"

    async def _is_admin_created_lead(self, lead: Lead) -> bool:
        """Return True if the lead was manually created or bulk-imported from Admin CRM."""
        src_channel = (getattr(lead, "source_channel", None) or "").strip().upper()
        if src_channel in ("ADMIN", "CRM_ADMIN", "ADMIN_IMPORT"):
            return True

        src = (getattr(lead, "source", None) or "").strip().upper()
        if src in ("ADMIN", "CRM_ADMIN", "BULK_IMPORT") or src.startswith("SOURCE_"):
            return True

        try:
            create_by = (
                await self.db.execute(
                    select(TblLead.create_by)
                    .where(
                        TblLead.lead_unique_id == lead.lead_id,
                        TblLead.deleted_at.is_(None),
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            actor = (str(create_by or "")).strip().upper()
            if actor and actor not in ("SYSTEM", "WEBSITE", "AI", "META", "PUBLIC", "PORTAL", "AUTO"):
                return True
        except Exception:
            pass
        return False

    async def trigger_outbound_call(
        self,
        lead_id: Optional[str] = None,
        caller_reason: str = "NEW_LEAD_QUALIFICATION",
        bypass_quiet_hours: bool = False,
        check_time: Optional[datetime] = None,
        mobile: Optional[str] = None,
        lead_name: Optional[str] = None,
        callback_id: Optional[int] = None,
        inquiry_id: Optional[int] = None,
        property_interest: Optional[str] = None,
        allow_recall: bool = False,
        engine_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Evaluates 3 pre-dial gates and triggers outbound call if permitted.

        Supports dialing either an existing CRM `lead_id` OR a pre-conversion
        Website Callback (`callback_id`) / Website Inquiry (`inquiry_id`) by `mobile`.

        Gate 1: Check quiet hours (21:00 - 09:00 IST). Returns status="BLOCKED_QUIET_HOURS" if active.
        Gate 2: Check consent (guardrails.verify_consent(mobile, "VOICE")). Returns status="BLOCKED_NO_CONSENT" if False.
        Gate 3: Check feature flag mode:
          - DISABLED: Returns status="BLOCKED_FLAG", call_dispatched=False.
          - SHADOW: Logs intent with status="SHADOW_LOGGED", call_dispatched=False, no network call.
          - LIVE: Dispatches via telephony_client/SarvamCallOrchestrator and logs status="SUCCESS", call_dispatched=True.
        """
        lead = None
        target_mobile = (mobile or "").strip()
        target_name = lead_name

        if lead_id:
            stmt = select(Lead).where(Lead.lead_id == lead_id)
            res = await self.db.execute(stmt)
            lead = res.scalar_one_or_none()
            if not lead:
                logger.warning("VoiceCallingAgent: Lead %s not found", lead_id)
                return {
                    "status": "ERROR",
                    "lead_id": lead_id,
                    "error": f"Lead {lead_id} not found in database.",
                    "call_dispatched": False,
                }
            target_mobile = lead.mobile
            target_name = target_name or getattr(lead, "name", None) or getattr(lead, "full_name", None)

        if not target_mobile:
            return {
                "status": "ERROR",
                "lead_id": lead_id,
                "error": "Target mobile number is required for outbound voice call.",
                "call_dispatched": False,
            }

        # Helper to persist every outbound call attempt (dialed, blocked, shadow, failed) in voice_call_logs
        async def _track(
            call_status: str,
            *,
            call_sid: Optional[str] = None,
            reason: Optional[str] = None,
            provider: Optional[str] = None,
        ) -> None:
            from app.services.sarvam_voice.call_tracker import record_voice_call_attempt

            await record_voice_call_attempt(
                self.db,
                mobile=target_mobile,
                status=call_status,
                direction="OUTBOUND",
                call_sid=call_sid,
                lead_id=lead_id,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
                customer_name=target_name,
                caller_reason=caller_reason,
                block_reason=reason,
                provider=provider,
            )

        # Pre-Dial Gate -1: Admin-created / Bulk-imported leads must NEVER receive AI outbound calls
        if lead is not None and await self._is_admin_created_lead(lead):
            admin_reason = "Admin-created or bulk-imported leads are excluded from AI voice calls."
            mode = await self.guardrails.get_agent_mode(self.agent_name)
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="VOICE",
                mode=mode,
                trigger_event=caller_reason,
                input_summary=f"Mobile: {target_mobile}, Reason: {caller_reason}, Source={lead.source}, Channel={lead.source_channel}",
                output_response=f"Call suppressed: {admin_reason}",
                status="BLOCKED_ADMIN_LEAD",
                error_message=admin_reason,
            )
            await _track("BLOCKED_ADMIN_LEAD", reason=admin_reason)
            return {
                "status": "BLOCKED_ADMIN_LEAD",
                "lead_id": lead_id,
                "call_dispatched": False,
                "reason": admin_reason,
            }

        # Pre-Dial Gate 0: Already-Called Duplicate Guard (skip if same callback/inquiry already called, or same mobile completed within 24h)
        if not allow_recall:
            from app.models.voice_calls import VoiceCallLog

            already_reason: Optional[str] = None
            if callback_id is not None:
                prev_cb = (
                    await self.db.execute(
                        select(VoiceCallLog.id)
                        .where(
                            VoiceCallLog.callback_id == callback_id,
                            VoiceCallLog.status.in_(("COMPLETED", "IN_PROGRESS", "QUEUED")),
                        )
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if prev_cb:
                    already_reason = f"Callback #{callback_id} already has an active/completed AI call."

            if not already_reason and inquiry_id is not None:
                prev_inq = (
                    await self.db.execute(
                        select(VoiceCallLog.id)
                        .where(
                            VoiceCallLog.inquiry_id == inquiry_id,
                            VoiceCallLog.status.in_(("COMPLETED", "IN_PROGRESS", "QUEUED")),
                        )
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if prev_inq:
                    already_reason = f"Inquiry #{inquiry_id} already has an active/completed AI call."

            if not already_reason:
                digits10 = "".join(ch for ch in target_mobile if ch.isdigit())[-10:]
                if digits10:
                    now_utc = datetime.now(timezone.utc)
                    cutoff_24h = now_utc - timedelta(hours=24)
                    cutoff_active = now_utc - timedelta(minutes=10)
                    prev_active = (
                        await self.db.execute(
                            select(VoiceCallLog.id)
                            .where(
                                VoiceCallLog.mobile.ilike(f"%{digits10}"),
                                VoiceCallLog.status.in_(("QUEUED", "IN_PROGRESS")),
                                VoiceCallLog.created_at >= cutoff_active,
                            )
                            .limit(1)
                        )
                    ).scalar_one_or_none()
                    if prev_active:
                        already_reason = "Customer already has an active/queued AI call in progress."
                    else:
                        prev_mobile = (
                            await self.db.execute(
                                select(VoiceCallLog.id)
                                .where(
                                    VoiceCallLog.mobile.ilike(f"%{digits10}"),
                                    VoiceCallLog.status == "COMPLETED",
                                    VoiceCallLog.created_at >= cutoff_24h,
                                )
                                .limit(1)
                            )
                        ).scalar_one_or_none()
                        if prev_mobile:
                            already_reason = "Customer already received a completed AI call within the last 24 hours."

            if already_reason:
                mode = await self.guardrails.get_agent_mode(self.agent_name)
                await self.guardrails.record_execution_log(
                    agent_name=self.agent_name,
                    lead_id=lead_id,
                    channel="VOICE",
                    mode=mode,
                    trigger_event=caller_reason,
                    input_summary=f"Mobile: {target_mobile}, Reason: {caller_reason}, CB={callback_id}, INQ={inquiry_id}",
                    output_response=f"Duplicate call suppressed: {already_reason}",
                    status="BLOCKED_ALREADY_CALLED",
                    error_message=already_reason,
                )
                return {
                    "status": "BLOCKED_ALREADY_CALLED",
                    "lead_id": lead_id,
                    "callback_id": callback_id,
                    "inquiry_id": inquiry_id,
                    "call_dispatched": False,
                    "reason": already_reason,
                }

        # Pre-Dial Gate 1: TRAI Quiet Hours (21:00 - 09:00 IST)
        now_ist = check_time or datetime.now(IST)
        in_quiet = is_quiet_hours("21:00", "09:00", check_time=now_ist)
        if in_quiet and not bypass_quiet_hours:
            mode = await self.guardrails.get_agent_mode(self.agent_name)
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="VOICE",
                mode=mode,
                trigger_event=caller_reason,
                input_summary=f"Mobile: {target_mobile}, Reason: {caller_reason}, CB={callback_id}, INQ={inquiry_id}",
                output_response="Call suppressed by TRAI quiet hours (21:00 to 09:00 IST).",
                status="BLOCKED_QUIET_HOURS",
                error_message="Quiet hours active (21:00 - 09:00 IST)",
            )
            await _track("BLOCKED_QUIET_HOURS", reason="Quiet hours active (21:00 - 09:00 IST)")
            return {
                "status": "BLOCKED_QUIET_HOURS",
                "lead_id": lead_id,
                "call_dispatched": False,
                "reason": "Quiet hours active (21:00 - 09:00 IST)",
            }

        # Pre-Dial Gate 2: TRAI Consent Verification
        has_consent = await self.guardrails.verify_consent(target_mobile, channel="VOICE")
        if not has_consent:
            mode = await self.guardrails.get_agent_mode(self.agent_name)
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="VOICE",
                mode=mode,
                trigger_event=caller_reason,
                input_summary=f"Mobile: {target_mobile}, Reason: {caller_reason}, CB={callback_id}, INQ={inquiry_id}",
                output_response="Call suppressed: customer has not provided opt-in consent for voice.",
                status="BLOCKED_NO_CONSENT",
                error_message="Missing or opted-out customer consent for channel VOICE",
            )
            await _track("BLOCKED_NO_CONSENT", reason="Missing or opted-out customer consent for channel VOICE")
            return {
                "status": "BLOCKED_NO_CONSENT",
                "lead_id": lead_id,
                "call_dispatched": False,
                "reason": "Customer consent not found or opted-out for channel VOICE",
            }

        # Pre-Dial Gate 3: Feature Flag Operating Mode
        mode = await self.guardrails.get_agent_mode(self.agent_name)
        if mode == "DISABLED":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="VOICE",
                mode=mode,
                trigger_event=caller_reason,
                input_summary=f"Mobile: {target_mobile}, Reason: {caller_reason}, CB={callback_id}, INQ={inquiry_id}",
                output_response="Voice calling agent is disabled by configuration.",
                status="BLOCKED_FLAG",
                error_message="Agent mode is configured to DISABLED",
            )
            await _track("BLOCKED_FLAG", reason="Voice calling agent is disabled by configuration")
            return {
                "status": "BLOCKED_FLAG",
                "mode": "DISABLED",
                "lead_id": lead_id,
                "call_dispatched": False,
                "reason": "Voice calling agent is disabled by configuration",
            }

        if mode == "SHADOW":
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="VOICE",
                mode="SHADOW",
                trigger_event=caller_reason,
                input_summary=f"Mobile: {target_mobile}, Reason: {caller_reason}, CB={callback_id}, INQ={inquiry_id}",
                output_response=f"[SHADOW] Outbound voice call simulation logged for {lead_id or callback_id or inquiry_id} ({target_mobile}). Telephony gateway not invoked.",
                status="SHADOW_LOGGED",
            )
            await _track("SHADOW_LOGGED", reason="Agent operating in SHADOW mode")
            return {
                "status": "SHADOW_LOGGED",
                "mode": "SHADOW",
                "lead_id": lead_id,
                "callback_id": callback_id,
                "inquiry_id": inquiry_id,
                "call_dispatched": False,
                "reason": "Agent operating in SHADOW mode",
            }

        # LIVE mode: check sliding-window rate limit before dispatch
        rate_ok = await self.guardrails.check_rate_limit(target_mobile, channel="VOICE", max_per_hour=5)
        if not rate_ok:
            await self.guardrails.record_execution_log(
                agent_name=self.agent_name,
                lead_id=lead_id,
                channel="VOICE",
                mode=mode,
                trigger_event=caller_reason,
                input_summary=f"Mobile: {target_mobile}, Reason: {caller_reason}, CB={callback_id}, INQ={inquiry_id}",
                output_response="Outbound voice call blocked by rate limit.",
                status="RATE_LIMITED",
                error_message="Hourly rate limit exceeded for mobile",
            )
            await _track("RATE_LIMITED", reason="Hourly rate limit exceeded for mobile")
            return {
                "status": "RATE_LIMITED",
                "mode": mode,
                "lead_id": lead_id,
                "call_dispatched": False,
                "reason": "Rate limit exceeded",
            }

        # Resolve human-friendly property details (type, location, price) so AI NEVER speaks raw listing IDs
        from app.services.sarvam_voice.crm_tools import resolve_spoken_property_details

        resolved_prop = await resolve_spoken_property_details(
            self.db,
            property_interest=property_interest,
            lead=lead,
            callback_id=callback_id,
            inquiry_id=inquiry_id,
        )
        spoken_property_interest = resolved_prop.get("summary") or None

        # Dispatch call via custom telephony client (if injected), OmniDim Voice, Dograh Voice, or Sarvam Voice
        from app.services.dograh_voice.config import get_active_voice_engine

        active_engine = get_active_voice_engine(engine_override)
        dispatch_tool_name = "telephony_client.dispatch_call"
        dispatch_provider: Optional[str] = None

        if self._custom_telephony_client:
            call_res = await self.telephony_client.dispatch_call(
                to_mobile=target_mobile,
                custom_field=lead_id or (f"CB-{callback_id}" if callback_id else f"INQ-{inquiry_id}"),
                lead_id=lead_id,
            )
            dispatch_provider = call_res.get("provider")
        elif active_engine == "omnidim":
            from app.services.omnidim_voice.orchestrator import OmniDimCallOrchestrator

            dispatch_tool_name = "omnidim_voice.start_outbound_call"
            dispatch_provider = "omnidim"
            omnidim_orchestrator = OmniDimCallOrchestrator(db=self.db)
            call_res = await omnidim_orchestrator.start_outbound_call(
                to_mobile=target_mobile,
                lead_id=lead_id,
                lead_name=target_name,
                caller_reason=caller_reason,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
                property_interest=spoken_property_interest,
                property_details=resolved_prop,
            )
        elif active_engine == "dograh":
            from app.services.dograh_voice.orchestrator import DograhCallOrchestrator

            dispatch_tool_name = "dograh_voice.start_outbound_call"
            dispatch_provider = "dograh"
            dograh_orchestrator = DograhCallOrchestrator(db=self.db)
            call_res = await dograh_orchestrator.start_outbound_call(
                to_mobile=target_mobile,
                lead_id=lead_id,
                lead_name=target_name,
                caller_reason=caller_reason,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
                property_interest=spoken_property_interest,
                property_details=resolved_prop,
            )
        else:
            from app.services.sarvam_voice.call_orchestrator import SarvamCallOrchestrator

            orchestrator = SarvamCallOrchestrator(db=self.db)
            call_res = await orchestrator.start_outbound_call(
                to_mobile=target_mobile,
                lead_id=lead_id,
                lead_name=target_name,
                caller_reason=caller_reason,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
                property_interest=spoken_property_interest,
            )
            dispatch_provider = call_res.get("provider")

        is_success = bool(call_res.get("success", True))
        status_str = "SUCCESS" if is_success else "FAILED"
        err_msg = call_res.get("error") if not is_success else None

        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=lead_id,
            channel="VOICE",
            mode="LIVE",
            trigger_event=caller_reason,
            input_summary=f"Engine: {active_engine}, Mobile: {target_mobile}, Reason: {caller_reason}, CB={callback_id}, INQ={inquiry_id}",
            output_response=f"Outbound call result ({active_engine}): {status_str} ({call_res.get('call_sid') or err_msg})",
            tools_called=[{"tool": dispatch_tool_name, "result": call_res}],
            status=status_str,
            error_message=err_msg,
        )
        await _track(
            "QUEUED" if is_success else "FAILED",
            call_sid=call_res.get("call_sid"),
            reason=err_msg,
            provider=dispatch_provider,
        )

        return {
            "status": status_str,
            "mode": "LIVE",
            "engine": active_engine,
            "lead_id": lead_id,
            "callback_id": callback_id,
            "inquiry_id": inquiry_id,
            "call_dispatched": is_success,
            "call_details": call_res,
        }

    async def process_call_transcript(
        self,
        lead_id: str,
        transcript: str,
        call_duration: int = 0,
        recording_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Parses speech-to-text call conversation, updates lead requirements, and logs activity.

        Args:
            lead_id: Lead identifier.
            transcript: Full transcript of the call.
            call_duration: Call duration in seconds.
            recording_url: Optional audio recording URL.

        Returns:
            Dictionary with qualification summary and execution status.
        """
        stmt = select(Lead).where(Lead.lead_id == lead_id)
        res = await self.db.execute(stmt)
        lead = res.scalar_one_or_none()
        if not lead:
            return {
                "success": False,
                "error": f"Lead {lead_id} not found",
                "lead_id": lead_id,
            }

        # Delegate parsing & qualification to LeadQualificationAgent
        qual_res = await self.lead_qualification_agent.qualify_lead(
            lead_id=lead_id,
            conversation_transcript=transcript,
            channel="VOICE",
        )

        lead.last_contacted_at = datetime.now(timezone.utc)
        lead.is_untouched = False

        # Capture spoken Creator tracking code (e.g. "PR-RAHUL21") if unattributed
        import re as _re
        code_match = _re.search(r"\b(PR-[A-Z0-9]{3,20})\b", transcript or "", _re.IGNORECASE)
        if code_match and not lead.partner_id:
            from app.models.franchise import ChannelPartner

            ref_code = code_match.group(1).upper()
            creator = (
                await self.db.execute(
                    select(ChannelPartner).where(
                        ChannelPartner.tracking_code == ref_code,
                        ChannelPartner.deleted_at.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if creator:
                lead.partner_id = creator.id
                lead.referral_code = ref_code
                lead.source_owner_type = "CREATOR"
                lead.source_owner_id = str(creator.id)

        note_parts = [f"AI Voice Call ({call_duration}s)"]
        if recording_url:
            note_parts.append(f"Recording: {recording_url}")
        if transcript:
            note_parts.append(f"Transcript: {transcript[:1200]}")
        activity_note = " | ".join(note_parts)

        activity = LeadActivity(
            lead_id=lead_id,
            action_type="VOICE_CALL",
            outcome="TRANSCRIPT_PROCESSED" if qual_res.get("success") else "COMPLETED",
            note=activity_note,
            temperature=lead.temperature,
            stage_before=lead.stage,
            stage_after=lead.stage,
            performed_by=None,
            created_at=datetime.now(timezone.utc),
        )
        self.db.add(activity)
        await self.guardrails.record_execution_log(
            agent_name=self.agent_name,
            lead_id=lead_id,
            channel="VOICE",
            mode=await self.guardrails.get_agent_mode(self.agent_name),
            trigger_event="VOICE_CALL_TRANSCRIPT",
            input_summary=(transcript or "")[:500],
            output_response=f"Voice call processed ({call_duration}s). Qualification: {qual_res.get('temperature') or 'LOGGED'}",
            status="SUCCESS",
        )
        await self.db.commit()
        await self.db.refresh(lead)

        return {
            "success": True,
            "lead_id": lead_id,
            "call_duration": call_duration,
            "recording_url": recording_url,
            "qualification": qual_res,
        }
