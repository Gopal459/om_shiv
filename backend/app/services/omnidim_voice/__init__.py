"""Isolated OmniDimension AI Voice Calling Service (https://omnidim.io).

Provides a 4th drop-in voice calling engine selectable via `VOICE_CALL_ENGINE=omnidim`
in `.env`, while reusing Propira CRM's existing TRAI quiet-hours, consent, deduplication,
call logs, and post-call Lead/Opportunity auto-conversion pipeline.
"""

from app.services.omnidim_voice.client import OmniDimVoiceClient, format_omnidim_transcript
from app.services.omnidim_voice.config import OmniDimVoiceConfig, get_omnidim_voice_config
from app.services.omnidim_voice.orchestrator import OmniDimCallOrchestrator

__all__ = [
    "OmniDimVoiceConfig",
    "get_omnidim_voice_config",
    "OmniDimVoiceClient",
    "format_omnidim_transcript",
    "OmniDimCallOrchestrator",
]
