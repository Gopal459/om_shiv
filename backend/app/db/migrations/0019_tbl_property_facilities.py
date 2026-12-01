"""Migration 0019: Create tbl_property_facilities table."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.facilities import TblPropertyFacility

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_property_facilities idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: TblPropertyFacility.metadata.create_all(
                sync_conn,
                tables=[TblPropertyFacility.__table__],
                checkfirst=True,
            )
        )
