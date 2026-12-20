"""Migration 0047: Add avatar_url column to website_users."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    is_sqlite = "sqlite" in str(engine.url)
    async with engine.begin() as conn:
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(website_users)"))
            existing_cols = {row[1] for row in res.fetchall()}
            if "avatar_url" not in existing_cols:
                await conn.execute(
                    text("ALTER TABLE website_users ADD COLUMN avatar_url VARCHAR(500) NULL")
                )
        else:
            await conn.execute(
                text(
                    "ALTER TABLE website_users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500) NULL"
                )
            )
