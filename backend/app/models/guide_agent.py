from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Integer, JSON, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

JSON_TYPE = JSON().with_variant(JSONB, "postgresql")


class GuideSource(Base):
    """Registry of external government & legal data sources for Propira Guide AI Agent."""

    __tablename__ = "guide_sources"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    category_no: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    category_name: Mapped[str] = mapped_column(String(120), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    department: Mapped[str] = mapped_column(String(160), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)

    # MONITOR_A | ONE_TIME_B | LIVE_LINK_C | MANUAL_D
    mode: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    # DAILY | WEEKLY | MONTHLY | ON_DEMAND
    frequency: Mapped[str] = mapped_column(String(32), nullable=False, default="WEEKLY")
    # html_pdf_links | single_pdf | court_keyword_feed | live_link_only | manual_only
    parser_type: Mapped[str] = mapped_column(String(64), nullable=False, default="html_pdf_links")

    keywords_filter: Mapped[list] = mapped_column(JSON_TYPE, default=list, nullable=False)
    description_for_user: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    is_priority_phase1: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    # OK | SSL_ERROR | UNREACHABLE | NEEDS_TEAM_CHECK
    health_status: Mapped[str] = mapped_column(String(32), default="OK", nullable=False)
    last_checked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_success_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class GuideCrawlRun(Base):
    """Audit log of Propira Guide collector runs and daily morning summaries."""

    __tablename__ = "guide_crawl_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_type: Mapped[str] = mapped_column(String(32), default="SCHEDULED", nullable=False)  # SCHEDULED | MANUAL | DIGEST
    mode: Mapped[str] = mapped_column(String(16), default="SHADOW", nullable=False)  # DISABLED | SHADOW | LIVE
    sources_checked: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    new_items_found: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    skipped_duplicates: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    errors_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    details_json: Mapped[dict] = mapped_column(JSON_TYPE, default=dict, nullable=False)
    morning_digest_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    finished_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class GuideUnansweredQuery(Base):
    """Escalation queue for Propira Property Guide queries with no verified ACTIVE rule."""

    __tablename__ = "guide_unanswered_queries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    query_text: Mapped[str] = mapped_column(Text, nullable=False)
    detected_language: Mapped[str] = mapped_column(String(32), default="en", nullable=False)
    reason: Mapped[str] = mapped_column(String(64), default="NO_VERIFIED_MATCH", nullable=False)  # NO_VERIFIED_MATCH | MANUAL_D_REQUIRED
    user_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    user_phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="OPEN", nullable=False, index=True)  # OPEN | ANSWERED | DISMISSED
    team_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    resolved_document_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
