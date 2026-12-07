"""Migration 0020: Add hide_owner_phone and is_associate_listing to tbl_property."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add hide_owner_phone and is_associate_listing columns idempotently."""
    async with engine.begin() as conn:
        for col in ("hide_owner_phone", "is_associate_listing"):
            try:
                await conn.execute(
                    text(f"ALTER TABLE tbl_property ADD COLUMN {col} INTEGER NOT NULL DEFAULT 0")
                )
            except Exception:
                # Column already exists
                pass
