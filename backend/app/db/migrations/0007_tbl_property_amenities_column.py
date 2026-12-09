import logging
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

logger = logging.getLogger(__name__)


async def upgrade(engine: AsyncEngine) -> None:
    """Adds missing 'amenities' column to tbl_property table if not already present."""
    is_sqlite = "sqlite" in str(engine.url)
    async with engine.begin() as conn:
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(tbl_property)"))
            cols = [row[1] for row in res.fetchall()]
            if cols and "amenities" not in cols:
                await conn.execute(text("ALTER TABLE tbl_property ADD COLUMN amenities TEXT NULL"))
                logger.info("Added 'amenities' column to tbl_property in SQLite successfully.")
        else:
            await conn.execute(text("ALTER TABLE tbl_property ADD COLUMN IF NOT EXISTS amenities TEXT NULL"))
            logger.info("Ensured 'amenities' column on tbl_property in PostgreSQL successfully.")
