"""Migration 0049: Create tbl_ad_banners table for homepage advertising banners."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.ad_banners import TblAdBanner

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_ad_banners idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: TblAdBanner.metadata.create_all(
                sync_conn,
                tables=[TblAdBanner.__table__],
                checkfirst=True,
            )
        )
