"""Persistent Call Tracking Log for AI Voice Calling (Inbound & Outbound)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class VoiceCallLog(Base):
    """Tracks every AI voice call attempt, block/skip reason, live progress, transcript & conversion."""

    __tablename__ = "voice_call_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    call_sid: Mapped[Optional[str]] = mapped_column(String(128), index=True, nullable=True)
    direction: Mapped[str] = mapped_column(String(16), default="OUTBOUND", index=True)  # OUTBOUND | INBOUND
    source_type: Mapped[str] = mapped_column(String(32), default="MANUAL", index=True)
    # Linked CRM entities
    lead_id: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    callback_id: Mapped[Optional[int]] = mapped_column(Integer, index=True, nullable=True)
    inquiry_id: Mapped[Optional[int]] = mapped_column(Integer, index=True, nullable=True)
    opportunity_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    opportunity_code: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    # Contact info
    customer_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    mobile: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    # Execution status: QUEUED | IN_PROGRESS | COMPLETED | FAILED | BLOCKED_QUIET_HOURS | BLOCKED_NO_CONSENT | BLOCKED_FLAG | SHADOW_LOGGED | RATE_LIMITED
    status: Mapped[str] = mapped_column(String(40), default="QUEUED", index=True)
    caller_reason: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    block_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Provider & AI profile
    provider: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    ai_profile: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    llm_provider: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    # Post-call outcome
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    recording_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    lead_tier: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)  # HOT | WARM | COLD
    conversion_action: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    # Timestamps
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
