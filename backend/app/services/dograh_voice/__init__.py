"""Isolated Dograh AI Voice Calling Service (https://app.dograh.com).

Provides a drop-in alternative voice calling engine selectable via
`VOICE_CALL_ENGINE=dograh` in `.env`, while reusing Propira CRM's
existing TRAI quiet-hours, consent, deduplication, call logs, and
post-call Lead/Opportunity auto-conversion pipeline.
"""

from app.services.dograh_voice.client import DograhVoiceClient, normalize_e164_indian_mobile
from app.services.dograh_voice.config import DograhVoiceConfig, get_dograh_voice_config, get_active_voice_engine
from app.services.dograh_voice.orchestrator import DograhCallOrchestrator

__all__ = [
    "DograhVoiceConfig",
    "get_dograh_voice_config",
    "get_active_voice_engine",
    "DograhVoiceClient",
    "normalize_e164_indian_mobile",
    "DograhCallOrchestrator",
]
