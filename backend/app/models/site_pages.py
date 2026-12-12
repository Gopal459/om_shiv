"""ORM model for tbl_website_pages (Admin-managed website info & legal pages)."""

from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class TblWebsitePage(Base):
    """CMS-managed public website pages (About Us, Terms, Privacy, Disclaimer, Grievance, Deal Verification)."""

    __tablename__ = "tbl_website_pages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    badge: Mapped[str] = mapped_column(String(120), default="Information", nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    highlight: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    subtitle: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    meta_line: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    content_html: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[int] = mapped_column(Integer, default=1, nullable=False, index=True)
    updated_by: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class TblWebsiteFaq(Base):
    """Admin-managed FAQs displayed on the public /faqs page."""

    __tablename__ = "tbl_website_faqs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    question: Mapped[str] = mapped_column(String(400), nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(80), default="General", nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[int] = mapped_column(Integer, default=1, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
