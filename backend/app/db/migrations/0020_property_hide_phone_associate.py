"""Migration 0020: Add hide_owner_phone and is_associate_listing to tbl_property."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add hide_owner_phone and is_associate_listing columns idempotently."""
    is_sqlite = "sqlite" in str(engine.url)
    async with engine.begin() as conn:
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(tbl_property)"))
            existing_cols = {row[1] for row in res.fetchall()}
            for col in ("hide_owner_phone", "is_associate_listing"):
                if col not in existing_cols:
                    await conn.execute(
                        text(f"ALTER TABLE tbl_property ADD COLUMN {col} INTEGER NOT NULL DEFAULT 0")
                    )
        else:
            for col in ("hide_owner_phone", "is_associate_listing"):
                await conn.execute(
                    text(f"ALTER TABLE tbl_property ADD COLUMN IF NOT EXISTS {col} INTEGER NOT NULL DEFAULT 0")
                )
