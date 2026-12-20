"""Migration 0048: Propira Guide AI Agent schema + 58 source seeds."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.session import AsyncSessionLocal
from app.models.documents import AIDocument, AIDocumentChunk
from app.models.guide_agent import GuideCrawlRun, GuideSource, GuideUnansweredQuery
from app.services.ai.guide_source_seed import seed_guide_sources

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    is_sqlite = "sqlite" in str(engine.url)

    # 1. Ensure tables exist
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: AIDocument.__table__.create(sync_conn, checkfirst=True)
        )
        await conn.run_sync(
            lambda sync_conn: AIDocumentChunk.__table__.create(sync_conn, checkfirst=True)
        )
        await conn.run_sync(
            lambda sync_conn: GuideSource.__table__.create(sync_conn, checkfirst=True)
        )
        await conn.run_sync(
            lambda sync_conn: GuideCrawlRun.__table__.create(sync_conn, checkfirst=True)
        )
        await conn.run_sync(
            lambda sync_conn: GuideUnansweredQuery.__table__.create(sync_conn, checkfirst=True)
        )

        # 2. Add new governance columns to ai_documents if upgrading an existing DB
        new_cols = [
            ("department", "VARCHAR(128) NULL"),
            ("subject", "VARCHAR(500) NULL"),
            ("issue_date", "DATE NULL"),
            ("effective_date", "DATE NULL"),
            ("source_url", "TEXT NULL"),
            ("source_id", "INTEGER NULL"),
            ("content_hash", "VARCHAR(64) NULL"),
            ("rule_status", "VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'"),
            ("superseded_by_id", "INTEGER NULL"),
            ("ocr_used", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("language", "VARCHAR(16) NOT NULL DEFAULT 'hi-en'"),
            ("raw_file_path", "VARCHAR(500) NULL"),
            ("raw_extracted_text", "TEXT NULL"),
            ("approved_by", "INTEGER NULL"),
            ("approved_at", "TIMESTAMP NULL"),
        ]
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(ai_documents)"))
            existing_cols = {row[1] for row in res.fetchall()}
            for col_name, col_def in new_cols:
                if col_name not in existing_cols:
                    sqlite_def = col_def.replace("BOOLEAN NOT NULL DEFAULT FALSE", "INTEGER NOT NULL DEFAULT 0")
                    await conn.execute(
                        text(f"ALTER TABLE ai_documents ADD COLUMN {col_name} {sqlite_def}")
                    )
        else:
            for col_name, col_def in new_cols:
                await conn.execute(
                    text(f"ALTER TABLE ai_documents ADD COLUMN IF NOT EXISTS {col_name} {col_def}")
                )

    # 3. Seed all 58 government & legal sources idempotently
    async with AsyncSessionLocal() as session:
        async with session.begin():
            await seed_guide_sources(session)
