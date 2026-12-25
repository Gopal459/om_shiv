"""Configuration container for the isolated Sarvam AI Voice service."""

from __future__ import annotations

import os
from dataclasses import dataclass

from app.core.config import settings


@dataclass(frozen=True)
class SarvamVoiceConfig:
    api_key: str
    api_base_url: str
    stt_model: str
    tts_model: str
    tts_speaker: str
    llm_model: str
    language_code: str
    telephony_provider: str
    webhook_secret: str
    public_ws_base_url: str
    sample_rate: int = 8000
    request_timeout_seconds: float = 20.0

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key and self.api_key.strip())

    @property
    def use_mock(self) -> bool:
        if os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("TESTING", "").lower() in ("true", "1"):
            return True
        return not self.is_configured


def get_sarvam_voice_config() -> SarvamVoiceConfig:
    """Resolve current Sarvam Voice settings from env / app settings."""
    return SarvamVoiceConfig(
        api_key=os.environ.get("SARVAM_API_KEY", getattr(settings, "SARVAM_API_KEY", "")).strip(),
        api_base_url=os.environ.get(
            "SARVAM_API_BASE_URL",
            getattr(settings, "SARVAM_API_BASE_URL", "https://api.sarvam.ai"),
        ).rstrip("/"),
        stt_model=os.environ.get("SARVAM_STT_MODEL", getattr(settings, "SARVAM_STT_MODEL", "saaras:v4")),
        tts_model=os.environ.get("SARVAM_TTS_MODEL", getattr(settings, "SARVAM_TTS_MODEL", "bulbul:v4-flash")),
        tts_speaker=os.environ.get(
            "SARVAM_TTS_SPEAKER", getattr(settings, "SARVAM_TTS_SPEAKER", "simran_en_customer")
        ),
        llm_model=os.environ.get(
            "SARVAM_LLM_MODEL", getattr(settings, "SARVAM_LLM_MODEL", "sarvam-105b-conversations")
        ),
        language_code=os.environ.get("SARVAM_LANGUAGE_CODE", getattr(settings, "SARVAM_LANGUAGE_CODE", "hi-IN")),
        telephony_provider=os.environ.get(
            "VOICE_TELEPHONY_PROVIDER", getattr(settings, "VOICE_TELEPHONY_PROVIDER", "exotel")
        ).lower(),
        webhook_secret=os.environ.get("VOICE_WEBHOOK_SECRET", getattr(settings, "VOICE_WEBHOOK_SECRET", "")),
        public_ws_base_url=os.environ.get(
            "VOICE_PUBLIC_WS_BASE_URL", getattr(settings, "VOICE_PUBLIC_WS_BASE_URL", "")
        ).rstrip("/"),
    )
