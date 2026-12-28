"""End-to-End Orchestrator for Dograh AI Voice Calling Service.

Handles:
1. Outbound call dispatch to Dograh API Trigger Node with Propira CRM `initial_context`.
2. Post-call Dograh Webhook Node ingestion:
   - Extracts workflow_run_id, initial_context, gathered_context, transcript, recording_url, duration.
   - Backfills CRM linkage (lead_id / callback_id / inquiry_id / mobile) from VoiceCallLog when needed.
   - Enforces TRAI opt-out persistence if caller requested STOP / opt-out.
   - Reuses Propira CRM's exact post-call conversion & qualification pipeline:
     * apply_post_call_auto_conversion (HOT -> Lead + Opportunity, WARM -> Lead, COLD -> remark)
     * VoiceCallingAgent.process_call_transcript (LeadActivity + qualification score + PR-XXXX attribution)
     * VoiceCallLog upsert (`provider="dograh"`).
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, Optional

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.voice_calls import VoiceCallLog
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.dograh_voice.client import (
    DograhVoiceClient,
    format_transcript_value,
    normalize_e164_indian_mobile,
)
from app.services.dograh_voice.config import DograhVoiceConfig, get_dograh_voice_config

logger = logging.getLogger(__name__)

_OPT_OUT_RE = re.compile(
    r"\b(band\s*karo|mat\s*call|do\s*not\s*call|dnd|stop\s*calling|opt\s*out|unsubscribe)\b",
    re.IGNORECASE,
)


def _safe_int(value: Any, default: Optional[int] = None) -> Optional[int]:
    if value is None or value == "":
        return default
    try:
        return int(float(str(value).strip()))
    except (TypeError, ValueError):
        return default


def _build_gathered_summary(gathered: Dict[str, Any]) -> str:
    """Convert Dograh gathered_context key-values into a concise Customer summary line."""
    if not isinstance(gathered, dict) or not gathered:
        return ""
    parts = []
    for k, v in gathered.items():
        if v is None or str(v).strip() == "":
            continue
        parts.append(f"{k}: {v}")
    if not parts:
        return ""
    return "Customer: " + ", ".join(parts)


class DograhCallOrchestrator:
    """Isolated orchestrator for Dograh AI outbound calls & post-call CRM webhooks."""

    def __init__(
        self,
        db: Optional[AsyncSession] = None,
        config: Optional[DograhVoiceConfig] = None,
        client: Optional[DograhVoiceClient] = None,
        mock: Optional[bool] = None,
    ):
        self.db = db
        self.config = config or get_dograh_voice_config()
        self.client = client or DograhVoiceClient(config=self.config, mock=mock)

    async def start_outbound_call(
        self,
        to_mobile: str,
        lead_id: Optional[str] = None,
        lead_name: Optional[str] = None,
        caller_reason: str = "NEW_LEAD_QUALIFICATION",
        callback_id: Optional[int] = None,
        inquiry_id: Optional[int] = None,
        property_interest: Optional[str] = None,
        property_details: Optional[Dict[str, str]] = None,
        trigger_uuid_override: Optional[str] = None,
        trigger_mode_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Dispatch an outbound voice call through Dograh's API Trigger Node."""
        e164_mobile = normalize_e164_indian_mobile(to_mobile)
        details = property_details or {}
        if not details and self.db is not None and (property_interest or callback_id or inquiry_id):
            from app.services.sarvam_voice.crm_tools import resolve_spoken_property_details

            details = await resolve_spoken_property_details(
                self.db,
                property_interest=property_interest,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
            )
        spoken_interest = (details.get("summary") or property_interest or "").strip()

        initial_context: Dict[str, Any] = {
            "customer_name": (lead_name or "").strip() or "Customer",
            "mobile": e164_mobile,
            "lead_id": lead_id or "",
            "callback_id": callback_id,
            "inquiry_id": inquiry_id,
            "caller_reason": caller_reason,
            "property_interest": spoken_interest,
            "property_type": details.get("property_type", ""),
            "property_location": details.get("location", ""),
            "property_price": details.get("price", ""),
            "property_size": details.get("size", ""),
            "workflow_id": self.config.workflow_id,
            "source_system": "propira_crm",
        }

        res = await self.client.trigger_outbound_call(
            to_mobile=to_mobile,
            initial_context=initial_context,
            trigger_uuid_override=trigger_uuid_override,
            trigger_mode_override=trigger_mode_override,
        )
        return {
            **res,
            "lead_id": lead_id,
            "callback_id": callback_id,
            "inquiry_id": inquiry_id,
            "initial_context": initial_context,
            "provider": "dograh",
            "engine": "dograh_voice",
        }

    async def process_webhook_payload(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Ingest a Dograh post-call Webhook Node payload and sync outcome into Propira CRM."""
        initial_ctx = payload.get("initial_context")
        if not isinstance(initial_ctx, dict):
            initial_ctx = {}
        gathered_ctx = payload.get("gathered_context")
        if not isinstance(gathered_ctx, dict):
            gathered_ctx = {}
        cost_info = payload.get("cost_info")
        if not isinstance(cost_info, dict):
            cost_info = {}

        call_sid = str(
            payload.get("workflow_run_id")
            or payload.get("call_id")
            or payload.get("call_sid")
            or payload.get("run_id")
            or ""
        ).strip()
        if not call_sid:
            import uuid

            call_sid = f"dograh-wh-{uuid.uuid4().hex[:12]}"

        raw_status = str(
            payload.get("status")
            or payload.get("call_status")
            or gathered_ctx.get("call_status")
            or "COMPLETED"
        ).strip().upper()
        call_status = "FAILED" if raw_status in ("FAILED", "ERROR", "NO_ANSWER", "BUSY") else "COMPLETED"

        lead_id = str(payload.get("lead_id") or initial_ctx.get("lead_id") or "").strip() or None
        callback_id = _safe_int(
            payload.get("callback_id")
            if payload.get("callback_id") is not None
            else initial_ctx.get("callback_id")
        )
        inquiry_id = _safe_int(
            payload.get("inquiry_id")
            if payload.get("inquiry_id") is not None
            else initial_ctx.get("inquiry_id")
        )
        mobile = str(
            payload.get("phone_number")
            or payload.get("mobile")
            or initial_ctx.get("mobile")
            or initial_ctx.get("phone_number")
            or ""
        ).strip()
        customer_name = str(
            payload.get("customer_name")
            or initial_ctx.get("customer_name")
            or initial_ctx.get("first_name")
            or ""
        ).strip() or None
        caller_reason = str(
            payload.get("caller_reason")
            or initial_ctx.get("caller_reason")
            or "DOGRAH_VOICE_CALL"
        ).strip()

        # Backfill missing identifiers from the original outbound VoiceCallLog row
        if self.db is not None and call_sid:
            existing_log = (
                await self.db.execute(
                    select(VoiceCallLog)
                    .where(VoiceCallLog.call_sid == call_sid)
                    .order_by(desc(VoiceCallLog.id))
                    .limit(1)
                )
            ).scalar_one_or_none()
            if existing_log:
                lead_id = lead_id or existing_log.lead_id
                callback_id = callback_id if callback_id is not None else existing_log.callback_id
                inquiry_id = inquiry_id if inquiry_id is not None else existing_log.inquiry_id
                mobile = mobile or existing_log.mobile
                customer_name = customer_name or existing_log.customer_name
                caller_reason = existing_log.caller_reason or caller_reason

        duration_seconds = (
            _safe_int(payload.get("duration_seconds"))
            or _safe_int(payload.get("duration"))
            or _safe_int(payload.get("call_duration"))
            or _safe_int(cost_info.get("call_duration_seconds"))
            or 0
        )
        recording_url = str(payload.get("recording_url") or "").strip() or None

        transcript_text = format_transcript_value(
            payload.get("transcript") or payload.get("conversation")
        )
        transcript_url = str(payload.get("transcript_url") or "").strip()
        if not transcript_text and transcript_url:
            transcript_text = await self.client.fetch_transcript_text(transcript_url)

        gathered_line = _build_gathered_summary(gathered_ctx)
        if gathered_line:
            transcript_text = (
                f"{transcript_text}\n{gathered_line}".strip()
                if transcript_text
                else gathered_line
            )

        opted_out = bool(
            payload.get("opted_out")
            or gathered_ctx.get("opt_out")
            or gathered_ctx.get("opted_out")
            or str(gathered_ctx.get("call_disposition") or "").lower() in ("dnc", "opt_out", "do_not_call")
            or bool(_OPT_OUT_RE.search(transcript_text or ""))
        )

        crm_sync_result: Optional[Dict[str, Any]] = None
        conversion_result: Optional[Dict[str, Any]] = None

        if self.db is not None:
            from app.services.ai.agents.voice_calling_agent import VoiceCallingAgent
            from app.services.sarvam_voice.call_tracker import upsert_voice_call_progress
            from app.services.sarvam_voice.conversion_service import apply_post_call_auto_conversion

            if opted_out and mobile:
                try:
                    guardrails = SafetyGuardrailsService(self.db)
                    await guardrails.record_opt_out(
                        mobile=mobile,
                        channel="VOICE",
                        reason="Opt-out requested during Dograh AI voice call",
                    )
                except Exception as exc:
                    logger.warning("[dograh_voice] Failed to persist opt-out for %s: %s", mobile, exc)

            # 1. Auto-convert Callback / WebsiteInquiry if present
            if callback_id or inquiry_id:
                conversion_result = await apply_post_call_auto_conversion(
                    self.db,
                    transcript=transcript_text,
                    call_duration=duration_seconds,
                    recording_url=recording_url,
                    lead_id=lead_id,
                    callback_id=callback_id,
                    inquiry_id=inquiry_id,
                    mobile=mobile,
                    lead_name=customer_name,
                    opted_out=opted_out,
                )
                if conversion_result.get("lead_id") and not lead_id:
                    lead_id = str(conversion_result["lead_id"])
            elif not lead_id and mobile:
                lead_id = await self._ensure_inbound_lead(
                    mobile=mobile,
                    call_sid=call_sid,
                    full_name=customer_name,
                )

            # 2. Process transcript & qualification into CRM Lead + LeadActivity
            if lead_id and transcript_text:
                agent = VoiceCallingAgent(self.db)
                crm_sync_result = await agent.process_call_transcript(
                    lead_id=lead_id,
                    transcript=transcript_text,
                    call_duration=duration_seconds,
                    recording_url=recording_url,
                )
                if not conversion_result:
                    conversion_result = await apply_post_call_auto_conversion(
                        self.db,
                        transcript=transcript_text,
                        call_duration=duration_seconds,
                        recording_url=recording_url,
                        lead_id=lead_id,
                        mobile=mobile,
                        lead_name=customer_name,
                        opted_out=opted_out,
                        qual_res=(crm_sync_result or {}).get("qualification"),
                    )

            # 3. Upsert VoiceCallLog with final status, duration, recording, transcript & conversion
            await upsert_voice_call_progress(
                self.db,
                call_sid=call_sid,
                mobile=mobile,
                status=call_status,
                direction=str(payload.get("direction") or "OUTBOUND").upper(),
                lead_id=lead_id,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
                customer_name=customer_name,
                caller_reason=caller_reason,
                provider="dograh",
                duration_seconds=duration_seconds,
                recording_url=recording_url,
                transcript=transcript_text or None,
                lead_tier=(conversion_result or {}).get("tier"),
                conversion_action=(conversion_result or {}).get("action"),
                opportunity_id=(conversion_result or {}).get("opportunity_id"),
                opportunity_code=(conversion_result or {}).get("opportunity_code"),
                ended=True,
            )

        return {
            "success": True,
            "provider": "dograh",
            "engine": "dograh_voice",
            "call_sid": call_sid,
            "status": call_status,
            "lead_id": lead_id,
            "callback_id": callback_id,
            "inquiry_id": inquiry_id,
            "duration_seconds": duration_seconds,
            "recording_url": recording_url,
            "opted_out": opted_out,
            "crm_sync": crm_sync_result,
            "conversion": conversion_result,
        }

    async def _ensure_inbound_lead(
        self,
        *,
        mobile: str,
        call_sid: str,
        full_name: Optional[str] = None,
    ) -> Optional[str]:
        """Auto-create or deduplicate a CRM Lead when a Dograh webhook arrives for an unknown caller."""
        if self.db is None or not mobile:
            return None
        try:
            from app.services.intake_service import intake_service

            digits = re.sub(r"\D", "", mobile)
            clean_mobile = digits[-10:] if len(digits) >= 10 else digits
            if len(clean_mobile) < 10:
                return None

            res = await intake_service.create_or_dedup_lead(
                db=self.db,
                source="AI_VOICE_CALL",
                full_name=full_name or f"Voice Caller {clean_mobile[-4:]}",
                mobile=clean_mobile,
                preferred_city="Alwar",
                idempotency_key=f"dograh:{call_sid}",
                source_channel="VOICE",
                source_detail="Dograh AI Voice Call",
                consent_flag=True,
            )
            lead_id = res.get("lead_id")
            return str(lead_id) if lead_id else None
        except Exception as exc:
            logger.warning("[dograh_voice] Failed to auto-create CRM lead for %s: %s", mobile, exc)
            return None
