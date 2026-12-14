"""Migration 0036: Ensure site_visits table exists for scheduled property site visits."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.leads import SiteVisit

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.run_sync(lambda sync_conn: SiteVisit.__table__.create(sync_conn, checkfirst=True))
