"""Configuration container for the isolated Voice Calling service.

Supports 3 ready-made `.env` presets via `VOICE_AI_PROFILE`:
  - `full_sarvam`         : Sarvam Saaras STT + Sarvam-105B LLM + Sarvam Bulbul TTS
  - `hybrid_low_cost`     : Groq Whisper STT + Sarvam-105B LLM + edge-tts (Sarvam fallback)
  - `hybrid_best_balance` : Groq Whisper STT + Sarvam-105B LLM + Sarvam Bulbul TTS

Optional per-component overrides: `VOICE_STT_PROVIDER`, `VOICE_LLM_PROVIDER`, `VOICE_TTS_PROVIDER`.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from app.core.config import settings

VOICE_PROFILES = {
    "full_sarvam": ("sarvam", "sarvam", "sarvam"),
    "hybrid_low_cost": ("groq", "sarvam", "edge"),
    "hybrid_best_balance": ("groq", "sarvam", "sarvam"),
}


@dataclass(frozen=True)
class SarvamVoiceConfig:
    profile: str
    stt_provider: str  # sarvam | groq
    llm_provider: str  # sarvam | openai
    tts_provider: str  # sarvam | edge
    api_key: str
    api_base_url: str
    stt_model: str
    tts_model: str
    tts_speaker: str
    llm_model: str
    language_code: str
    groq_api_key: str
    groq_stt_model: str
    openai_api_key: str
    openai_model: str
    openai_base_url: str
    edge_tts_voice: str
    telephony_provider: str
    webhook_secret: str
    public_ws_base_url: str
    edge_tts_rate: str = "+18%"
    sample_rate: int = 8000
    request_timeout_seconds: float = 20.0

    @property
    def is_configured(self) -> bool:
        has_stt = (
            (self.stt_provider == "groq" and (bool(self.groq_api_key) or bool(self.openai_api_key)))
            or (self.stt_provider == "openai" and bool(self.openai_api_key))
            or bool(self.api_key)
        )
        has_llm = (self.llm_provider == "openai" and bool(self.openai_api_key)) or bool(self.api_key)
        has_tts = (self.tts_provider == "edge") or bool(self.api_key)
        return bool(has_stt and has_llm and has_tts)

    @property
    def use_mock(self) -> bool:
        if os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("TESTING", "").lower() in ("true", "1"):
            return True
        return not self.is_configured


def get_sarvam_voice_config() -> SarvamVoiceConfig:
    """Resolve current Voice AI profile and provider credentials from env / app settings."""
    raw_profile = (
        os.environ.get("VOICE_AI_PROFILE", getattr(settings, "VOICE_AI_PROFILE", "full_sarvam"))
        or "full_sarvam"
    ).strip().lower()
    profile = raw_profile if raw_profile in VOICE_PROFILES else "full_sarvam"
    default_stt, default_llm, default_tts = VOICE_PROFILES[profile]

    stt_provider = (
        os.environ.get("VOICE_STT_PROVIDER", getattr(settings, "VOICE_STT_PROVIDER", "")) or default_stt
    ).strip().lower()
    llm_provider = (
        os.environ.get("VOICE_LLM_PROVIDER", getattr(settings, "VOICE_LLM_PROVIDER", "")) or default_llm
    ).strip().lower()
    tts_provider = (
        os.environ.get("VOICE_TTS_PROVIDER", getattr(settings, "VOICE_TTS_PROVIDER", "")) or default_tts
    ).strip().lower()

    return SarvamVoiceConfig(
        profile=profile,
        stt_provider=stt_provider,
        llm_provider=llm_provider,
        tts_provider=tts_provider,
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
        groq_api_key=os.environ.get("GROQ_API_KEY", getattr(settings, "GROQ_API_KEY", "")).strip(),
        groq_stt_model=os.environ.get(
            "GROQ_STT_MODEL", getattr(settings, "GROQ_STT_MODEL", "whisper-large-v3-turbo")
        ),
        openai_api_key=os.environ.get("OPENAI_API_KEY", getattr(settings, "OPENAI_API_KEY", "")).strip(),
        openai_model=os.environ.get("OPENAI_MODEL", getattr(settings, "OPENAI_MODEL", "gpt-4o-mini")),
        openai_base_url=os.environ.get(
            "OPENAI_BASE_URL", getattr(settings, "OPENAI_BASE_URL", "https://api.openai.com/v1")
        ).rstrip("/"),
        edge_tts_voice=os.environ.get(
            "EDGE_TTS_VOICE", getattr(settings, "EDGE_TTS_VOICE", "hi-IN-SwaraNeural")
        ),
        edge_tts_rate=os.environ.get(
            "EDGE_TTS_RATE", getattr(settings, "EDGE_TTS_RATE", "+18%")
        ),
        telephony_provider=os.environ.get(
            "VOICE_TELEPHONY_PROVIDER", getattr(settings, "VOICE_TELEPHONY_PROVIDER", "exotel")
        ).lower(),
        webhook_secret=os.environ.get("VOICE_WEBHOOK_SECRET", getattr(settings, "VOICE_WEBHOOK_SECRET", "")),
        public_ws_base_url=os.environ.get(
            "VOICE_PUBLIC_WS_BASE_URL", getattr(settings, "VOICE_PUBLIC_WS_BASE_URL", "")
        ).rstrip("/"),
    )
