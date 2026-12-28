"""End-to-End Orchestrator for Isolated OmniDimension AI Voice Calling Service.

Handles:
1. Outbound call dispatch via `POST /api/v1/calls/dispatch` with Propira CRM `call_context` & `metadata`.
2. Post-call OmniDimension webhook ingestion:
   - Extracts `call_id` / `call_request_id`, `metadata` / `call_context`, `call_report`
     (`full_conversation`, `interactions`, `summary`, `extracted_variables`), `recording_url`,
     and `call_duration_in_seconds`.
   - Backfills missing CRM IDs from `voice_call_logs` by `call_sid` or latest matching mobile.
   - Enforces TRAI opt-out persistence in `CustomerConsent` when requested.
   - Reuses Propira CRM's exact post-call pipeline:
     * `apply_post_call_auto_conversion` (HOT -> Lead + Opportunity, WARM -> Lead, COLD -> remark)
     * `VoiceCallingAgent.process_call_transcript` (LeadActivity + qualification score + PR-XXXX attribution)
     * `VoiceCallLog` upsert (`provider="omnidim"`).
"""

from __future__ import annotations

import logging
import re
import uuid
from typing import Any, Dict, Optional

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.voice_calls import VoiceCallLog
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.services.dograh_voice.client import normalize_e164_indian_mobile
from app.services.omnidim_voice.client import OmniDimVoiceClient, format_omnidim_transcript
from app.services.omnidim_voice.config import OmniDimVoiceConfig, get_omnidim_voice_config

logger = logging.getLogger(__name__)

_OPT_OUT_RE = re.compile(
    r"(\b(band\s*karo|mat\s*call|do\s*not\s*call|dnd|stop\s*calling|opt\s*out|unsubscribe)\b|"
    r"कॉल\s*मत\s*कर|दोबारा\s*कॉल\s*मत|कॉल\s*बंद\s*कर)",
    re.IGNORECASE,
)


def _safe_int(value: Any, default: Optional[int] = None) -> Optional[int]:
    if value is None or value == "":
        return default
    try:
        return int(float(str(value).strip()))
    except (TypeError, ValueError):
        return default


def _parse_duration_seconds(payload: Dict[str, Any], report: Dict[str, Any]) -> int:
    for candidate in (
        payload.get("call_duration_in_seconds"),
        payload.get("total_call_duration_seconds"),
        payload.get("duration_seconds"),
        payload.get("duration"),
        payload.get("call_duration"),
        report.get("call_duration_in_seconds"),
        report.get("duration_seconds"),
        report.get("call_duration"),
    ):
        val = _safe_int(candidate)
        if val is not None:
            return max(0, val)

    # Parse OmniDim string formats like "3.00:55.00" or "01:45"
    raw_dur = str(payload.get("call_duration") or report.get("call_duration") or "").strip()
    if ":" in raw_dur:
        parts = raw_dur.split(":")
        try:
            if len(parts) == 2:
                return max(0, int(float(parts[0])) * 60 + int(float(parts[1])))
            if len(parts) == 3:
                return max(0, int(float(parts[0])) * 3600 + int(float(parts[1])) * 60 + int(float(parts[2])))
        except ValueError:
            pass
    return 0


