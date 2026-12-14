"""Migration 0034: Add token_version column to employees for session revocation / logout-all-devices."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    is_sqlite = "sqlite" in str(engine.url)
    async with engine.begin() as conn:
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(employees)"))
            cols = {row[1] for row in res.fetchall()}
            if "token_version" not in cols:
                await conn.execute(text("ALTER TABLE employees ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1"))
        else:
            await conn.execute(text("ALTER TABLE employees ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1"))
