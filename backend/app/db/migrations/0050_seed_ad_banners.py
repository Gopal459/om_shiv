"""Migration 0050: Seed 2 default advertising banners in tbl_ad_banners if empty."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.ad_banners import TblAdBanner

requires_session = True

SEED_BANNERS = [
    {
        "title": "UIT Approved Plots & Villas in Prime Alwar Localities",
        "image_url": "/uploads/ad-banners/ad-banner-1.svg",
        "redirect_url": "/buy?city=Alwar",
        "open_in_new_tab": 0,
        "is_active": 1,
        "sort_order": 1,
    },
    {
        "title": "Advertise Your Project on Propira.com",
        "image_url": "/uploads/ad-banners/ad-banner-2.svg",
        "redirect_url": "/contact#contact-form",
        "open_in_new_tab": 0,
        "is_active": 1,
        "sort_order": 2,
    },
]


async def upgrade(session: AsyncSession) -> None:
    """Insert 2 default advertising banners if tbl_ad_banners is currently empty."""
    existing_count = (await session.execute(select(func.count(TblAdBanner.id)))).scalar() or 0
    if existing_count > 0:
        return

    for item in SEED_BANNERS:
        session.add(TblAdBanner(**item))
    await session.commit()
