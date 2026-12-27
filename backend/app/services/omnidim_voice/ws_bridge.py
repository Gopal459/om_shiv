"""Transparent Exotel <-> OmniDimension WebSocket Bridge for Inbound Calls.

When `VOICE_CALL_ENGINE=omnidim` is active, Exotel calls that connect to
`wss://api.propira.com/v1/voice/ws/exotel` are transparently bridged in real time
to OmniDimension's Exotel media WebSocket (`OMNIDIM_EXOTEL_WS_URL`, default
`wss://live.omnidim.io/media_exotel_community`) without touching Exotel App Bazaar.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import List, Optional

import websockets
from fastapi import WebSocket, WebSocketDisconnect
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.omnidim_voice.config import get_omnidim_voice_config

logger = logging.getLogger(__name__)


async def bridge_exotel_websocket_to_omnidim(
    websocket: WebSocket,
    *,
    db: Optional[AsyncSession] = None,
    initial_call_sid: Optional[str] = None,
) -> bool:
    """Bridge an already-accepted Exotel AgentStream WebSocket directly to OmniDimension."""
    cfg = get_omnidim_voice_config()
    omnidim_ws_url = cfg.exotel_ws_url
    if not omnidim_ws_url:
        return False

    buffered_frames: List[str] = []
    call_sid = (initial_call_sid or "").strip()
    from_num = ""

    # 1. Read Exotel handshake frames until 'start' so we capture CallSid / From for VoiceCallLog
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
                break
            if evt == "stop":
                return True
    except (WebSocketDisconnect, asyncio.TimeoutError):
        logger.info("[omnidim_ws_bridge] Exotel disconnected before start event.")
        return True

    started_at = time.monotonic()
    logger.info(
        "[omnidim_ws_bridge] Bridging Exotel call=%s from=%s -> OmniDim WS (%s)",
        call_sid,
        from_num,
        omnidim_ws_url,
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
                provider="omnidim",
            )
        except Exception as exc:
            logger.debug("[omnidim_ws_bridge] Could not log IN_PROGRESS: %s", exc)

    final_status = "COMPLETED"
    try:
        async with websockets.connect(
            omnidim_ws_url,
            max_size=None,
            ping_interval=20,
            ping_timeout=20,
        ) as omnidim_ws:
            for frame in buffered_frames:
                await omnidim_ws.send(frame)

            async def _exotel_to_omnidim() -> None:
                try:
                    while True:
                        msg_text = await websocket.receive_text()
                        await omnidim_ws.send(msg_text)
                except WebSocketDisconnect:
                    pass
                except Exception as exc:
                    logger.debug("[omnidim_ws_bridge] Exotel->OmniDim ended: %s", exc)

            async def _omnidim_to_exotel() -> None:
                try:
                    async for msg in omnidim_ws:
                        if isinstance(msg, bytes):
                            await websocket.send_bytes(msg)
                        else:
                            await websocket.send_text(msg)
                except Exception as exc:
                    logger.debug("[omnidim_ws_bridge] OmniDim->Exotel ended: %s", exc)

            t1 = asyncio.create_task(_exotel_to_omnidim())
            t2 = asyncio.create_task(_omnidim_to_exotel())
            done, pending = await asyncio.wait({t1, t2}, return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            for task in done:
                task.exception() if not task.cancelled() else None
    except Exception as exc:
        final_status = "FAILED"
        logger.exception("[omnidim_ws_bridge] Bridge error for call=%s: %s", call_sid, exc)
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
                    provider="omnidim",
                    duration_seconds=duration,
                    ended=True,
                )
            except Exception as exc:
                logger.debug("[omnidim_ws_bridge] Could not log final status: %s", exc)
        try:
            await websocket.close(code=1000)
        except Exception:
            pass

    return True
