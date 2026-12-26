"""Transparent Exotel <-> Dograh WebSocket Bridge for Inbound Calls.

When `VOICE_CALL_ENGINE=dograh` is active, Exotel calls that still connect to
`wss://api.propira.com/v1/voice/ws/exotel` are transparently bridged in real time
to Dograh's `wss://api.dograh.com/api/v1/telephony/ws/...` endpoint without
requiring any Exotel App Bazaar flow edits.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from typing import Any, Dict, List, Optional

import httpx
import websockets
from fastapi import WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.services.dograh_voice.config import get_dograh_voice_config

logger = logging.getLogger(__name__)


async def resolve_dograh_inbound_ws_url(
    *,
    params: Optional[Dict[str, Any]] = None,
    timeout: float = 8.0,
) -> Optional[str]:
    """Ask Dograh's `/api/v1/telephony/inbound/run` for the live Exotel WebSocket URL."""
    dograh_cfg = get_dograh_voice_config()
    exotel_key = (
        os.environ.get("EXOTEL_API_KEY") or getattr(settings, "EXOTEL_API_KEY", "") or ""
    ).strip()
    exotel_token = (
        os.environ.get("EXOTEL_API_TOKEN") or getattr(settings, "EXOTEL_API_TOKEN", "") or ""
    ).strip()
    exotel_sid = (
        os.environ.get("EXOTEL_ACCOUNT_SID") or getattr(settings, "EXOTEL_ACCOUNT_SID", "") or ""
    ).strip()
    exotel_caller = (
        os.environ.get("EXOTEL_CALLER_ID") or getattr(settings, "EXOTEL_CALLER_ID", "") or ""
    ).strip()

    req_params: Dict[str, Any] = dict(params or {})
    if exotel_sid and not req_params.get("AccountSid"):
        req_params["AccountSid"] = exotel_sid
    if exotel_caller:
        if not req_params.get("To"):
            req_params["To"] = exotel_caller
        if not req_params.get("CallTo"):
            req_params["CallTo"] = exotel_caller

    target_url = f"{dograh_cfg.api_base_url.rstrip('/')}/api/v1/telephony/inbound/run"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.get(
                target_url,
                auth=(exotel_key, exotel_token) if (exotel_key and exotel_token) else None,
                params=req_params,
            )
            if resp.status_code == 200:
                data = resp.json()
                ws_url = data.get("url") if isinstance(data, dict) else None
                if ws_url:
                    return str(ws_url)
            logger.warning(
                "[dograh_ws_bridge] Dograh inbound/run returned HTTP %s: %s",
                resp.status_code,
                resp.text[:250],
            )
    except Exception as exc:
        logger.warning("[dograh_ws_bridge] Dograh inbound/run lookup failed: %s", exc)
    return None


