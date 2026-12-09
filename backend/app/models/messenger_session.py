"""ORM model for tbl_messenger_sessions (Multi-turn Facebook Messenger AI state)."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy import DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class TblMessengerSession(Base):
    """Stores per-PSID Facebook Messenger conversation history, intent, and collected Buyer/Seller fields."""

    __tablename__ = "tbl_messenger_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    psid: Mapped[str] = mapped_column(String(120), unique=True, nullable=False, index=True)
    page_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    lead_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    draft_property_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    intent: Mapped[str] = mapped_column(String(32), default="UNKNOWN", nullable=False)  # BUY, RENT, SELL, SUPPORT, UNKNOWN
    collected_data: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    messages: Mapped[List[Dict[str, str]]] = mapped_column(JSON, default=list, nullable=False)
    sales_notified: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_customer_msg_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
