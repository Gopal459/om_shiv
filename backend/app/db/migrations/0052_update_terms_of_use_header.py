"""Migration 0052: Update Terms of Use hero header fields in tbl_website_pages."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.site_pages import TblWebsitePage

requires_session = True


async def upgrade(session: AsyncSession) -> None:
    """Remove badge, subtitle, CIN, and Effective year from the Terms of Use header."""
    row = (
        await session.execute(select(TblWebsitePage).where(TblWebsitePage.slug == "terms-of-use"))
    ).scalar_one_or_none()
    if not row:
        return

    row.badge = ""
    row.subtitle = ""
    row.meta_line = "Propira Global Private Limited | www.propira.com"
    await session.commit()
