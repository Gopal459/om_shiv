"""Async Firebase Cloud Messaging (FCM HTTP v1) push gateway using httpx and PyJWT."""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

import httpx
import jwt

from app.core.config import settings

logger = logging.getLogger(__name__)

FCM_MESSAGING_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token"
DEFAULT_PROJECT_ID = "propira-c11ef"
PROPIRA_BRAND_COLOR = "#D7191F"


def stringify_fcm_data(data: Optional[Dict[str, Any]]) -> Dict[str, str]:
    """Coerce all non-None keys and values in an FCM data payload to strings."""
    if not data:
        return {}
    result: Dict[str, str] = {}
    for key, val in data.items():
        if key is None or val is None:
            continue
        if isinstance(val, bool):
            str_val = "true" if val else "false"
        elif isinstance(val, (dict, list)):
            str_val = json.dumps(val, separators=(",", ":"))
        else:
            str_val = str(val)
        result[str(key)] = str_val
    return result


def _is_unregistered_fcm_response(resp: httpx.Response) -> bool:
    """Return True if an FCM HTTP v1 error response indicates a dead or invalid registration token."""
    if resp.status_code == 404:
        return True
    if resp.status_code < 400:
        return False

    raw_text = ""
    err_obj: Dict[str, Any] = {}
    try:
        parsed = resp.json()
        if isinstance(parsed, dict):
            err_obj = parsed.get("error") if isinstance(parsed.get("error"), dict) else parsed
        raw_text = json.dumps(parsed)
    except Exception:
        raw_text = resp.text or ""

    upper_raw = raw_text.upper()
    if "UNREGISTERED" in upper_raw:
        return True

    status_code_str = str(err_obj.get("status") or err_obj.get("errorCode") or "").upper()
    details = err_obj.get("details")
    detail_codes: List[str] = []
    if isinstance(details, list):
        for item in details:
            if isinstance(item, dict) and item.get("errorCode"):
                detail_codes.append(str(item["errorCode"]).upper())

    if "UNREGISTERED" in status_code_str or "UNREGISTERED" in detail_codes:
        return True

    if resp.status_code == 400 and (
        "INVALID_ARGUMENT" in status_code_str
        or "INVALID_ARGUMENT" in detail_codes
        or "INVALID_ARGUMENT" in upper_raw
    ):
        message_lower = str(err_obj.get("message") or raw_text).lower()
        if "registration" in message_lower or "token" in message_lower:
            return True

    return False


