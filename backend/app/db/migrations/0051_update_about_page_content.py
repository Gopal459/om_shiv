"""Migration 0051: Sync updated About Us page content in tbl_website_pages."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.site_pages import TblWebsitePage
from app.services.site_pages_seed import DEFAULT_WEBSITE_PAGES

requires_session = True


async def upgrade(session: AsyncSession) -> None:
    """Update the seeded 'about' page row to match the latest About Us content."""
    about_seed = next((p for p in DEFAULT_WEBSITE_PAGES if p["slug"] == "about"), None)
    if not about_seed:
        return

    row = (
        await session.execute(select(TblWebsitePage).where(TblWebsitePage.slug == "about"))
    ).scalar_one_or_none()
    if not row:
        return

    row.meta_line = about_seed["meta_line"]
    row.content_html = about_seed["content_html"]
    await session.commit()
