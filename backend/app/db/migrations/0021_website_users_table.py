"""Migration 0021: Create website_users table."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.identity import WebsiteUser

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create website_users table idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: WebsiteUser.metadata.create_all(
                sync_conn,
                tables=[WebsiteUser.__table__],
                checkfirst=True,
            )
        )
