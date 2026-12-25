"""Sarvam AI Text-to-Speech (Bulbul) Service.

Synthesizes natural Indian Hindi / Hinglish / English speech tuned for 8 kHz telephony.
REST Endpoint: POST https://api.sarvam.ai/text-to-speech
Auth Header: api-subscription-key: <SARVAM_API_KEY>
"""

from __future__ import annotations

import base64
import logging
from typing import Any, Dict, Optional

import httpx

from app.services.sarvam_voice.config import SarvamVoiceConfig, get_sarvam_voice_config
from app.services.sarvam_voice.sarvam_stt import pcm16_to_wav_bytes

logger = logging.getLogger(__name__)


class SarvamTTSService:
    """Async client for Sarvam Bulbul Text-to-Speech API with safe mock fallback."""

    def __init__(
        self,
        config: Optional[SarvamVoiceConfig] = None,
        mock: Optional[bool] = None,
    ):
        self.config = config or get_sarvam_voice_config()
        self.mock = self.config.use_mock if mock is None else mock

    async def synthesize_speech(
        self,
        text: str,
        language_code: Optional[str] = None,
        speaker: Optional[str] = None,
        sample_rate: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Convert spoken text into base64 WAV audio via Sarvam Bulbul TTS."""
        clean_text = (text or "").strip()
        if not clean_text:
            return {"success": False, "audio_base64": "", "error": "Empty text for TTS"}

        lang = language_code or self.config.language_code
        voice_speaker = speaker or self.config.tts_speaker
        rate = sample_rate or self.config.sample_rate

        if self.mock:
            # Generate 80ms silent 8kHz PCM WAV so downstream audio pipeline & tests receive valid WAV bytes
            silent_pcm = b"\x00\x00" * int(rate * 0.08)
            wav_bytes = pcm16_to_wav_bytes(silent_pcm, sample_rate=rate)
            return {
                "success": True,
                "audio_base64": base64.b64encode(wav_bytes).decode("ascii"),
                "sample_rate": rate,
                "speaker": voice_speaker,
                "model": self.config.tts_model,
                "language_code": lang,
                "mock": True,
            }

        url = f"{self.config.api_base_url}/text-to-speech"
        headers = {
            "api-subscription-key": self.config.api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "text": clean_text[:500],
            "target_language_code": lang,
            "model": self.config.tts_model,
            "speaker": voice_speaker,
            "speech_sample_rate": rate,
            "enable_preprocessing": True,
        }

        try:
            async with httpx.AsyncClient(timeout=self.config.request_timeout_seconds) as client:
                resp = await client.post(url, headers=headers, json=payload)
                if resp.status_code in (200, 201):
                    data = resp.json()
                    audios = data.get("audios") or []
                    audio_b64 = str(audios[0]) if audios else ""
                    return {
                        "success": bool(audio_b64),
                        "audio_base64": audio_b64,
                        "sample_rate": rate,
                        "speaker": voice_speaker,
                        "model": self.config.tts_model,
                        "language_code": lang,
                    }
                logger.error("Sarvam TTS error HTTP %s: %s", resp.status_code, resp.text[:300])
                return {
                    "success": False,
                    "audio_base64": "",
                    "error": f"Sarvam TTS HTTP {resp.status_code}: {resp.text[:300]}",
                }
        except Exception as exc:
            logger.exception("Sarvam TTS request failed: %s", exc)
            return {
                "success": False,
                "audio_base64": "",
                "error": str(exc),
            }
