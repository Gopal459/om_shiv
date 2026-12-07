"""ORM model for tbl_property_facilities (Admin-managed 'Facilities for Property')."""

from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class TblPropertyFacility(Base):
    """Property services/facilities displayed in the 'Facilities for Property' carousel."""

    __tablename__ = "tbl_property_facilities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    icon_key: Mapped[str] = mapped_column(String(64), default="sparkles", nullable=False)
    is_active: Mapped[int] = mapped_column(Integer, default=1, nullable=False, index=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