async def bridge_exotel_websocket_to_dograh(
    websocket: WebSocket,
    *,
    db: Optional[AsyncSession] = None,
    initial_call_sid: Optional[str] = None,
) -> bool:
    """Bridge an already-accepted Exotel AgentStream WebSocket directly to Dograh.

    Returns True if the call was bridged to Dograh (whether completed normally or disconnected).
    Returns False only if Dograh WS URL could not be resolved before forwarding media.
    """
    buffered_frames: List[str] = []
    call_sid = (initial_call_sid or "").strip()
    from_num = ""
    to_num = ""

    # 1. Read Exotel handshake frames until 'start' so we have CallSid / From / To
    try:
        for _ in range(10):
            raw_text = await asyncio.wait_for(websocket.receive_text(), timeout=8.0)
            buffered_frames.append(raw_text)
            try:
                msg = json.loads(raw_text)
            except Exception:
                continue
            evt = str(msg.get("event") or "").lower()
            if evt == "start":
                start_obj = msg.get("start") or {}
                call_sid = str(
                    start_obj.get("call_sid")
                    or start_obj.get("callSid")
                    or msg.get("call_sid")
                    or call_sid
                ).strip()
                from_num = str(
                    start_obj.get("from")
                    or start_obj.get("From")
                    or start_obj.get("caller")
                    or msg.get("from")
                    or ""
                ).strip()
                to_num = str(
                    start_obj.get("to")
                    or start_obj.get("To")
                    or msg.get("to")
                    or ""
                ).strip()
                break
            if evt == "stop":
                return True
    except (WebSocketDisconnect, asyncio.TimeoutError):
        logger.info("[dograh_ws_bridge] Exotel disconnected before start event.")
        return True

    # 2. Resolve Dograh live WebSocket URL for this inbound call
    params: Dict[str, Any] = {}
    if call_sid:
        params["CallSid"] = call_sid
    if from_num:
        params["From"] = from_num
    if to_num:
        params["To"] = to_num
        params["CallTo"] = to_num

    dograh_ws_url = await resolve_dograh_inbound_ws_url(params=params)
    if not dograh_ws_url:
        logger.error(
            "[dograh_ws_bridge] Could not resolve Dograh WS URL for call_sid=%s from=%s",
            call_sid,
            from_num,
        )
        return False

    started_at = time.monotonic()
    logger.info(
        "[dograh_ws_bridge] Bridging Exotel call=%s from=%s -> Dograh WS (%s)",
        call_sid,
        from_num,
        dograh_ws_url[:75],
    )

    if db is not None and call_sid:
        try:
            from app.services.sarvam_voice.call_tracker import upsert_voice_call_progress

            await upsert_voice_call_progress(
                db,
                call_sid=call_sid,
                mobile=from_num or "unknown",
                status="IN_PROGRESS",
                direction="INBOUND",
                caller_reason="INBOUND_CALL",
                provider="dograh",
            )
        except Exception as exc:
            logger.debug("[dograh_ws_bridge] Could not log IN_PROGRESS: %s", exc)

    # 3. Connect upstream to Dograh and relay bidirectional Exotel AgentStream frames
    final_status = "COMPLETED"
    try:
        async with websockets.connect(
            dograh_ws_url,
            max_size=None,
            ping_interval=20,
            ping_timeout=20,
        ) as dograh_ws:
            for frame in buffered_frames:
                await dograh_ws.send(frame)

            async def _exotel_to_dograh() -> None:
                try:
                    while True:
                        msg_text = await websocket.receive_text()
                        await dograh_ws.send(msg_text)
                except WebSocketDisconnect:
                    pass
                except Exception as exc:
                    logger.debug("[dograh_ws_bridge] Exotel->Dograh ended: %s", exc)

            async def _dograh_to_exotel() -> None:
                try:
                    async for msg in dograh_ws:
                        if isinstance(msg, bytes):
                            await websocket.send_bytes(msg)
                        else:
                            await websocket.send_text(msg)
                except Exception as exc:
                    logger.debug("[dograh_ws_bridge] Dograh->Exotel ended: %s", exc)

            t1 = asyncio.create_task(_exotel_to_dograh())
            t2 = asyncio.create_task(_dograh_to_exotel())
            done, pending = await asyncio.wait({t1, t2}, return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            for task in done:
                task.exception() if not task.cancelled() else None
    except Exception as exc:
        final_status = "FAILED"
        logger.exception("[dograh_ws_bridge] Bridge error for call=%s: %s", call_sid, exc)
    finally:
        duration = max(0, int(round(time.monotonic() - started_at)))
        if db is not None and call_sid:
            try:
                from app.services.sarvam_voice.call_tracker import upsert_voice_call_progress

                await upsert_voice_call_progress(
                    db,
                    call_sid=call_sid,
                    mobile=from_num or "unknown",
                    status=final_status,
                    direction="INBOUND",
                    caller_reason="INBOUND_CALL",
                    provider="dograh",
                    duration_seconds=duration,
                    ended=True,
                )
            except Exception as exc:
                logger.debug("[dograh_ws_bridge] Could not log final status: %s", exc)
        try:
            await websocket.close(code=1000)
        except Exception:
            pass

    return True
