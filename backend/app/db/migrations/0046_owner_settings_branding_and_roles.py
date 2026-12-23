"""Migration 0046: Rebrand legacy AlwarMap testimonials/blog authors to Propira and seed Owner Policy settings."""

import re
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.blogs import TblBlogAuthor
from app.models.settings import SystemSetting
from app.models.testimonials import TblTestimonial

requires_session = True

OWNER_POLICY_DEFAULTS = [
    (
        "number_policy",
        {
            "mask_owner_phone_for_unassigned_sales": True,
            "mask_buyer_phone_for_cp": True,
            "allow_owner_phone_hide_toggle": True,
            "rent_pg_phone_visibility": "FREE",
            "sale_phone_visibility": "HIDDEN",
            "facilities_phone_visibility": "FREE",
            "whatsapp_live_test_numbers": "",
        },
        "Phone visibility, masking, and WhatsApp test allowlist policy",
    ),
    (
        "listing_limits",
        {
            "free_owner_listings": 3,
            "agent_max_listings": 25,
            "builder_max_listings": 50,
            "max_photos_per_listing": 12,
        },
        "Maximum active listings and photo caps per seller role",
    ),
    (
        "service_area",
        {
            "primary_city": "Alwar",
            "radius_km": 50,
            "covered_corridors": [
                "Alwar",
                "Tijara",
                "Bhiwadi",
                "Neemrana",
                "Tapukara",
                "Behror",
                "RIICO",
            ],
        },
        "Serviceable region and 50 km corridor coverage",
    ),
    (
        "renewal_days",
        {
            "validity_days": 30,
            "reminder_days_before_expiry": 3,
            "allow_whatsapp_renew": True,
        },
        "Property listing validity window and 30-day renewal reminders",
    ),
]


def _rebrand(val: str | None) -> str | None:
    if not val:
        return val
    out = re.sub(r"alwarmap\.com", "Propira.com", val, flags=re.IGNORECASE)
    out = re.sub(r"alwarmap", "Propira", out, flags=re.IGNORECASE)
    out = re.sub(r"Omshiv Editorial Desk", "Propira Editorial Desk", out, flags=re.IGNORECASE)
    return out


async def upgrade(db: AsyncSession) -> None:
    # 1. Rebrand testimonials
    testimonials = (await db.execute(select(TblTestimonial))).scalars().all()
    for t in testimonials:
        t.quote = _rebrand(t.quote) or t.quote
        t.role = _rebrand(t.role) or t.role

    # 2. Rebrand blog authors
    authors = (await db.execute(select(TblBlogAuthor))).scalars().all()
    for a in authors:
        a.author_name = _rebrand(a.author_name) or a.author_name
        a.description = _rebrand(a.description)

    # 3. Seed Owner Policy settings idempotently
    for key, default_val, desc in OWNER_POLICY_DEFAULTS:
        existing = (
            await db.execute(select(SystemSetting).where(SystemSetting.key == key))
        ).scalar_one_or_none()
        if not existing:
            db.add(
                SystemSetting(
                    key=key,
                    value=default_val,
                    category="OWNER_POLICY",
                    description=desc,
                )
            )

    await db.commit()
