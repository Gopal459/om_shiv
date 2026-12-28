"""Configuration container for the isolated OmniDimension AI Voice Calling service.

Environment variables:
  - VOICE_CALL_ENGINE          : Global switch (`sarvam` | `dograh` | `livekit` | `omnidim`).
  - OMNIDIM_API_BASE_URL       : OmniDim REST API base URL (default: `https://backend.omnidim.io/api/v1`).
  - OMNIDIM_API_KEY            : Bearer API key for OmniDimension.
  - OMNIDIM_AGENT_ID           : OmniDimension Inbound/Default Bot ID (e.g. `297956`).
  - OMNIDIM_OUTBOUND_AGENT_ID  : Dedicated Outbound Bot ID (e.g. `298369`); falls back to `OMNIDIM_AGENT_ID`.
  - OMNIDIM_FROM_NUMBER_ID     : Optional imported phone number ID (omit to use OmniDim default carrier).
  - OMNIDIM_EXOTEL_WS_URL      : OmniDim Exotel inbound media WebSocket URL.
  - OMNIDIM_WEBHOOK_SECRET     : Optional shared secret to authenticate post-call webhooks.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from app.core.config import settings


@dataclass(frozen=True)
class OmniDimVoiceConfig:
    api_base_url: str
    api_key: str
    agent_id: str
    from_number_id: str
    exotel_ws_url: str
    webhook_secret: str
    outbound_agent_id: str = ""
    request_timeout_seconds: float = 20.0

    @property
    def effective_outbound_agent_id(self) -> str:
        """Return dedicated outbound agent ID when configured, else fall back to default agent_id."""
        return (self.outbound_agent_id or self.agent_id or "").strip()

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key and self.effective_outbound_agent_id)

    @property
    def use_mock(self) -> bool:
        if os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("TESTING", "").lower() in ("true", "1"):
            return True
        return not self.is_configured

    @property
    def dispatch_url(self) -> str:
        return f"{self.api_base_url.rstrip('/')}/calls/dispatch"

    def resolve_recording_url(self, raw_url: str | None) -> str | None:
        """Convert relative OmniDim recording paths (`/api/v1/recording/...`) into full HTTPS URLs."""
        val = (raw_url or "").strip()
        if not val:
            return None
        if val.startswith(("http://", "https://")):
            return val
        origin = self.api_base_url.rstrip("/")
        if origin.endswith("/api/v1"):
            origin = origin[:-7]
        return f"{origin}/{val.lstrip('/')}"


def get_omnidim_voice_config() -> OmniDimVoiceConfig:
    """Resolve current OmniDimension Voice configuration from environment / app settings."""
    return OmniDimVoiceConfig(
        api_base_url=(
            os.environ.get(
                "OMNIDIM_API_BASE_URL",
                getattr(settings, "OMNIDIM_API_BASE_URL", "https://backend.omnidim.io/api/v1"),
            )
            or "https://backend.omnidim.io/api/v1"
        ).strip().rstrip("/"),
        api_key=os.environ.get("OMNIDIM_API_KEY", getattr(settings, "OMNIDIM_API_KEY", "")).strip(),
        agent_id=str(
            os.environ.get("OMNIDIM_AGENT_ID", getattr(settings, "OMNIDIM_AGENT_ID", "297956")) or ""
        ).strip(),
        outbound_agent_id=str(
            os.environ.get(
                "OMNIDIM_OUTBOUND_AGENT_ID",
                getattr(settings, "OMNIDIM_OUTBOUND_AGENT_ID", ""),
            )
            or ""
        ).strip(),
        from_number_id=str(
            os.environ.get("OMNIDIM_FROM_NUMBER_ID", getattr(settings, "OMNIDIM_FROM_NUMBER_ID", "")) or ""
        ).strip(),
        exotel_ws_url=(
            os.environ.get(
                "OMNIDIM_EXOTEL_WS_URL",
                getattr(
                    settings,
                    "OMNIDIM_EXOTEL_WS_URL",
                    "wss://live.omnidim.io/media_exotel_community",
                ),
            )
            or "wss://live.omnidim.io/media_exotel_community"
        ).strip(),
        webhook_secret=os.environ.get(
            "OMNIDIM_WEBHOOK_SECRET", getattr(settings, "OMNIDIM_WEBHOOK_SECRET", "")
        ).strip(),
    )
