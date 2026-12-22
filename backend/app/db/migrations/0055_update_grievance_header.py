"""Migration 0055: Remove 'Statutory Redressal' badge and intro subtitle from Grievance page in tbl_website_pages."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.site_pages import TblWebsitePage

requires_session = True


async def upgrade(session: AsyncSession) -> None:
    """Clear badge and subtitle on the 'grievance' row."""
    row = (
        await session.execute(select(TblWebsitePage).where(TblWebsitePage.slug == "grievance"))
    ).scalar_one_or_none()
    if not row:
        return

    row.badge = ""
    row.subtitle = ""
    await session.commit()
