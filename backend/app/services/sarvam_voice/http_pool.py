"""Shared persistent HTTP keep-alive client for Sarvam Voice (STT / LLM / TTS).

Reusing TLS connections across turns eliminates ~250-400 ms of TCP+SSL handshake
overhead per API call on live phone conversations.
"""

from __future__ import annotations

from typing import Optional
import httpx

_VOICE_HTTP_CLIENT: Optional[httpx.AsyncClient] = None


def get_voice_http_client() -> httpx.AsyncClient:
    """Return a shared async HTTP client with connection pooling and keep-alive."""
    global _VOICE_HTTP_CLIENT
    if _VOICE_HTTP_CLIENT is None or _VOICE_HTTP_CLIENT.is_closed:
        _VOICE_HTTP_CLIENT = httpx.AsyncClient(
            timeout=httpx.Timeout(20.0, connect=5.0),
            limits=httpx.Limits(max_connections=40, max_keepalive_connections=20, keepalive_expiry=60.0),
        )
    return _VOICE_HTTP_CLIENT


async def close_voice_http_client() -> None:
    global _VOICE_HTTP_CLIENT
    if _VOICE_HTTP_CLIENT is not None and not _VOICE_HTTP_CLIENT.is_closed:
        await _VOICE_HTTP_CLIENT.aclose()
    _VOICE_HTTP_CLIENT = None
