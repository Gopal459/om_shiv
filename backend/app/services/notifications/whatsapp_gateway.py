"""Direct Meta WhatsApp Cloud API Gateway (Graph API v21.0).

Replaces third-party BSPs (DoubleTick) with a direct, in-house Meta WhatsApp
Cloud API integration supporting:
  - Freeform text messages (24-hour customer service window)
  - Approved message templates (OTP, alerts, follow-ups outside 24h window)
  - Media messages (images, PDF brochures, videos, audio)
  - Interactive quick-reply button messages
  - Read receipts (blue ticks)
  - Automatic phone normalization, exponential-backoff retries, and safe dev mock mode
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

GRAPH_BASE_URL = "https://graph.facebook.com"
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


def normalize_whatsapp_phone(mobile: str) -> str:
    """Normalize phone number to Meta Cloud API E.164 digits without '+' (e.g. 919829012345)."""
    digits = re.sub(r"\D", "", str(mobile or ""))
    if digits.startswith("0") and len(digits) == 11:
        digits = digits[1:]
    if len(digits) == 10:
        return f"91{digits}"
    return digits


class WhatsAppGateway:
    """Direct Meta WhatsApp Cloud API gateway with graceful mock fallback for dev/testing."""

    def __init__(
        self,
        access_token: Optional[str] = None,
        phone_number_id: Optional[str] = None,
        api_version: Optional[str] = None,
        otp_template: Optional[str] = None,
        timeout_seconds: Optional[float] = None,
        max_retries: int = 2,
        force_live: bool = False,
        # Legacy aliases retained only for backward compatibility with older tests
        api_key: Optional[str] = None,
        api_url: Optional[str] = None,
    ):
        raw_token = (
            access_token
            if access_token is not None
            else (api_key if api_key is not None else (os.environ.get("WHATSAPP_CLOUD_TOKEN") or settings.WHATSAPP_CLOUD_TOKEN or ""))
        )
        raw_phone_id = (
            phone_number_id
            if phone_number_id is not None
            else (os.environ.get("WHATSAPP_PHONE_NUMBER_ID") or settings.WHATSAPP_PHONE_NUMBER_ID or "")
        )
        self.access_token = str(raw_token).strip()
        self.phone_number_id = str(raw_phone_id).strip()
        self.api_version = (
            api_version
            or os.environ.get("WHATSAPP_CLOUD_API_VERSION")
            or settings.WHATSAPP_CLOUD_API_VERSION
            or "v21.0"
        ).strip()
        self.otp_template = (
            otp_template
            or os.environ.get("WHATSAPP_OTP_TEMPLATE")
            or settings.WHATSAPP_OTP_TEMPLATE
            or "auth_otp"
        ).strip()
        self.timeout_seconds = float(
            timeout_seconds
            if timeout_seconds is not None
            else getattr(settings, "WHATSAPP_API_TIMEOUT_SECONDS", 10.0)
        )
        self.max_retries = max(0, int(max_retries))
        self.force_live = force_live
        self._explicit_api_url = (api_url or "").strip()

        # In-memory audit buffer (used in tests/dev) and last dispatch metadata
        self.sent_messages: List[Dict[str, Any]] = []
        self.last_wamid: Optional[str] = None
        self.last_error: Optional[str] = None
        self.last_response: Optional[Dict[str, Any]] = None

    @property
    def is_configured(self) -> bool:
        """Return True when Meta Cloud API token and phone number ID are present."""
        return bool(self.access_token and self.phone_number_id)

    @property
    def messages_url(self) -> str:
        """Full Graph API messages endpoint URL."""
        if self._explicit_api_url:
            return f"{self._explicit_api_url.rstrip('/')}/messages"
        return f"{GRAPH_BASE_URL}/{self.api_version}/{self.phone_number_id}/messages"

    def _should_mock(self) -> bool:
        if self.force_live and self.is_configured:
            return False
        if (
            os.environ.get("PYTEST_CURRENT_TEST")
            or os.environ.get("TESTING", "").lower() in ("true", "1")
            or not self.is_configured
        ):
            return True
        return False

    async def _post_graph(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """POST a payload to Meta WhatsApp Cloud API with exponential-backoff retries."""
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        last_status: Optional[int] = None
        last_error: Optional[str] = None
        last_body: Optional[Dict[str, Any]] = None

        for attempt in range(self.max_retries + 1):
            try:
                async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                    response = await client.post(
                        self.messages_url,
                        json=payload,
                        headers=headers,
                    )
                last_status = response.status_code
                try:
                    last_body = response.json()
                except Exception:
                    last_body = {"raw": response.text[:500]}

                if response.status_code in (200, 201):
                    wamid = None
                    messages = last_body.get("messages") if isinstance(last_body, dict) else None
                    if isinstance(messages, list) and messages:
                        wamid = messages[0].get("id")
                    self.last_wamid = wamid
                    self.last_error = None
                    self.last_response = last_body
                    return {
                        "ok": True,
                        "mock": False,
                        "wamid": wamid,
                        "status_code": response.status_code,
                        "response": last_body,
                        "error": None,
                    }

                err_obj = (last_body.get("error") if isinstance(last_body, dict) else None) or {}
                err_code = err_obj.get("code")
                err_msg = err_obj.get("message") or response.text[:300]
                last_error = f"HTTP {response.status_code}" + (
                    f" (code {err_code}): {err_msg}" if err_code else f": {err_msg}"
                )

                if response.status_code in RETRYABLE_STATUS_CODES and attempt < self.max_retries:
                    await asyncio.sleep(0.5 * (2**attempt))
                    continue
                break
            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                last_error = f"Network/Timeout error: {exc}"
                if attempt < self.max_retries:
                    await asyncio.sleep(0.5 * (2**attempt))
                    continue
                break
            except Exception as exc:
                last_error = f"Unexpected error: {exc}"
                break

        self.last_wamid = None
        self.last_error = last_error
        self.last_response = last_body
        logger.warning("Meta WhatsApp Cloud API call failed: %s", last_error)
        return {
            "ok": False,
            "mock": False,
            "wamid": None,
            "status_code": last_status,
            "response": last_body,
            "error": last_error,
        }

    async def send_message_detailed(
        self,
        mobile: str,
        text: str,
        preview_url: bool = False,
    ) -> Dict[str, Any]:
        """Send a freeform text message via Meta WhatsApp Cloud API and return full metadata."""
        to_number = normalize_whatsapp_phone(mobile)
        if self._should_mock():
            mock_wamid = f"wamid.mock.{to_number}.{len(self.sent_messages) + 1}"
            logger.info(
                "WhatsApp Cloud Gateway [MOCK]: Dispatched text to %s: %s",
                to_number,
                (text or "")[:60],
            )
            self.sent_messages.append(
                {
                    "mobile": mobile,
                    "to": to_number,
                    "type": "text",
                    "text": text,
                    "wamid": mock_wamid,
                    "channel": "WHATSAPP",
                }
            )
            self.last_wamid = mock_wamid
            self.last_error = None
            return {
                "ok": True,
                "mock": True,
                "wamid": mock_wamid,
                "status_code": 200,
                "response": {"mock": True},
                "error": None,
            }

        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": "text",
            "text": {
                "preview_url": preview_url,
                "body": text,
            },
        }
        result = await self._post_graph(payload)
        if result["ok"]:
            logger.info("WhatsApp Cloud text dispatched to %s (wamid=%s)", to_number, result["wamid"])
        return result

    async def send_message(
        self,
        mobile: str,
        text: str,
        preview_url: bool = False,
    ) -> bool:
        """Send freeform text message via Meta WhatsApp Cloud API. Returns True on success."""
        result = await self.send_message_detailed(mobile=mobile, text=text, preview_url=preview_url)
        return bool(result["ok"])

    async def send_template(
        self,
        mobile: str,
        template_name: str,
        language_code: str = "en",
        components: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Send an approved Meta WhatsApp Template message (required outside 24h window)."""
        to_number = normalize_whatsapp_phone(mobile)
        if self._should_mock():
            mock_wamid = f"wamid.mock.tpl.{to_number}.{len(self.sent_messages) + 1}"
            logger.info(
                "WhatsApp Cloud Gateway [MOCK]: Dispatched template '%s' to %s",
                template_name,
                to_number,
            )
            self.sent_messages.append(
                {
                    "mobile": mobile,
                    "to": to_number,
                    "type": "template",
                    "template": template_name,
                    "language": language_code,
                    "components": components or [],
                    "wamid": mock_wamid,
                    "channel": "WHATSAPP",
                }
            )
            self.last_wamid = mock_wamid
            self.last_error = None
            return {
                "ok": True,
                "mock": True,
                "wamid": mock_wamid,
                "status_code": 200,
                "response": {"mock": True},
                "error": None,
            }

        template_obj: Dict[str, Any] = {
            "name": template_name,
            "language": {"code": language_code},
        }
        if components:
            template_obj["components"] = components

        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": "template",
            "template": template_obj,
        }
        result = await self._post_graph(payload)
        if result["ok"]:
            logger.info(
                "WhatsApp Cloud template '%s' dispatched to %s (wamid=%s)",
                template_name,
                to_number,
                result["wamid"],
            )
        return result

    async def send_otp(self, mobile: str, otp: str) -> bool:
        """Send 6-digit numeric OTP via Meta WhatsApp Cloud API authentication template."""
        to_number = normalize_whatsapp_phone(mobile)
        if self._should_mock():
            mock_wamid = f"wamid.mock.otp.{to_number}.{len(self.sent_messages) + 1}"
            logger.info("WhatsApp Cloud Gateway [MOCK]: Dispatched OTP to %s", to_number)
            self.sent_messages.append(
                {
                    "mobile": mobile,
                    "to": to_number,
                    "type": "otp",
                    "otp": otp,
                    "template": self.otp_template,
                    "wamid": mock_wamid,
                    "channel": "WHATSAPP",
                }
            )
            self.last_wamid = mock_wamid
            self.last_error = None
            return True

        components = [
            {
                "type": "body",
                "parameters": [{"type": "text", "text": str(otp)}],
            },
            {
                "type": "button",
                "sub_type": "url",
                "index": "0",
                "parameters": [{"type": "text", "text": str(otp)}],
            },
        ]
        result = await self.send_template(
            mobile=mobile,
            template_name=self.otp_template,
            language_code="en",
            components=components,
        )
        return bool(result["ok"])

    async def send_media(
        self,
        mobile: str,
        media_type: str,
        media_url: str,
        caption: Optional[str] = None,
        filename: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Send media (image, document, video, audio) by public HTTPS link."""
        mtype = media_type.strip().lower()
        if mtype not in {"image", "document", "video", "audio"}:
            return {
                "ok": False,
                "mock": False,
                "wamid": None,
                "status_code": 400,
                "response": None,
                "error": f"Unsupported media_type '{media_type}'",
            }

        to_number = normalize_whatsapp_phone(mobile)
        if self._should_mock():
            mock_wamid = f"wamid.mock.media.{to_number}.{len(self.sent_messages) + 1}"
            self.sent_messages.append(
                {
                    "mobile": mobile,
                    "to": to_number,
                    "type": mtype,
                    "media_url": media_url,
                    "caption": caption,
                    "filename": filename,
                    "wamid": mock_wamid,
                    "channel": "WHATSAPP",
                }
            )
            self.last_wamid = mock_wamid
            self.last_error = None
            return {
                "ok": True,
                "mock": True,
                "wamid": mock_wamid,
                "status_code": 200,
                "response": {"mock": True},
                "error": None,
            }

        media_obj: Dict[str, Any] = {"link": media_url}
        if caption and mtype in {"image", "document", "video"}:
            media_obj["caption"] = caption
        if filename and mtype == "document":
            media_obj["filename"] = filename

        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": mtype,
            mtype: media_obj,
        }
        return await self._post_graph(payload)

    async def send_interactive_buttons(
        self,
        mobile: str,
        body_text: str,
        buttons: List[Dict[str, str]],
        header_text: Optional[str] = None,
        footer_text: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Send an interactive quick-reply button message (up to 3 buttons per Meta spec)."""
        to_number = normalize_whatsapp_phone(mobile)
        formatted_buttons = [
            {
                "type": "reply",
                "reply": {
                    "id": str(btn.get("id") or f"btn_{idx + 1}")[:256],
                    "title": str(btn.get("title") or "Select")[:20],
                },
            }
            for idx, btn in enumerate(buttons[:3])
        ]

        if self._should_mock():
            mock_wamid = f"wamid.mock.btn.{to_number}.{len(self.sent_messages) + 1}"
            self.sent_messages.append(
                {
                    "mobile": mobile,
                    "to": to_number,
                    "type": "interactive",
                    "body": body_text,
                    "buttons": formatted_buttons,
                    "wamid": mock_wamid,
                    "channel": "WHATSAPP",
                }
            )
            self.last_wamid = mock_wamid
            self.last_error = None
            return {
                "ok": True,
                "mock": True,
                "wamid": mock_wamid,
                "status_code": 200,
                "response": {"mock": True},
                "error": None,
            }

        interactive: Dict[str, Any] = {
            "type": "button",
            "body": {"text": body_text},
            "action": {"buttons": formatted_buttons},
        }
        if header_text:
            interactive["header"] = {"type": "text", "text": header_text[:60]}
        if footer_text:
            interactive["footer"] = {"text": footer_text[:60]}

        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": "interactive",
            "interactive": interactive,
        }
        return await self._post_graph(payload)

    async def mark_as_read(self, wamid: str) -> bool:
        """Mark an inbound WhatsApp message as read (blue ticks)."""
        if not wamid or self._should_mock():
            return True
        payload = {
            "messaging_product": "whatsapp",
            "status": "read",
            "message_id": wamid,
        }
        result = await self._post_graph(payload)
        return bool(result["ok"])

    async def download_media(self, media_id: str) -> Optional[tuple[bytes, str]]:
        """Download inbound WhatsApp media (image/document) by Meta media_id.

        Step 1: GET https://graph.facebook.com/{version}/{media_id} -> returns temporary download URL.
        Step 2: GET {url} with Bearer token -> returns (bytes, mime_type).
        """
        if not media_id or self._should_mock():
            return None
        headers = {"Authorization": f"Bearer {self.access_token}"}
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                meta_resp = await client.get(
                    f"{GRAPH_BASE_URL}/{self.api_version}/{media_id}",
                    headers=headers,
                )
                if meta_resp.status_code != 200:
                    logger.warning("Meta media lookup failed for %s: HTTP %s", media_id, meta_resp.status_code)
                    return None
                meta_data = meta_resp.json()
                media_url = meta_data.get("url")
                mime_type = str(meta_data.get("mime_type") or "image/jpeg")
                if not media_url:
                    return None

                file_resp = await client.get(media_url, headers=headers)
                if file_resp.status_code != 200:
                    logger.warning("Meta media download failed for %s: HTTP %s", media_id, file_resp.status_code)
                    return None
                return file_resp.content, mime_type
        except Exception as exc:
            logger.warning("Meta media download exception for %s: %s", media_id, exc)
            return None


whatsapp_gateway = WhatsAppGateway()
