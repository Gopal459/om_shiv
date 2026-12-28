"""Async HTTP Client for OmniDimension Voice AI (`POST /api/v1/calls/dispatch`).

Contract:
  POST https://backend.omnidim.io/api/v1/calls/dispatch
  Headers:
    Authorization: Bearer <OMNIDIM_API_KEY>
    Content-Type: application/json
  Body:
    {
      "agent_id": 297956,
      "to_number": "+917742544602",
      "from_number_id": 1234,        // optional
      "call_context": { ... },       // dynamic prompt variables
      "metadata": { ... }            // echoed back in post-call webhook
    }
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

from app.services.dograh_voice.client import normalize_e164_indian_mobile
from app.services.omnidim_voice.config import OmniDimVoiceConfig, get_omnidim_voice_config

logger = logging.getLogger(__name__)


def _maybe_int(val: str) -> Any:
    raw = str(val or "").strip()
    return int(raw) if raw.isdigit() else raw


def format_omnidim_transcript(payload: Dict[str, Any]) -> str:
    """Extract readable 'AI Agent: ... / Customer: ...' transcript from OmniDim webhook payload."""
    report = payload.get("call_report") if isinstance(payload.get("call_report"), dict) else {}

    # 1. Prefer structured interactions list if present
    interactions = report.get("interactions") or payload.get("interactions")
    if isinstance(interactions, list) and interactions:
        lines: List[str] = []
        for turn in interactions:
            if not isinstance(turn, dict):
                continue
            uq = turn.get("user_query")
            if isinstance(uq, str) and uq.strip():
                lines.append(f"Customer: {uq.strip()}")
            br = turn.get("bot_response")
            if isinstance(br, str) and br.strip():
                lines.append(f"AI Agent: {br.strip()}")
        if lines:
            return "\n".join(lines)

    # 2. Fallback to full_conversation / call_conversation / transcript string
    for candidate in (
        report.get("full_conversation"),
        payload.get("call_conversation"),
        payload.get("full_conversation"),
        payload.get("transcript"),
    ):
        if isinstance(candidate, str) and candidate.strip():
            return candidate.strip()

    # 3. Fallback to summary if no verbatim transcript is provided
    summary = report.get("summary") or payload.get("summary")
    if isinstance(summary, str) and summary.strip():
        return summary.strip()

    return ""


class OmniDimVoiceClient:
    """Async HTTP client for dispatching outbound voice calls via OmniDimension."""

    def __init__(
        self,
        config: Optional[OmniDimVoiceConfig] = None,
        mock: Optional[bool] = None,
    ):
        self.config = config or get_omnidim_voice_config()
        self.mock = self.config.use_mock if mock is None else mock
        self.dispatched_calls: List[Dict[str, Any]] = []

    async def dispatch_outbound_call(
        self,
        *,
        to_mobile: str,
        call_context: Optional[Dict[str, Any]] = None,
        metadata: Optional[Dict[str, Any]] = None,
        agent_id_override: Optional[str] = None,
        from_number_id_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Trigger an outbound AI phone call via OmniDimension `/calls/dispatch`."""
        e164_phone = normalize_e164_indian_mobile(to_mobile)
        if not e164_phone:
            return {
                "success": False,
                "call_sid": None,
                "status": "FAILED",
                "provider": "omnidim",
                "engine": "omnidim_voice",
                "error": "Invalid or empty destination mobile number.",
            }

        target_agent = (agent_id_override or self.config.effective_outbound_agent_id or "").strip()
        target_from = (from_number_id_override or self.config.from_number_id or "").strip()
        clean_ctx = {k: v for k, v in (call_context or {}).items() if v is not None}
        clean_meta = {k: v for k, v in (metadata or {}).items() if v is not None}

        payload: Dict[str, Any] = {
            "agent_id": _maybe_int(target_agent),
            "to_number": e164_phone,
            "call_context": clean_ctx,
            "metadata": clean_meta,
        }
        if target_from:
            payload["from_number_id"] = _maybe_int(target_from)

        now_iso = datetime.now(timezone.utc).isoformat()
        self.dispatched_calls.append(
            {
                "agent_id": target_agent,
                "to_number": e164_phone,
                "from_number_id": target_from or None,
                "call_context": clean_ctx,
                "metadata": clean_meta,
                "dispatched_at": now_iso,
            }
        )

        if self.mock:
            call_id = f"mock-omnidim-{uuid.uuid4().hex[:12]}"
            logger.info(
                "OmniDim Voice [MOCK]: Dispatched agent=%s to %s (call_id=%s)",
                target_agent or "default",
                e164_phone,
                call_id,
            )
            return {
                "success": True,
                "call_sid": call_id,
                "request_id": call_id,
                "agent_id": target_agent,
                "status": "QUEUED",
                "provider": "omnidim",
                "engine": "omnidim_voice",
                "to_mobile": e164_phone,
                "dispatched_at": now_iso,
                "mock": True,
            }

        if not (self.config.api_key and target_agent):
            return {
                "success": False,
                "call_sid": None,
                "status": "FAILED",
                "provider": "omnidim",
                "engine": "omnidim_voice",
                "error": "OmniDimension is not configured (missing OMNIDIM_API_KEY or OMNIDIM_AGENT_ID).",
            }

        headers = {
            "Authorization": f"Bearer {self.config.api_key}",
            "Content-Type": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=self.config.request_timeout_seconds) as client:
                resp = await client.post(self.config.dispatch_url, headers=headers, json=payload)
                if resp.status_code in (200, 201, 202):
                    try:
                        data = resp.json()
                    except Exception:
                        data = {"raw_text": resp.text[:500]}

                    inner = data.get("data") if isinstance(data.get("data"), dict) else {}
                    call_id = (
                        data.get("call_id")
                        or data.get("request_id")
                        or data.get("call_request_id")
                        or data.get("id")
                        or inner.get("call_id")
                        or inner.get("request_id")
                        or inner.get("id")
                        or f"omnidim-{uuid.uuid4().hex[:12]}"
                    )
                    call_status = str(data.get("status") or inner.get("status") or "QUEUED").upper()
                    if call_status in ("SUCCESS", "DISPATCHED", "INITIATED"):
                        call_status = "QUEUED"
                    logger.info(
                        "[omnidim_voice] Outbound call dispatched: call_id=%s mobile=%s agent=%s",
                        call_id,
                        e164_phone,
                        target_agent,
                    )
                    return {
                        "success": True,
                        "call_sid": str(call_id),
                        "request_id": str(call_id),
                        "agent_id": target_agent,
                        "status": call_status,
                        "provider": "omnidim",
                        "engine": "omnidim_voice",
                        "to_mobile": e164_phone,
                        "raw": data,
                    }

                logger.error(
                    "[omnidim_voice] Outbound call failed to %s: HTTP %s - %s",
                    e164_phone,
                    resp.status_code,
                    resp.text[:400],
                )
                return {
                    "success": False,
                    "call_sid": None,
                    "agent_id": target_agent,
                    "status": "FAILED",
                    "provider": "omnidim",
                    "engine": "omnidim_voice",
                    "error": f"OmniDim HTTP {resp.status_code}: {resp.text[:300]}",
                }
        except Exception as exc:
            logger.exception("[omnidim_voice] API exception calling %s: %s", e164_phone, exc)
            return {
                "success": False,
                "call_sid": None,
                "agent_id": target_agent,
                "status": "ERROR",
                "provider": "omnidim",
                "engine": "omnidim_voice",
                "error": str(exc),
            }
