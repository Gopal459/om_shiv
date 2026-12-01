"""ORM models for Real Estate Projects Module:
- tbl_projects (project)
- tbl_projectcontactlead (enquiries)
- tbl_leads_project (project leads CRM)
- tbl_lead_activities_project (project lead activity logs)
- tbl_project_wishlist (user project wishlist)
"""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import DateTime, ForeignKey, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class TblProject(Base):
    """Builders' Residential / Commercial Projects & Townships."""

    __tablename__ = "tbl_projects"

    project_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    segment: Mapped[int] = mapped_column(Integer, default=1, nullable=False, index=True)  # 1=Top, 2=Trending
    project_name: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    project_slug: Mapped[str] = mapped_column(String(300), unique=True, nullable=False, index=True)
    rera_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    launching_date: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    possession_date: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    possession_status: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    about_project: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Builder Details
    builder_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    builder_name: Mapped[str] = mapped_column(String(255), nullable=False)
    builder_mobile: Mapped[str] = mapped_column(String(20), nullable=False)
    builder_est_year: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    builder_total_projects: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    about_builder: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    # Category & Location
    city: Mapped[str] = mapped_column(String(120), default="Alwar", nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    sublocality: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    location_lat: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    location_long: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    category: Mapped[str] = mapped_column(String(80), default="Residential", nullable=False)
    property_type: Mapped[str] = mapped_column(String(80), default="Apartment / Flat", nullable=False)
    sub_category: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)

    # Price, Area & Dynamic Floor Plans
    price_from: Mapped[float] = mapped_column(Numeric(18, 2), default=0.0, nullable=False)
    price_to: Mapped[float] = mapped_column(Numeric(18, 2), default=0.0, nullable=False)
    total_area: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    total_units: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    min_size: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    max_size: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    no_of_bhk: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    flors_data: Mapped[Optional[List[Dict[str, Any]]]] = mapped_column(JSON, nullable=True)

    # Specifications, 13 Nearby Facilities & Uploads
    specifications: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    nearby_facilities: Mapped[Optional[List[str]]] = mapped_column(JSON, nullable=True)
    reference_images: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    document_image: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    brochre_image: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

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


class TblProjectContactLead(Base):
    """Project Enquiries submitted by buyers on website/app."""

    __tablename__ = "tbl_projectcontactlead"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("tbl_projects.project_id", ondelete="CASCADE"), nullable=False, index=True
    )
    contact_name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone_code: Mapped[str] = mapped_column(String(10), default="+91", nullable=False)
    contact_mobile: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    contact_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )


class TblLeadProject(Base):
    """Project Leads CRM with PP00{id} code, builder auto-assignment & lifecycle stages."""

    __tablename__ = "tbl_leads_project"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    lead_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    project_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("tbl_projects.project_id", ondelete="CASCADE"), nullable=False, index=True
    )
    assigned_builder_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    assigned_user_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    contact_name: Mapped[str] = mapped_column(String(255), nullable=False)
    phone_code: Mapped[str] = mapped_column(String(10), default="+91", nullable=False)
    contact_mobile: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    contact_email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    source: Mapped[str] = mapped_column(String(64), default="WEBSITE_ENQUIRY", nullable=False)
    # 0=New, 1=In-Progress, 2=Disqualified, 4=Qualified, 5=Opportunity Converted
    lead_status: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    lead_open: Mapped[int] = mapped_column(Integer, default=1, nullable=False, index=True)
    disqualified_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    followup_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    deal_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    registry_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class TblLeadActivityProject(Base):
    """Audit/activity log for Project Leads."""

    __tablename__ = "tbl_lead_activities_project"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_lead_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("tbl_leads_project.id", ondelete="CASCADE"), nullable=False, index=True
    )
    action_type: Mapped[str] = mapped_column(String(64), nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False)
    actor_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )


class TblProjectWishlist(Base):
    """Project wishlist entries by user key."""

    __tablename__ = "tbl_project_wishlist"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("tbl_projects.project_id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_key: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
