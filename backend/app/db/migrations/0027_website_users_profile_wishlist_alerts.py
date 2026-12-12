"""Migration 0027: Add city, gender, wishlist_json, alerts_json to website_users."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add profile, wishlist, and alerts columns to website_users idempotently."""
    ddl_statements = [
        "ALTER TABLE website_users ADD COLUMN city VARCHAR(120)",
        "ALTER TABLE website_users ADD COLUMN gender VARCHAR(40)",
        "ALTER TABLE website_users ADD COLUMN wishlist_json TEXT",
        "ALTER TABLE website_users ADD COLUMN alerts_json TEXT",
        "ALTER TABLE website_users ADD COLUMN user_role VARCHAR(32) NOT NULL DEFAULT 'BUYER'",
    ]
    for sql in ddl_statements:
        async with engine.begin() as conn:
            try:
                await conn.execute(text(sql))
            except Exception:
                pass
