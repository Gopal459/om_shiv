"""Migration 0054: Remove 'Legal Notice' badge from Disclaimer page in tbl_website_pages."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.site_pages import TblWebsitePage

requires_session = True


async def upgrade(session: AsyncSession) -> None:
    """Clear the badge field on the 'disclaimer' row."""
    row = (
        await session.execute(select(TblWebsitePage).where(TblWebsitePage.slug == "disclaimer"))
    ).scalar_one_or_none()
    if not row:
        return

    row.badge = ""
    await session.commit()
