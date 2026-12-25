"""Sarvam AI Speech-to-Text (Saaras) Service.

Optimized for 8 kHz Indian telephony audio and Hindi/Hinglish/English code-mixing.
REST Endpoint: POST https://api.sarvam.ai/speech-to-text
Auth Header: api-subscription-key: <SARVAM_API_KEY>
"""

from __future__ import annotations

import io
import logging
import wave
from typing import Any, Dict, Optional

import httpx

from app.services.sarvam_voice.config import SarvamVoiceConfig, get_sarvam_voice_config

logger = logging.getLogger(__name__)


def pcm16_to_wav_bytes(pcm_bytes: bytes, sample_rate: int = 8000, channels: int = 1) -> bytes:
    """Wrap raw 16-bit signed linear PCM audio into a valid WAV container."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)  # 16-bit PCM
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


class SarvamSTTService:
    """Async client for Sarvam Saaras Speech-to-Text API with safe mock fallback."""

    def __init__(
        self,
        config: Optional[SarvamVoiceConfig] = None,
        mock: Optional[bool] = None,
    ):
        self.config = config or get_sarvam_voice_config()
        self.mock = self.config.use_mock if mock is None else mock

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        filename: str = "utterance.wav",
        mime_type: str = "audio/wav",
        language_code: Optional[str] = None,
        mode: str = "transcribe",
        mock_transcript: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Transcribe audio clip bytes via Sarvam Saaras STT.

        Args:
            audio_bytes: Raw WAV/MP3/PCM audio bytes (if raw PCM, pass mime_type='audio/pcm').
            filename: Filename sent in multipart upload.
            mime_type: MIME type of audio_bytes.
            language_code: BCP-47 code (e.g. 'hi-IN', 'en-IN', 'unknown' for auto-detect).
            mode: Saaras mode ('transcribe', 'translate', 'codemix').
            mock_transcript: Optional deterministic text returned in mock/test mode.
        """
        lang = language_code or self.config.language_code

        if self.mock:
            transcript = mock_transcript or "Mujhe Alwar mein 40 lakh ke andar 2BHK flat dekhna hai."
            return {
                "success": True,
                "transcript": transcript,
                "language_code": lang,
                "model": self.config.stt_model,
                "mock": True,
            }

        payload_bytes = audio_bytes
        upload_mime = mime_type
        upload_name = filename
        if mime_type == "audio/pcm":
            payload_bytes = pcm16_to_wav_bytes(audio_bytes, sample_rate=self.config.sample_rate)
            upload_mime = "audio/wav"
            upload_name = "utterance.wav"

        url = f"{self.config.api_base_url}/speech-to-text"
        headers = {"api-subscription-key": self.config.api_key}
        form_data = {
            "model": self.config.stt_model,
            "language_code": lang,
            "mode": mode,
        }
        files = {"file": (upload_name, payload_bytes, upload_mime)}

        try:
            async with httpx.AsyncClient(timeout=self.config.request_timeout_seconds) as client:
                resp = await client.post(url, headers=headers, data=form_data, files=files)
                if resp.status_code in (200, 201):
                    data = resp.json()
                    return {
                        "success": True,
                        "transcript": str(data.get("transcript") or "").strip(),
                        "language_code": data.get("language_code") or lang,
                        "model": self.config.stt_model,
                        "raw": data,
                    }
                logger.error("Sarvam STT error HTTP %s: %s", resp.status_code, resp.text[:300])
                return {
                    "success": False,
                    "transcript": "",
                    "error": f"Sarvam STT HTTP {resp.status_code}: {resp.text[:300]}",
                }
        except Exception as exc:
            logger.exception("Sarvam STT request failed: %s", exc)
            return {
                "success": False,
                "transcript": "",
                "error": str(exc),
            }
