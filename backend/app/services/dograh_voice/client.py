"""HTTP Client for Dograh AI Voice Agent API Trigger & Transcript Fetching.

Contract (Dograh API Trigger Node):
  POST {api_base_url}/api/v1/public/agent/{trigger_uuid}
  (or /api/v1/public/agent/test/{trigger_uuid} when DOGRAH_TRIGGER_MODE=test)
  Headers:
    Content-Type: application/json
    X-API-Key: dgr_...
  Body:
    {
      "phone_number": "+917742544602",
      "initial_context": { ... }
    }
"""

from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

from app.services.dograh_voice.config import DograhVoiceConfig, get_dograh_voice_config

logger = logging.getLogger(__name__)


def normalize_e164_indian_mobile(raw: str) -> str:
    """Normalize a phone number to E.164 format (defaulting 10-digit Indian numbers to +91)."""
    text = str(raw or "").strip()
    if not text:
        return ""
    if text.startswith("+"):
        digits = re.sub(r"\D", "", text)
        return f"+{digits}" if digits else ""
    digits = re.sub(r"\D", "", text)
    if len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) == 10:
        return f"+91{digits}"
    if len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}"
    return f"+{digits}" if digits else ""


class DograhVoiceClient:
    """Async HTTP client for triggering Dograh workflows and fetching transcripts."""

    def __init__(
        self,
        config: Optional[DograhVoiceConfig] = None,
        mock: Optional[bool] = None,
    ):
        self.config = config or get_dograh_voice_config()
        self.mock = self.config.use_mock if mock is None else mock
        self.dispatched_calls: List[Dict[str, Any]] = []

    async def trigger_outbound_call(
        self,
        to_mobile: str,
        initial_context: Optional[Dict[str, Any]] = None,
        trigger_uuid_override: Optional[str] = None,
        trigger_mode_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Trigger an outbound voice call via Dograh's API Trigger Node."""
        e164_phone = normalize_e164_indian_mobile(to_mobile)
        if not e164_phone:
            return {
                "success": False,
                "call_sid": None,
                "workflow_run_id": None,
                "status": "FAILED",
                "provider": "dograh",
                "engine": "dograh_voice",
                "error": "Invalid or empty destination mobile number.",
            }

        ctx = {k: v for k, v in (initial_context or {}).items() if v is not None}
        payload: Dict[str, Any] = {
            "phone_number": e164_phone,
            "initial_context": ctx,
        }
        now_iso = datetime.now(timezone.utc).isoformat()
        self.dispatched_calls.append(
            {
                "phone_number": e164_phone,
                "initial_context": ctx,
                "dispatched_at": now_iso,
            }
        )

        if self.mock:
            run_id = f"mock-dograh-{uuid.uuid4().hex[:12]}"
            logger.info(
                "Dograh Voice [MOCK]: Triggered workflow=%s to %s (run_id=%s)",
                self.config.workflow_id or "default",
                e164_phone,
                run_id,
            )
            return {
                "success": True,
                "call_sid": run_id,
                "workflow_run_id": run_id,
                "workflow_id": self.config.workflow_id,
                "status": "QUEUED",
                "provider": "dograh",
                "engine": "dograh_voice",
                "to_mobile": e164_phone,
                "dispatched_at": now_iso,
                "mock": True,
            }

        target_trigger = (trigger_uuid_override or self.config.trigger_uuid).strip()
        target_agent = self.config.agent_uuid.strip()
        if not self.config.api_key or not (target_trigger or target_agent):
            return {
                "success": False,
                "call_sid": None,
                "workflow_run_id": None,
                "status": "FAILED",
                "provider": "dograh",
                "engine": "dograh_voice",
                "error": "Dograh is not configured (missing DOGRAH_API_KEY or DOGRAH_AGENT_UUID/DOGRAH_TRIGGER_UUID).",
            }

        url = self.config.build_trigger_url(
            trigger_uuid=target_trigger,
            trigger_mode=trigger_mode_override,
            agent_uuid=target_agent,
        )
        headers = {
            "Content-Type": "application/json",
            "X-API-Key": self.config.api_key,
        }

        try:
            async with httpx.AsyncClient(timeout=self.config.request_timeout_seconds) as client:
                resp = await client.post(url, headers=headers, json=payload)
                if resp.status_code in (200, 201, 202):
                    try:
                        data = resp.json()
                    except Exception:
                        data = {"raw_text": resp.text[:500]}

                    inner = data.get("data") if isinstance(data.get("data"), dict) else {}
                    run_id = (
                        data.get("workflow_run_id")
                        or data.get("run_id")
                        or data.get("call_sid")
                        or data.get("call_id")
                        or data.get("id")
                        or inner.get("workflow_run_id")
                        or inner.get("run_id")
                        or inner.get("id")
                        or f"dograh-{uuid.uuid4().hex[:12]}"
                    )
                    call_status = str(
                        data.get("status") or inner.get("status") or "QUEUED"
                    ).upper()
                    logger.info(
                        "[dograh_voice] Outbound call queued: run_id=%s mobile=%s workflow=%s",
                        run_id,
                        e164_phone,
                        self.config.workflow_id,
                    )
                    return {
                        "success": True,
                        "call_sid": str(run_id),
                        "workflow_run_id": str(run_id),
                        "workflow_id": self.config.workflow_id,
                        "status": call_status,
                        "provider": "dograh",
                        "engine": "dograh_voice",
                        "to_mobile": e164_phone,
                        "raw": data,
                    }

                logger.error(
                    "[dograh_voice] Outbound call failed to %s: HTTP %s - %s",
                    e164_phone,
                    resp.status_code,
                    resp.text[:400],
                )
                return {
                    "success": False,
                    "call_sid": None,
                    "workflow_run_id": None,
                    "workflow_id": self.config.workflow_id,
                    "status": "FAILED",
                    "provider": "dograh",
                    "engine": "dograh_voice",
                    "error": f"Dograh HTTP {resp.status_code}: {resp.text[:300]}",
                }
        except Exception as exc:
            logger.exception("[dograh_voice] API exception calling %s: %s", e164_phone, exc)
            return {
                "success": False,
                "call_sid": None,
                "workflow_run_id": None,
                "workflow_id": self.config.workflow_id,
                "status": "ERROR",
                "provider": "dograh",
                "engine": "dograh_voice",
                "error": str(exc),
            }

    async def fetch_transcript_text(self, transcript_url: str) -> str:
        """Fetch transcript text from a Dograh transcript_url if webhook omitted inline transcript."""
        url = (transcript_url or "").strip()
        if not url or self.mock or not url.startswith(("http://", "https://")):
            return ""
        headers: Dict[str, str] = {}
        if self.config.api_key and self.config.api_base_url in url:
            headers["X-API-Key"] = self.config.api_key
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(url, headers=headers)
                if resp.status_code != 200:
                    return ""
                ctype = (resp.headers.get("content-type") or "").lower()
                if "json" in ctype:
                    return format_transcript_value(resp.json())
                return resp.text.strip()
        except Exception as exc:
            logger.warning("[dograh_voice] Failed to fetch transcript_url %s: %s", url, exc)
            return ""


def format_transcript_value(raw: Any) -> str:
    """Normalize string or structured list transcript payloads into readable 'Speaker: Text' lines."""
    if raw is None:
        return ""
    if isinstance(raw, str):
        return raw.strip()
    if isinstance(raw, dict):
        if "transcript" in raw:
            return format_transcript_value(raw["transcript"])
        if "messages" in raw:
            return format_transcript_value(raw["messages"])
        return str(raw)
    if isinstance(raw, list):
        lines: List[str] = []
        for item in raw:
            if isinstance(item, str):
                if item.strip():
                    lines.append(item.strip())
            elif isinstance(item, dict):
                role = str(item.get("role") or item.get("speaker") or "Speaker").strip().lower()
                label = "Customer" if role in ("user", "customer", "caller", "human") else "AI Agent"
                text = str(item.get("content") or item.get("text") or item.get("message") or "").strip()
                if text:
                    lines.append(f"{label}: {text}")
        return "\n".join(lines)
    return str(raw).strip()
