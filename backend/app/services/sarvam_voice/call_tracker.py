"""Helper service for persisting and updating VoiceCallLog records cleanly."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.voice_calls import VoiceCallLog
from app.services.sarvam_voice.config import get_sarvam_voice_config

logger = logging.getLogger(__name__)


def infer_source_type(
    *,
    direction: str = "OUTBOUND",
    callback_id: Optional[int] = None,
    inquiry_id: Optional[int] = None,
    caller_reason: Optional[str] = None,
) -> str:
    if direction.upper() == "INBOUND":
        return "INBOUND_CALL"
    if callback_id:
        return "CALLBACK"
    if inquiry_id:
        return "INQUIRY"
    reason = (caller_reason or "").upper()
    if "META" in reason or "INSTAGRAM" in reason or "FACEBOOK" in reason:
        return "META_LEAD"
    if "WEBSITE" in reason:
        return "WEBSITE_LEAD"
    if "RETRY" in reason:
        return "RETRY"
    return "MANUAL"


async def record_voice_call_attempt(
    db: Optional[AsyncSession],
    *,
    mobile: str,
    status: str,
    direction: str = "OUTBOUND",
    call_sid: Optional[str] = None,
    lead_id: Optional[str] = None,
    callback_id: Optional[int] = None,
    inquiry_id: Optional[int] = None,
    customer_name: Optional[str] = None,
    caller_reason: Optional[str] = None,
    block_reason: Optional[str] = None,
    provider: Optional[str] = None,
) -> Optional[VoiceCallLog]:
    """Insert a VoiceCallLog row for any outbound/inbound attempt (dialed, blocked, shadow, failed)."""
    if db is None or not mobile:
        return None
    try:
        cfg = get_sarvam_voice_config()
        resolved_provider = (provider or cfg.telephony_provider or "exotel").lower()
        is_external_engine = resolved_provider in ("dograh", "omnidim")
        row = VoiceCallLog(
            call_sid=call_sid,
            direction=direction.upper(),
            source_type=infer_source_type(
                direction=direction,
                callback_id=callback_id,
                inquiry_id=inquiry_id,
                caller_reason=caller_reason,
            ),
            lead_id=lead_id,
            callback_id=callback_id,
            inquiry_id=inquiry_id,
            customer_name=customer_name,
            mobile=str(mobile)[:32],
            status=status.upper(),
            caller_reason=caller_reason,
            block_reason=block_reason,
            provider=resolved_provider,
            ai_profile=resolved_provider if is_external_engine else cfg.profile,
            llm_provider=resolved_provider if is_external_engine else cfg.llm_provider,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return row
    except Exception as exc:
        logger.warning("[voice_tracker] Failed to record voice call attempt: %s", exc)
        try:
            await db.rollback()
        except Exception:
            pass
        return None


async def upsert_voice_call_progress(
    db: Optional[AsyncSession],
    *,
    call_sid: str,
    mobile: str = "",
    status: str = "IN_PROGRESS",
    direction: str = "INBOUND",
    lead_id: Optional[str] = None,
    callback_id: Optional[int] = None,
    inquiry_id: Optional[int] = None,
    customer_name: Optional[str] = None,
    caller_reason: Optional[str] = None,
    provider: Optional[str] = None,
    duration_seconds: Optional[int] = None,
    recording_url: Optional[str] = None,
    transcript: Optional[str] = None,
    lead_tier: Optional[str] = None,
    conversion_action: Optional[str] = None,
    opportunity_id: Optional[int] = None,
    opportunity_code: Optional[str] = None,
    ended: bool = False,
) -> Optional[VoiceCallLog]:
    """Create or update the VoiceCallLog row for a live/completed call_sid."""
    if db is None or not call_sid:
        return None
    try:
        cfg = get_sarvam_voice_config()
        row = (
            await db.execute(
                select(VoiceCallLog)
                .where(VoiceCallLog.call_sid == call_sid)
                .order_by(desc(VoiceCallLog.id))
                .limit(1)
            )
        ).scalar_one_or_none()

        now = datetime.now(timezone.utc)
        if not row:
            resolved_provider = (provider or cfg.telephony_provider or "exotel").lower()
            is_external_engine = resolved_provider in ("dograh", "omnidim")
            row = VoiceCallLog(
                call_sid=call_sid,
                direction=direction.upper(),
                source_type=infer_source_type(
                    direction=direction,
                    callback_id=callback_id,
                    inquiry_id=inquiry_id,
                    caller_reason=caller_reason,
                ),
                mobile=str(mobile or "unknown")[:32],
                provider=resolved_provider,
                ai_profile=resolved_provider if is_external_engine else cfg.profile,
                llm_provider=resolved_provider if is_external_engine else cfg.llm_provider,
                created_at=now,
            )
            db.add(row)

        row.status = status.upper()
        if mobile:
            row.mobile = str(mobile)[:32]
        if lead_id:
            row.lead_id = lead_id
        if callback_id:
            row.callback_id = callback_id
        if inquiry_id:
            row.inquiry_id = inquiry_id
        if customer_name:
            row.customer_name = customer_name
        if caller_reason and not row.caller_reason:
            row.caller_reason = caller_reason
        if duration_seconds is not None:
            row.duration_seconds = int(duration_seconds)
        if recording_url:
            row.recording_url = recording_url
        if transcript:
            row.transcript = transcript
        if lead_tier:
            row.lead_tier = lead_tier
        if conversion_action:
            row.conversion_action = conversion_action
        if opportunity_id is not None:
            row.opportunity_id = opportunity_id
        if opportunity_code:
            row.opportunity_code = opportunity_code
        row.updated_at = now
        if ended:
            row.ended_at = now

        await db.commit()
        await db.refresh(row)
        return row
    except Exception as exc:
        logger.warning("[voice_tracker] Failed to upsert voice call %s: %s", call_sid, exc)
        try:
            await db.rollback()
        except Exception:
            pass
        return None
