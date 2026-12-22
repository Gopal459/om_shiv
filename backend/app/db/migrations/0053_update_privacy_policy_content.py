"""Migration 0053: Sync updated Privacy Policy header and Security section in tbl_website_pages."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.site_pages import TblWebsitePage
from app.services.site_pages_seed import DEFAULT_WEBSITE_PAGES

requires_session = True


async def upgrade(session: AsyncSession) -> None:
    """Update the seeded 'privacy-policy' page row in tbl_website_pages."""
    seed = next((p for p in DEFAULT_WEBSITE_PAGES if p["slug"] == "privacy-policy"), None)
    if not seed:
        return

    row = (
        await session.execute(select(TblWebsitePage).where(TblWebsitePage.slug == "privacy-policy"))
    ).scalar_one_or_none()
    if not row:
        return

    row.badge = seed["badge"]
    row.subtitle = seed["subtitle"]
    row.meta_line = seed["meta_line"]
    row.content_html = seed["content_html"]
    await session.commit()
