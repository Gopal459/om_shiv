"""SQLAlchemy model for WhatsApp Cloud API message persistence and delivery tracking."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from sqlalchemy import DateTime, JSON, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

JSON_TYPE = JSON().with_variant(JSONB, "postgresql")


class WhatsAppMessage(Base):
    """Persistent log of inbound and outbound Meta WhatsApp Cloud API messages."""

    __tablename__ = "tbl_whatsapp_messages"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    wamid: Mapped[Optional[str]] = mapped_column(
        String(128),
        unique=True,
        index=True,
        nullable=True,
    )
    direction: Mapped[str] = mapped_column(
        String(16),
        index=True,
        nullable=False,
    )  # INBOUND | OUTBOUND
    mobile: Mapped[str] = mapped_column(
        String(20),
        index=True,
        nullable=False,
    )  # Normalized 91XXXXXXXXXX
    lead_id: Mapped[Optional[str]] = mapped_column(
        String(32),
        index=True,
        nullable=True,
    )
    message_type: Mapped[str] = mapped_column(
        String(32),
        default="text",
        nullable=False,
    )  # text | template | image | document | video | audio | interactive | location
    template_name: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    body_preview: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(24),
        default="sent",
        index=True,
        nullable=False,
    )  # queued | sent | delivered | read | failed | received | shadow
    error_code: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    raw_metadata: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSON_TYPE,
        default=dict,
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        index=True,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
