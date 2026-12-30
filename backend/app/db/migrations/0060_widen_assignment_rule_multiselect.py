"""Migration 0060: Widen assignment_rules.property_category and lead_type for multi-select values."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Widen property_category (120) and lead_type (64) on PostgreSQL; SQLite is dynamically typed."""
    is_sqlite = "sqlite" in str(engine.url)
    if is_sqlite:
        return
    for col, length in [("property_category", 120), ("lead_type", 64)]:
        try:
            async with engine.begin() as conn:
                await conn.execute(
                    text(f"ALTER TABLE assignment_rules ALTER COLUMN {col} TYPE VARCHAR({length})")
                )
        except Exception:
            pass