class OmniDimCallOrchestrator:
    """Isolated orchestrator for OmniDimension outbound calls & post-call CRM webhooks."""

    def __init__(
        self,
        db: Optional[AsyncSession] = None,
        config: Optional[OmniDimVoiceConfig] = None,
        client: Optional[OmniDimVoiceClient] = None,
        mock: Optional[bool] = None,
    ):
        self.db = db
        self.config = config or get_omnidim_voice_config()
        self.client = client or OmniDimVoiceClient(config=self.config, mock=mock)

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
        agent_id_override: Optional[str] = None,
        from_number_id_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Dispatch an outbound voice call through OmniDimension `/calls/dispatch`."""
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

        context_data: Dict[str, Any] = {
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
            "source_system": "propira_crm",
        }

        res = await self.client.dispatch_outbound_call(
            to_mobile=to_mobile,
            call_context=context_data,
            metadata=context_data,
            agent_id_override=agent_id_override,
            from_number_id_override=from_number_id_override,
        )
        return {
            **res,
            "lead_id": lead_id,
            "callback_id": callback_id,
            "inquiry_id": inquiry_id,
            "call_context": context_data,
            "provider": "omnidim",
            "engine": "omnidim_voice",
        }

    async def process_webhook_payload(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Ingest an OmniDimension post-call webhook payload and sync outcome into Propira CRM."""
        report = payload.get("call_report") if isinstance(payload.get("call_report"), dict) else {}
        meta = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
        call_ctx = payload.get("call_context") if isinstance(payload.get("call_context"), dict) else {}
        custom_vars = (
            payload.get("custom_variables") if isinstance(payload.get("custom_variables"), dict) else {}
        )
        extracted = (
            report.get("extracted_variables")
            if isinstance(report.get("extracted_variables"), dict)
            else (
                payload.get("extracted_variables")
                if isinstance(payload.get("extracted_variables"), dict)
                else {}
            )
        )

        # Combine context dictionaries for CRM ID resolution
        merged_ctx: Dict[str, Any] = {**custom_vars, **call_ctx, **meta}

        raw_call_req = payload.get("call_request_id")
        if isinstance(raw_call_req, bool):
            raw_call_req = None

        call_sid = str(
            payload.get("call_sid")
            or raw_call_req
            or payload.get("request_id")
            or payload.get("call_id")
            or payload.get("id")
            or ""
        ).strip()
        if not call_sid:
            call_sid = f"omnidim-wh-{uuid.uuid4().hex[:12]}"

        raw_status = str(
            payload.get("call_status")
            or payload.get("status")
            or report.get("status")
            or "COMPLETED"
        ).strip().upper()
        call_status = (
            "FAILED"
            if raw_status in ("FAILED", "ERROR", "NO_ANSWER", "BUSY", "CANCELLED", "VOICEMAIL_DETECTED")
            else "COMPLETED"
        )

        direction = str(payload.get("call_direction") or payload.get("direction") or "OUTBOUND").strip().upper()
        lead_id = str(payload.get("lead_id") or merged_ctx.get("lead_id") or "").strip() or None
        callback_id = _safe_int(
            payload.get("callback_id")
            if payload.get("callback_id") is not None
            else merged_ctx.get("callback_id")
        )
        inquiry_id = _safe_int(
            payload.get("inquiry_id")
            if payload.get("inquiry_id") is not None
            else merged_ctx.get("inquiry_id")
        )
        mobile = str(
            payload.get("phone_number")
            or payload.get("to_number")
            or payload.get("mobile")
            or merged_ctx.get("mobile")
            or ""
        ).strip()
        if direction == "INBOUND" and payload.get("from_number"):
            mobile = str(payload.get("from_number")).strip()

        raw_name = str(
            payload.get("customer_name")
            or merged_ctx.get("customer_name")
            or extracted.get("caller_name")
            or extracted.get("name")
            or extracted.get("customer_name")
            or ""
        ).strip()
        customer_name = (
            None if raw_name.lower() in ("", "na", "n/a", "none", "null", "unknown") else raw_name
        )
        caller_reason = str(
            payload.get("caller_reason")
            or merged_ctx.get("caller_reason")
            or ("INBOUND_CALL" if direction == "INBOUND" else "OMNIDIM_VOICE_CALL")
        ).strip()

        # Backfill identifiers from VoiceCallLog by Exotel call_sid, request_id, or call_id
        if self.db is not None:
            candidate_sids = [
                str(x).strip()
                for x in (
                    payload.get("call_sid"),
                    raw_call_req,
                    payload.get("request_id"),
                    payload.get("call_id"),
                    call_sid,
                )
                if x is not None and not isinstance(x, bool) and str(x).strip()
            ]
            existing_log = None
            if candidate_sids:
                existing_log = (
                    await self.db.execute(
                        select(VoiceCallLog)
                        .where(VoiceCallLog.call_sid.in_(candidate_sids))
                        .order_by(desc(VoiceCallLog.id))
                        .limit(1)
                    )
                ).scalar_one_or_none()
            if existing_log:
                call_sid = existing_log.call_sid or call_sid
                lead_id = lead_id or existing_log.lead_id
                callback_id = callback_id if callback_id is not None else existing_log.callback_id
                inquiry_id = inquiry_id if inquiry_id is not None else existing_log.inquiry_id
                mobile = mobile or existing_log.mobile
                customer_name = customer_name or existing_log.customer_name
                caller_reason = existing_log.caller_reason or caller_reason

        duration_seconds = _parse_duration_seconds(payload, report)
        recording_url = self.config.resolve_recording_url(
            str(payload.get("recording_url") or report.get("recording_url") or "")
        )

        transcript_text = format_omnidim_transcript(payload)
        if extracted:
            kv_parts = [f"{k}: {v}" for k, v in extracted.items() if v is not None and str(v).strip()]
            if kv_parts:
                ext_line = "Customer: " + ", ".join(kv_parts)
                transcript_text = f"{transcript_text}\n{ext_line}".strip() if transcript_text else ext_line

        call_result_val = str(extracted.get("call_result") or "").strip().lower()
        opted_out = bool(
            payload.get("opted_out")
            or extracted.get("opt_out")
            or extracted.get("opted_out")
            or call_result_val == "dnd"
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
                        reason="Opt-out requested during OmniDimension AI voice call",
                    )
                except Exception as exc:
                    logger.warning("[omnidim_voice] Failed to persist opt-out for %s: %s", mobile, exc)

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

            # 3. Always update VoiceCallLog with final status, duration, recording, transcript & conversion
            await upsert_voice_call_progress(
                self.db,
                call_sid=call_sid,
                mobile=mobile or "unknown",
                status=call_status,
                direction=direction,
                lead_id=lead_id,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
                customer_name=customer_name,
                caller_reason=caller_reason,
                provider="omnidim",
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
            "provider": "omnidim",
            "engine": "omnidim_voice",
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
        """Auto-create or deduplicate a CRM Lead when an OmniDim webhook arrives for an unknown caller."""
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
                idempotency_key=f"omnidim:{call_sid}",
                source_channel="VOICE",
                source_detail="OmniDimension AI Voice Call",
                consent_flag=True,
            )
            lead_id = res.get("lead_id")
            return str(lead_id) if lead_id else None
        except Exception as exc:
            logger.warning("[omnidim_voice] Failed to auto-create CRM lead for %s: %s", mobile, exc)
            return None
