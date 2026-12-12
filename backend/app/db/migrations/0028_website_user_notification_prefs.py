"""Migration 0028: Add notification_prefs_json to website_users."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add notification_prefs_json column to website_users idempotently."""
    async with engine.begin() as conn:
        try:
            await conn.execute(
                text("ALTER TABLE website_users ADD COLUMN notification_prefs_json TEXT")
            )
        except Exception:
            pass