class FCMGateway:
    """Non-blocking FCM HTTP v1 gateway with RS256 OAuth2 bearer token exchange and caching."""

    def __init__(
        self,
        *,
        project_id: Optional[str] = None,
        service_account_path: Optional[str] = None,
        service_account_json: Optional[str] = None,
        service_account_info: Optional[Dict[str, Any]] = None,
        http_timeout: float = 10.0,
    ) -> None:
        self._override_project_id = project_id
        self._override_path = service_account_path
        self._override_json = service_account_json
        self._override_info = service_account_info
        self._http_timeout = float(http_timeout)

        self._cached_credentials: Optional[Dict[str, Any]] = None
        self._cached_project_id: str = ""
        self._cached_fingerprint: Optional[Tuple[Any, ...]] = None

        self._access_token: Optional[str] = None
        self._access_token_expiry: float = 0.0
        self._token_lock = asyncio.Lock()

        self._http_client: Optional[httpx.AsyncClient] = None
        self._http_client_loop: Optional[asyncio.AbstractEventLoop] = None
        self._http_client_factory: Any = None

    async def _get_http_client(self) -> httpx.AsyncClient:
        """Return a shared persistent httpx.AsyncClient, recreating if closed or bound to a closed/different loop."""
        current_loop = asyncio.get_running_loop()
        client = self._http_client
        needs_recreate = (
            client is None
            or bool(getattr(client, "is_closed", False))
            or self._http_client_loop is not current_loop
            or (self._http_client_loop is not None and self._http_client_loop.is_closed())
            or self._http_client_factory is not httpx.AsyncClient
        )
        if needs_recreate:
            if (
                client is not None
                and not bool(getattr(client, "is_closed", False))
                and self._http_client_loop is current_loop
                and not current_loop.is_closed()
            ):
                aclose_fn = getattr(client, "aclose", None)
                if callable(aclose_fn):
                    try:
                        await aclose_fn()
                    except Exception:
                        pass
            client = httpx.AsyncClient(timeout=self._http_timeout)
            self._http_client = client
            self._http_client_loop = current_loop
            self._http_client_factory = httpx.AsyncClient
        return client

    async def aclose(self) -> None:
        """Close the shared httpx.AsyncClient connection pool if open."""
        client = self._http_client
        client_loop = self._http_client_loop
        self._http_client = None
        self._http_client_loop = None
        self._http_client_factory = None
        if client is None or bool(getattr(client, "is_closed", False)):
            return
        if client_loop is not None and client_loop.is_closed():
            return
        aclose_fn = getattr(client, "aclose", None)
        if callable(aclose_fn):
            try:
                await aclose_fn()
            except Exception as exc:
                logger.debug("Ignoring error while closing FCM httpx client: %s", exc)

    def reload_credentials(self) -> None:
        """Clear memoized service-account credentials and cached OAuth2 bearer token."""
        self._cached_credentials = None
        self._cached_project_id = ""
        self._cached_fingerprint = None
        self._access_token = None
        self._access_token_expiry = 0.0

    def _current_config_sources(self) -> Tuple[Optional[str], str, str]:
        eff_proj = (
            self._override_project_id
            if self._override_project_id is not None
            else getattr(settings, "FIREBASE_PROJECT_ID", DEFAULT_PROJECT_ID)
        )
        eff_json = (
            self._override_json
            if self._override_json is not None
            else getattr(settings, "FIREBASE_SERVICE_ACCOUNT_JSON", "")
        )
        eff_path = (
            self._override_path
            if self._override_path is not None
            else getattr(settings, "FIREBASE_SERVICE_ACCOUNT_PATH", "")
        )
        return (
            str(eff_proj or "").strip() or None,
            str(eff_json or "").strip(),
            str(eff_path or "").strip(),
        )

    @staticmethod
    def _parse_service_account_json(raw_value: str) -> Optional[Dict[str, Any]]:
        cleaned = raw_value.strip()
        if not cleaned:
            return None
        if cleaned.startswith("{"):
            parsed = json.loads(cleaned)
            return parsed if isinstance(parsed, dict) else None

        padded = cleaned + ("=" * (-len(cleaned) % 4))
        decoded_bytes = base64.b64decode(padded)
        parsed = json.loads(decoded_bytes.decode("utf-8"))
        return parsed if isinstance(parsed, dict) else None

    def _ensure_credentials_loaded(self) -> Tuple[Optional[Dict[str, Any]], str]:
        eff_proj, eff_json, eff_path = self._current_config_sources()
        fingerprint = (id(self._override_info), eff_proj, eff_json, eff_path)

        if self._cached_fingerprint == fingerprint:
            return self._cached_credentials, self._cached_project_id

        # Configuration changed or first load: reset cached OAuth token
        self._access_token = None
        self._access_token_expiry = 0.0
        self._cached_credentials = None
        self._cached_project_id = ""
        self._cached_fingerprint = fingerprint

        loaded: Optional[Dict[str, Any]] = None
        try:
            if isinstance(self._override_info, dict) and self._override_info:
                loaded = dict(self._override_info)
            elif eff_json:
                loaded = self._parse_service_account_json(eff_json)
            elif eff_path:
                expanded = os.path.expanduser(eff_path)
                if os.path.isfile(expanded):
                    with open(expanded, "r", encoding="utf-8") as fh:
                        parsed = json.load(fh)
                        if isinstance(parsed, dict):
                            loaded = parsed
                else:
                    logger.warning("Firebase service account file not found at: %s", expanded)
        except Exception as exc:
            logger.warning("Failed to load Firebase service account credentials: %s", exc)
            loaded = None

        if not loaded:
            return None, ""

        client_email = str(loaded.get("client_email") or "").strip()
        private_key = str(loaded.get("private_key") or "").strip()
        if "\\n" in private_key and "\n" not in private_key:
            private_key = private_key.replace("\\n", "\n")

        if not client_email or not private_key:
            logger.warning("Firebase service account JSON missing client_email or private_key.")
            return None, ""

        loaded = dict(loaded)
        loaded["client_email"] = client_email
        loaded["private_key"] = private_key

        if self._override_project_id and str(self._override_project_id).strip():
            resolved_project_id = str(self._override_project_id).strip()
        elif eff_proj and eff_proj != DEFAULT_PROJECT_ID:
            resolved_project_id = eff_proj
        else:
            resolved_project_id = str(loaded.get("project_id") or eff_proj or DEFAULT_PROJECT_ID).strip()

        if not resolved_project_id:
            return None, ""

        self._cached_credentials = loaded
        self._cached_project_id = resolved_project_id
        return self._cached_credentials, self._cached_project_id

    def is_configured(self) -> bool:
        """Return True when valid Firebase service-account credentials and project ID are available."""
        creds, project_id = self._ensure_credentials_loaded()
        return bool(creds and project_id)

    async def _get_access_token(self, client: httpx.AsyncClient, creds: Dict[str, Any]) -> str:
        """Return a valid Google OAuth2 bearer token, refreshing via RS256 JWT when within 300s of expiry."""
        now_ts = time.time()
        if self._access_token and now_ts < (self._access_token_expiry - 300):
            return self._access_token

        async with self._token_lock:
            now_ts = time.time()
            if self._access_token and now_ts < (self._access_token_expiry - 300):
                return self._access_token

            iat = int(now_ts)
            exp = iat + 3600
            token_uri = str(creds.get("token_uri") or DEFAULT_TOKEN_URI).strip() or DEFAULT_TOKEN_URI
            claims = {
                "iss": creds["client_email"],
                "sub": creds["client_email"],
                "scope": FCM_MESSAGING_SCOPE,
                "aud": token_uri,
                "iat": iat,
                "exp": exp,
            }
            assertion = jwt.encode(claims, creds["private_key"], algorithm="RS256")
            resp = await client.post(
                token_uri,
                data={
                    "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                    "assertion": assertion,
                },
            )
            if resp.status_code >= 400:
                raise RuntimeError(
                    f"OAuth2 token exchange failed with HTTP {resp.status_code}: {(resp.text or '')[:300]}"
                )
            token_payload = resp.json()
            access_token = str(token_payload.get("access_token") or "").strip()
            if not access_token:
                raise RuntimeError("OAuth2 token response missing access_token")

            expires_in = float(token_payload.get("expires_in") or 3600)
            self._access_token = access_token
            self._access_token_expiry = time.time() + expires_in
            return access_token

    async def send_to_tokens(
        self,
        tokens: Sequence[str],
        title: str,
        body: str,
        data: Optional[Dict[str, Any]] = None,
        channel_id: str = "propira_assignments",
    ) -> Dict[str, Any]:
        """Dispatch an FCM HTTP v1 notification to one or more device tokens."""
        clean_tokens = list(
            dict.fromkeys(str(t).strip() for t in (tokens or []) if t and str(t).strip())
        )
        creds, project_id = self._ensure_credentials_loaded()
        if not creds or not project_id or not clean_tokens:
            if not creds or not project_id:
                logger.debug("Skipping FCM dispatch because Firebase credentials are not configured.")
            return {
                "sent": 0,
                "failed": 0,
                "skipped": True,
                "unregistered_tokens": [],
            }

        stringified_data = stringify_fcm_data(data)
        eff_channel_id = str(channel_id or "propira_assignments").strip() or "propira_assignments"
        fcm_url = f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"

        sent = 0
        failed = 0
        unregistered_tokens: List[str] = []

        client = await self._get_http_client()
        try:
            access_token = await self._get_access_token(client, creds)
        except Exception as exc:
            logger.warning("FCM OAuth2 bearer token exchange failed: %s", exc)
            return {
                "sent": 0,
                "failed": len(clean_tokens),
                "skipped": False,
                "unregistered_tokens": [],
            }

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        }
        semaphore = asyncio.Semaphore(8)

        async def _send_single_token(token: str) -> Tuple[bool, bool]:
            message_payload: Dict[str, Any] = {
                "message": {
                    "token": token,
                    "notification": {
                        "title": str(title or ""),
                        "body": str(body or ""),
                    },
                    "data": stringified_data,
                    "android": {
                        "priority": "HIGH",
                        "notification": {
                            "channel_id": eff_channel_id,
                            "sound": "default",
                            "color": PROPIRA_BRAND_COLOR,
                        },
                    },
                }
            }
            async with semaphore:
                try:
                    resp = await client.post(fcm_url, headers=headers, json=message_payload)
                    if 200 <= resp.status_code < 300:
                        return True, False
                    if _is_unregistered_fcm_response(resp):
                        return False, True
                    logger.warning(
                        "FCM send failed with status %s: %s",
                        resp.status_code,
                        (resp.text or "")[:300],
                    )
                    return False, False
                except Exception as exc:
                    logger.warning("FCM HTTP request error for token: %s", exc)
                    return False, False

        outcomes = await asyncio.gather(*(_send_single_token(tok) for tok in clean_tokens))
        for tok, (is_sent, is_unregistered) in zip(clean_tokens, outcomes):
            if is_sent:
                sent += 1
            else:
                failed += 1
                if is_unregistered:
                    unregistered_tokens.append(tok)

        return {
            "sent": sent,
            "failed": failed,
            "skipped": False,
            "unregistered_tokens": unregistered_tokens,
        }


fcm_gateway = FCMGateway()
