"""Migration 0058: Add plot_front, plot_depth, plot_size to tbl_property."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add plot dimension columns idempotently (SQLite & PostgreSQL)."""
    columns = [
        ("plot_front", "VARCHAR(50)"),
        ("plot_depth", "VARCHAR(50)"),
        ("plot_size", "VARCHAR(100)"),
    ]
    for col_name, col_type in columns:
        try:
            async with engine.begin() as conn:
                await conn.execute(
                    text(f"ALTER TABLE tbl_property ADD COLUMN {col_name} {col_type}")
                )
        except Exception:
            # Column already exists
            pass
