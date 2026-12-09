"""Migration 0022: Phase 1 Foundation — attribution columns, attribution_events, exports."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.models.leads import AttributionEvent
from app.models.settings import ExportLog

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add attribution columns to leads & audit_logs, and create attribution_events & exports."""
    is_sqlite = "sqlite" in str(engine.url)
    async with engine.begin() as conn:
        lead_cols = [
            ("function", "VARCHAR(32) NOT NULL DEFAULT 'BUY'", "VARCHAR(32) NOT NULL DEFAULT 'BUY'"),
            ("source_channel", "VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN'", "VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN'"),
            ("source_owner_type", "VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN'", "VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN'"),
            ("source_owner_id", "VARCHAR(64)", "VARCHAR(64)"),
            ("source_detail", "TEXT", "TEXT"),
            ("attributed_at", "DATETIME", "TIMESTAMP WITH TIME ZONE"),
            ("locked", "BOOLEAN NOT NULL DEFAULT 0", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("valid_till", "DATETIME", "TIMESTAMP WITH TIME ZONE"),
            ("consent_flag", "BOOLEAN NOT NULL DEFAULT 0", "BOOLEAN NOT NULL DEFAULT FALSE"),
            ("reward_status", "VARCHAR(32)", "VARCHAR(32)"),
        ]
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(leads)"))
            existing_lead_cols = {row[1] for row in res.fetchall()}
            for col_name, sqlite_def, _pg_def in lead_cols:
                if col_name not in existing_lead_cols:
                    await conn.execute(text(f"ALTER TABLE leads ADD COLUMN {col_name} {sqlite_def}"))

            res_audit = await conn.execute(text("PRAGMA table_info(audit_logs)"))
            existing_audit_cols = {row[1] for row in res_audit.fetchall()}
            if "actor_role" not in existing_audit_cols:
                await conn.execute(text("ALTER TABLE audit_logs ADD COLUMN actor_role VARCHAR(32)"))
        else:
            for col_name, _sqlite_def, pg_def in lead_cols:
                await conn.execute(text(f"ALTER TABLE leads ADD COLUMN IF NOT EXISTS {col_name} {pg_def}"))
            await conn.execute(text("ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_role VARCHAR(32)"))

        await conn.run_sync(
            lambda sync_conn: AttributionEvent.metadata.create_all(
                sync_conn,
                tables=[AttributionEvent.__table__, ExportLog.__table__],
                checkfirst=True,
            )
        )
