"""Telephony Adapter for Sarvam AI Voice Calling (Exotel AgentStream & Twilio).

Provides:
- Outbound call dispatch via Exotel (default for India) or Twilio, with mock fallback.
- Provider-agnostic parsing/encoding of WebSocket audio frames for real-time calls.
"""

from __future__ import annotations

import base64
import io
import logging
import os
import uuid
import wave
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import settings
from app.services.ai.telephony_client import ExotelTelephonyClient
from app.services.sarvam_voice.config import SarvamVoiceConfig, get_sarvam_voice_config

logger = logging.getLogger(__name__)


class TelephonyAdapter:
    """Unified telephony adapter supporting Exotel (default), Twilio, and mock mode."""

    def __init__(
        self,
        config: Optional[SarvamVoiceConfig] = None,
        exotel_client: Optional[ExotelTelephonyClient] = None,
        mock: Optional[bool] = None,
    ):
        self.config = config or get_sarvam_voice_config()
        self.provider = self.config.telephony_provider
        self.exotel_client = exotel_client or ExotelTelephonyClient(mock=mock)
        self.mock = self.config.use_mock if mock is None else mock

    async def dispatch_outbound_call(
        self,
        to_mobile: str,
        lead_id: Optional[str] = None,
        callback_url: Optional[str] = None,
        provider_override: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Initiate an outbound phone call through the configured telephony provider."""
        active_provider = (provider_override or self.provider or "exotel").lower()

        if active_provider == "twilio":
            return await self._dispatch_twilio_call(
                to_mobile=to_mobile,
                lead_id=lead_id,
                callback_url=callback_url,
            )

        # Default: Exotel (reuses existing ExotelTelephonyClient contract)
        result = await self.exotel_client.dispatch_call(
            to_mobile=to_mobile,
            custom_field=lead_id,
            callback_url=callback_url,
            lead_id=lead_id,
        )
        result["provider"] = "exotel"
        return result

    async def _dispatch_twilio_call(
        self,
        to_mobile: str,
        lead_id: Optional[str] = None,
        callback_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        account_sid = os.environ.get("TWILIO_ACCOUNT_SID", getattr(settings, "TWILIO_ACCOUNT_SID", ""))
        auth_token = os.environ.get("TWILIO_AUTH_TOKEN", getattr(settings, "TWILIO_AUTH_TOKEN", ""))
        from_number = os.environ.get("TWILIO_PHONE_NUMBER", getattr(settings, "TWILIO_PHONE_NUMBER", ""))

        if self.mock or not (account_sid and auth_token and from_number):
            call_sid = f"mock-twilio-{uuid.uuid4().hex[:12]}"
            logger.info("Twilio Telephony [MOCK]: Dispatched call to %s (lead_id=%s)", to_mobile, lead_id)
            return {
                "success": True,
                "call_sid": call_sid,
                "status": "QUEUED",
                "to_mobile": to_mobile,
                "custom_field": lead_id,
                "provider": "twilio",
                "dispatched_at": datetime.now(timezone.utc).isoformat(),
                "mock": True,
            }

        ws_url = f"{self.config.public_ws_base_url}/v1/voice/ws/twilio?lead_id={lead_id or ''}"
        twiml = f"<Response><Connect><Stream url=\"{ws_url}\" /></Connect></Response>"
        url = f"https://api.twilio.com/2010-04-01/Accounts/{account_sid}/Calls.json"
        payload: Dict[str, Any] = {
            "To": to_mobile if to_mobile.startswith("+") else f"+91{to_mobile[-10:]}",
            "From": from_number,
            "Twiml": twiml,
        }
        if callback_url:
            payload["StatusCallback"] = callback_url

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, auth=(account_sid, auth_token), data=payload)
                if resp.status_code in (200, 201):
                    data = resp.json()
                    return {
                        "success": True,
                        "call_sid": data.get("sid"),
                        "status": str(data.get("status") or "QUEUED").upper(),
                        "provider": "twilio",
                        "raw": data,
                    }
                return {
                    "success": False,
                    "call_sid": None,
                    "status": "FAILED",
                    "provider": "twilio",
                    "error": f"Twilio HTTP {resp.status_code}: {resp.text[:300]}",
                }
        except Exception as exc:
            logger.exception("Twilio outbound call failed: %s", exc)
            return {
                "success": False,
                "call_sid": None,
                "status": "FAILED",
                "provider": "twilio",
                "error": str(exc),
            }

    @staticmethod
    def parse_ws_event(provider: str, message: Dict[str, Any]) -> Dict[str, Any]:
        """Normalize incoming Exotel AgentStream / Twilio Media Stream WebSocket events."""
        event_type = str(message.get("event") or "").lower()

        if event_type == "start":
            start_data = message.get("start") or {}
            custom_params = start_data.get("custom_parameters") or start_data.get("customParameters") or {}
            return {
                "event": "start",
                "stream_sid": message.get("stream_sid") or message.get("streamSid") or start_data.get("stream_sid"),
                "call_sid": start_data.get("call_sid") or start_data.get("callSid") or message.get("call_sid"),
                "lead_id": custom_params.get("lead_id") or custom_params.get("custom_field"),
                "mobile": (
                    start_data.get("from")
                    or start_data.get("From")
                    or start_data.get("caller")
                    or custom_params.get("mobile")
                    or message.get("from")
                    or ""
                ),
            }

        if event_type == "media":
            media = message.get("media") or {}
            payload_b64 = media.get("payload") or ""
            audio_bytes = b""
            if payload_b64:
                try:
                    audio_bytes = base64.b64decode(payload_b64)
                except Exception:
                    audio_bytes = b""
            return {
                "event": "media",
                "stream_sid": message.get("stream_sid") or message.get("streamSid"),
                "audio_bytes": audio_bytes,
                "text": media.get("text"),  # Optional text payload for local simulator testing
            }

        if event_type == "stop":
            return {
                "event": "stop",
                "stream_sid": message.get("stream_sid") or message.get("streamSid"),
            }

        return {"event": event_type or "unknown", "raw": message}

    @staticmethod
    def wav_base64_to_pcm_chunks(audio_base64: str, chunk_size: int = 3200) -> List[str]:
        """Strip WAV header if present and split raw 16-bit PCM into Exotel-compliant chunks.

        Exotel AgentStream expects raw 16-bit linear PCM (8 kHz mono, no RIFF header)
        in chunks whose byte length is a multiple of 320 bytes (3200 bytes = 200ms).
        """
        if not audio_base64:
            return []
        try:
            raw = base64.b64decode(audio_base64)
        except Exception:
            return []

        pcm = raw
        if raw[:4] == b"RIFF":
            try:
                with wave.open(io.BytesIO(raw), "rb") as wf:
                    pcm = wf.readframes(wf.getnframes())
            except Exception:
                pcm = raw[44:] if len(raw) > 44 else raw

        if not pcm:
            return []

        # Pad to a multiple of 320 bytes (Exotel AgentStream requirement)
        rem = len(pcm) % 320
        if rem:
            pcm += b"\x00" * (320 - rem)

        step = max(320, (chunk_size // 320) * 320)
        return [
            base64.b64encode(pcm[i : i + step]).decode("ascii")
            for i in range(0, len(pcm), step)
        ]

    @staticmethod
    def build_ws_media_frame(provider: str, stream_sid: str, audio_base64: str) -> Dict[str, Any]:
        """Encode synthesized TTS audio into Exotel AgentStream / Twilio Media Stream JSON frame."""
        if (provider or "").lower() == "twilio":
            return {
                "event": "media",
                "streamSid": stream_sid,
                "media": {"payload": audio_base64},
            }
        # Exotel AgentStream format
        return {
            "event": "media",
            "stream_sid": stream_sid,
            "media": {"payload": audio_base64},
        }

    async def fetch_exotel_call_metadata(self, call_sid: str) -> Dict[str, Any]:
        """Fetch caller mobile ('From') and RecordingUrl from Exotel Call Details API."""
        if not call_sid or self.mock:
            return {}
        sid = self.exotel_client.account_sid
        api_key = self.exotel_client.api_key
        api_token = self.exotel_client.api_token
        if not (sid and api_key and api_token):
            return {}
        primary = getattr(self.exotel_client, "subdomain", "api.exotel.com") or "api.exotel.com"
        candidates = [primary]
        alt = "api.in.exotel.com" if primary == "api.exotel.com" else "api.exotel.com"
        candidates.append(alt)

        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                for host in candidates:
                    url = f"https://{host}/v1/Accounts/{sid}/Calls/{call_sid}.json"
                    resp = await client.get(url, auth=(api_key, api_token))
                    if resp.status_code == 200:
                        call_obj = (resp.json() or {}).get("Call") or {}
                        return {
                            "from": str(call_obj.get("From") or ""),
                            "to": str(call_obj.get("To") or ""),
                            "recording_url": call_obj.get("RecordingUrl"),
                            "duration": call_obj.get("Duration"),
                            "status": call_obj.get("Status"),
                        }
        except Exception as exc:
            logger.warning("Exotel call metadata lookup failed for %s: %s", call_sid, exc)
        return {}
