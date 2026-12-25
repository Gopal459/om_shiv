"""Isolated Sarvam AI Voice Calling Service Package (Option A: Direct APIs).

All Sarvam AI speech-to-text (Saaras), conversational LLM (Sarvam-105B),
text-to-speech (Bulbul), real-time telephony WebSocket adapters, and live
in-call CRM tool helpers live cleanly inside this package without cluttering
the core CRM services.
"""

from app.services.sarvam_voice.config import SarvamVoiceConfig, get_sarvam_voice_config
from app.services.sarvam_voice.sarvam_stt import SarvamSTTService
from app.services.sarvam_voice.sarvam_tts import SarvamTTSService
from app.services.sarvam_voice.sarvam_llm import SarvamLLMService
from app.services.sarvam_voice.session_store import CallSessionStore, CallSessionState
from app.services.sarvam_voice.telephony_adapter import TelephonyAdapter
from app.services.sarvam_voice.call_orchestrator import SarvamCallOrchestrator

__all__ = [
    "SarvamVoiceConfig",
    "get_sarvam_voice_config",
    "SarvamSTTService",
    "SarvamTTSService",
    "SarvamLLMService",
    "CallSessionStore",
    "CallSessionState",
    "TelephonyAdapter",
    "SarvamCallOrchestrator",
]
