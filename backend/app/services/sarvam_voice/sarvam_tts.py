"""Sarvam AI Text-to-Speech (Bulbul) Service.

Synthesizes natural Indian Hindi / Hinglish / English speech tuned for 8 kHz telephony.
REST Endpoint: POST https://api.sarvam.ai/text-to-speech
Auth Header: api-subscription-key: <SARVAM_API_KEY>
"""

from __future__ import annotations

import asyncio
import base64
import logging
import re
import shutil
from typing import Any, Dict, Optional

import httpx

from app.services.sarvam_voice.config import SarvamVoiceConfig, get_sarvam_voice_config
from app.services.sarvam_voice.http_pool import get_voice_http_client
from app.services.sarvam_voice.sarvam_stt import pcm16_to_wav_bytes

logger = logging.getLogger(__name__)

# Phonetic normalizations specifically for Microsoft edge-tts (hi-IN-SwaraNeural)
# so ambiguous Roman Hinglish words ("main", "mein", "doon", "hoon") sound 100% natural
_EDGE_TTS_PHONETIC_SUBS = [
    # English "main <place>" -> Devanagari "मेन <place>" so SwaraNeural doesn't read it as Hindi "मैं" (I)
    (re.compile(r"\bmain\s+(alwar|road|city|market|bazaar|chowk|highway|sector|town)\b", re.IGNORECASE), r"मेन \1"),
    # Hindi first-person "main <verb/object>" -> Devanagari "मैं"
    (
        re.compile(
            r"\bmain\s+(?=(?:aapki|aapko|aapke|aapka|note|priya|abhi|details|whatsapp|check|bhej|bata|kar|turant|jaldi|propira)\b)",
            re.IGNORECASE,
        ),
        "मैं ",
    ),
    (re.compile(r"\bmein\b", re.IGNORECASE), "में"),
    (re.compile(r"\bpar\b", re.IGNORECASE), "पर"),
    (re.compile(r"\bdoon\b", re.IGNORECASE), "दूँ"),
    (re.compile(r"\bhoon\b", re.IGNORECASE), "हूँ"),
]


def _prepare_edge_tts_text(text: str) -> str:
    """Normalize ambiguous Roman Hinglish words into clean Devanagari for hi-IN-SwaraNeural."""
    result = (text or "").strip()
    for pattern, repl in _EDGE_TTS_PHONETIC_SUBS:
        result = pattern.sub(repl, result)
    return result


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
            active_model = "edge-tts" if self.config.tts_provider == "edge" else self.config.tts_model
            active_speaker = self.config.edge_tts_voice if self.config.tts_provider == "edge" else voice_speaker
            return {
                "success": True,
                "audio_base64": base64.b64encode(wav_bytes).decode("ascii"),
                "sample_rate": rate,
                "speaker": active_speaker,
                "model": active_model,
                "provider": self.config.tts_provider,
                "language_code": lang,
                "mock": True,
            }

        # Route to free Microsoft edge-tts when profile is hybrid_low_cost (with automatic Sarvam fallback)
        if self.config.tts_provider == "edge":
            edge_res = await self._synthesize_edge_tts(clean_text, rate)
            if edge_res.get("success"):
                return edge_res
            if not self.config.api_key:
                return edge_res
            logger.warning("edge-tts failed (%s); falling back to Sarvam Bulbul TTS.", edge_res.get("error"))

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
            client = get_voice_http_client()
            resp = await client.post(url, headers=headers, json=payload, timeout=self.config.request_timeout_seconds)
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
                    "provider": "sarvam",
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

    async def _synthesize_edge_tts(self, text: str, sample_rate: int = 8000) -> Dict[str, Any]:
        """Synthesize Hindi/Hinglish speech via free edge-tts and convert MP3 -> 8kHz PCM WAV via ffmpeg."""
        ffmpeg_bin = shutil.which("ffmpeg")
        if not ffmpeg_bin:
            try:
                import imageio_ffmpeg

                ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
            except Exception:
                ffmpeg_bin = None
        if not ffmpeg_bin:
            return {"success": False, "audio_base64": "", "error": "ffmpeg binary not installed"}

        try:
            import edge_tts

            voice = self.config.edge_tts_voice or "hi-IN-SwaraNeural"
            tts_rate = self.config.edge_tts_rate or "+18%"
            spoken_text = _prepare_edge_tts_text(text[:500])
            # Natural Indian phone-call cadence (+18% default, configurable via EDGE_TTS_RATE)
            communicate = edge_tts.Communicate(spoken_text, voice=voice, rate=tts_rate)
            mp3_buf = bytearray()
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio" and chunk.get("data"):
                    mp3_buf.extend(chunk["data"])

            if not mp3_buf:
                return {"success": False, "audio_base64": "", "error": "edge-tts returned empty audio"}

            proc = await asyncio.create_subprocess_exec(
                ffmpeg_bin,
                "-loglevel",
                "error",
                "-i",
                "pipe:0",
                "-af",
                "silenceremove=start_periods=1:start_silence=0.02:start_threshold=-45dB",
                "-ar",
                str(sample_rate),
                "-ac",
                "1",
                "-f",
                "wav",
                "pipe:1",
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            wav_bytes, err_bytes = await asyncio.wait_for(proc.communicate(bytes(mp3_buf)), timeout=12.0)
            if proc.returncode != 0 or not wav_bytes:
                return {
                    "success": False,
                    "audio_base64": "",
                    "error": f"ffmpeg error: {err_bytes.decode('utf-8', errors='ignore')[:200]}",
                }

            return {
                "success": True,
                "audio_base64": base64.b64encode(wav_bytes).decode("ascii"),
                "sample_rate": sample_rate,
                "speaker": voice,
                "model": "edge-tts",
                "provider": "edge",
                "language_code": self.config.language_code,
            }
        except Exception as exc:
            return {"success": False, "audio_base64": "", "error": str(exc)}
