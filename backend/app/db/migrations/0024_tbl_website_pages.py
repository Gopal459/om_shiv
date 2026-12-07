"""Migration 0024: Create tbl_website_pages and seed default Propira info/legal pages."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine
from app.db.session import AsyncSessionLocal
from app.models.site_pages import TblWebsitePage
from app.services.site_pages_seed import DEFAULT_WEBSITE_PAGES

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_website_pages idempotently and seed default pages if missing."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: TblWebsitePage.metadata.create_all(
                sync_conn,
                tables=[TblWebsitePage.__table__],
                checkfirst=True,
            )
        )

    async with AsyncSessionLocal() as session:
        existing_slugs = set(
            (await session.execute(select(TblWebsitePage.slug))).scalars().all()
        )
        added = 0
        for item in DEFAULT_WEBSITE_PAGES:
            if item["slug"] not in existing_slugs:
                session.add(
                    TblWebsitePage(
                        slug=item["slug"],
                        badge=item["badge"],
                        title=item["title"],
                        highlight=item.get("highlight"),
                        subtitle=item.get("subtitle"),
                        meta_line=item.get("meta_line"),
                        content_html=item["content_html"],
                        is_active=1,
                        updated_by="SYSTEM_SEED",
                    )
                )
                added += 1
        if added > 0:
            await session.commit()
