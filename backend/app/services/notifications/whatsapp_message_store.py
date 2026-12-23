"""Persistence helpers for tbl_whatsapp_messages (dedup, status receipts, 24h window)."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.whatsapp import WhatsAppMessage
from app.services.notifications.whatsapp_gateway import normalize_whatsapp_phone

logger = logging.getLogger(__name__)

STATUS_ORDER = {
    "queued": 0,
    "sent": 1,
    "delivered": 2,
    "read": 3,
    "failed": 4,
}


async def has_processed_wamid(db: AsyncSession, wamid: Optional[str]) -> bool:
    """Return True if an inbound/outbound message with this Meta wamid already exists."""
    if not wamid:
        return False
    try:
        res = await db.execute(
            select(WhatsAppMessage.id).where(WhatsAppMessage.wamid == str(wamid))
        )
        return res.scalar_one_or_none() is not None
    except Exception as exc:
        logger.debug("WhatsApp wamid lookup skipped: %s", exc)
        return False


async def record_whatsapp_message(
    db: AsyncSession,
    *,
    direction: str,
    mobile: str,
    message_type: str = "text",
    body_preview: Optional[str] = None,
    wamid: Optional[str] = None,
    status: str = "sent",
    lead_id: Optional[str] = None,
    template_name: Optional[str] = None,
    error_code: Optional[str] = None,
    error_message: Optional[str] = None,
    raw_metadata: Optional[Dict[str, Any]] = None,
) -> Optional[WhatsAppMessage]:
    """Insert a WhatsApp message audit record safely without breaking the caller."""
    try:
        norm_mobile = normalize_whatsapp_phone(mobile)
        if wamid:
            existing = (
                await db.execute(
                    select(WhatsAppMessage).where(WhatsAppMessage.wamid == str(wamid))
                )
            ).scalar_one_or_none()
            if existing:
                return existing

        msg = WhatsAppMessage(
            wamid=str(wamid) if wamid else None,
            direction=direction.upper(),
            mobile=norm_mobile,
            lead_id=str(lead_id) if lead_id else None,
            message_type=message_type,
            template_name=template_name,
            body_preview=(body_preview or "")[:1000] if body_preview is not None else None,
            status=status.lower(),
            error_code=str(error_code) if error_code is not None else None,
            error_message=str(error_message)[:500] if error_message else None,
            raw_metadata=raw_metadata or {},
        )
        db.add(msg)
        await db.commit()
        await db.refresh(msg)
        return msg
    except Exception as exc:
        logger.warning("Failed to persist WhatsAppMessage: %s", exc)
        try:
            await db.rollback()
        except Exception:
            pass
        return None


async def update_delivery_status(
    db: AsyncSession,
    *,
    wamid: str,
    new_status: str,
    error_code: Optional[str] = None,
    error_message: Optional[str] = None,
) -> Optional[WhatsAppMessage]:
    """Update delivery status (sent -> delivered -> read / failed) from Meta webhook receipts."""
    if not wamid or not new_status:
        return None
    try:
        msg = (
            await db.execute(
                select(WhatsAppMessage).where(WhatsAppMessage.wamid == str(wamid))
            )
        ).scalar_one_or_none()
        if not msg:
            return None

        target = new_status.lower()
        cur_rank = STATUS_ORDER.get(msg.status, -1)
        new_rank = STATUS_ORDER.get(target, -1)
        # Never regress read -> delivered -> sent unless transitioning to failed
        if target == "failed" or new_rank >= cur_rank:
            msg.status = target
        if error_code is not None:
            msg.error_code = str(error_code)
        if error_message:
            msg.error_message = str(error_message)[:500]
        msg.updated_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(msg)
        return msg
    except Exception as exc:
        logger.warning("Failed to update WhatsAppMessage status for %s: %s", wamid, exc)
        try:
            await db.rollback()
        except Exception:
            pass
        return None


async def is_within_24h_window(db: AsyncSession, mobile: str) -> bool:
    """Return True if the customer sent an inbound WhatsApp message within the last 24 hours."""
    norm_mobile = normalize_whatsapp_phone(mobile)
    if not norm_mobile:
        return False
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    try:
        res = await db.execute(
            select(WhatsAppMessage.created_at)
            .where(
                WhatsAppMessage.mobile == norm_mobile,
                WhatsAppMessage.direction == "INBOUND",
            )
            .order_by(WhatsAppMessage.created_at.desc())
            .limit(1)
        )
        last_ts = res.scalar_one_or_none()
        if not last_ts:
            return False
        if last_ts.tzinfo is None:
            last_ts = last_ts.replace(tzinfo=timezone.utc)
        return last_ts >= cutoff
    except Exception:
        return False
