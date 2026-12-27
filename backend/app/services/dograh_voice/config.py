"""Configuration container for the isolated Dograh AI Voice Calling service.

Environment variables:
  - VOICE_CALL_ENGINE    : Global switch (`sarvam` | `dograh`), defaults to `sarvam`.
  - DOGRAH_API_BASE_URL  : Dograh API base URL (default: `https://api.dograh.com`).
  - DOGRAH_API_KEY       : Developer API key (`dgr_...`) sent via `X-API-Key` header.
  - DOGRAH_WORKFLOW_ID   : Dograh Agent/Workflow ID (e.g. `17071` for Propira Priya).
  - DOGRAH_TRIGGER_UUID  : UUID from the workflow's API Trigger node.
  - DOGRAH_TRIGGER_MODE  : `live` (published workflow) or `test` (draft workflow).
  - DOGRAH_WEBHOOK_SECRET: Optional shared secret to authenticate Dograh post-call webhooks.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from app.core.config import settings

VALID_VOICE_ENGINES = ("sarvam", "dograh", "omnidim")


def get_active_voice_engine(override: str | None = None) -> str:
    """Resolve active voice calling engine (`sarvam`, `dograh`, or `omnidim`) from override or env."""
    raw = (
        override
        or os.environ.get("VOICE_CALL_ENGINE")
        or getattr(settings, "VOICE_CALL_ENGINE", "sarvam")
        or "sarvam"
    ).strip().lower()
    return raw if raw in VALID_VOICE_ENGINES else "sarvam"


@dataclass(frozen=True)
class DograhVoiceConfig:
    api_base_url: str
    api_key: str
    workflow_id: str
    agent_uuid: str
    trigger_uuid: str
    trigger_mode: str  # live | test
    webhook_secret: str
    request_timeout_seconds: float = 20.0

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key and (self.agent_uuid or self.trigger_uuid))

    @property
    def use_mock(self) -> bool:
        if os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("TESTING", "").lower() in ("true", "1"):
            return True
        return not self.is_configured

    def build_trigger_url(
        self,
        trigger_uuid: str | None = None,
        trigger_mode: str | None = None,
        agent_uuid: str | None = None,
    ) -> str:
        """Build Dograh outbound call URL.

        - If an API Trigger Node UUID (`DOGRAH_TRIGGER_UUID`) is set:
            POST {base}/api/v1/public/agent/{trigger_uuid}
            (or /api/v1/public/agent/test/{trigger_uuid} in test mode)
        - Otherwise uses the stable Agent / Workflow UUID (`DOGRAH_AGENT_UUID`):
            POST {base}/api/v1/public/agent/workflow/{agent_uuid}
            (or /api/v1/public/agent/test/workflow/{agent_uuid} in test mode)
        """
        mode = (trigger_mode or self.trigger_mode or "live").strip().lower()
        base = self.api_base_url.rstrip("/")
        prefix = f"{base}/api/v1/public/agent/test" if mode == "test" else f"{base}/api/v1/public/agent"

        resolved_trigger = (trigger_uuid if trigger_uuid is not None else self.trigger_uuid).strip()
        if resolved_trigger:
            return f"{prefix}/{resolved_trigger}"

        resolved_agent = (agent_uuid if agent_uuid is not None else self.agent_uuid).strip()
        return f"{prefix}/workflow/{resolved_agent}"


def get_dograh_voice_config() -> DograhVoiceConfig:
    """Resolve current Dograh AI Voice configuration from environment / app settings."""
    mode_raw = (
        os.environ.get("DOGRAH_TRIGGER_MODE", getattr(settings, "DOGRAH_TRIGGER_MODE", "live"))
        or "live"
    ).strip().lower()
    trigger_mode = "test" if mode_raw == "test" else "live"

    return DograhVoiceConfig(
        api_base_url=(
            os.environ.get(
                "DOGRAH_API_BASE_URL",
                getattr(settings, "DOGRAH_API_BASE_URL", "https://api.dograh.com"),
            )
            or "https://api.dograh.com"
        ).strip().rstrip("/"),
        api_key=os.environ.get("DOGRAH_API_KEY", getattr(settings, "DOGRAH_API_KEY", "")).strip(),
        workflow_id=str(
            os.environ.get("DOGRAH_WORKFLOW_ID", getattr(settings, "DOGRAH_WORKFLOW_ID", "")) or ""
        ).strip(),
        agent_uuid=os.environ.get(
            "DOGRAH_AGENT_UUID", getattr(settings, "DOGRAH_AGENT_UUID", "")
        ).strip(),
        trigger_uuid=os.environ.get(
            "DOGRAH_TRIGGER_UUID", getattr(settings, "DOGRAH_TRIGGER_UUID", "")
        ).strip(),
        trigger_mode=trigger_mode,
        webhook_secret=os.environ.get(
            "DOGRAH_WEBHOOK_SECRET", getattr(settings, "DOGRAH_WEBHOOK_SECRET", "")
        ).strip(),
    )
