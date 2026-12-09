"""Migration 0026: Add hide_images to tbl_property."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add hide_images column idempotently."""
    async with engine.begin() as conn:
        try:
            await conn.execute(
                text("ALTER TABLE tbl_property ADD COLUMN hide_images INTEGER NOT NULL DEFAULT 0")
            )
        except Exception:
            # Column already exists
            pass
