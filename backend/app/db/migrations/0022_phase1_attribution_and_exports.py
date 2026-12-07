"""Migration 0022: Phase 1 Foundation — attribution columns, attribution_events, exports."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.models.leads import AttributionEvent
from app.models.settings import ExportLog

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add attribution columns to leads & audit_logs, and create attribution_events & exports."""
    async with engine.begin() as conn:
        lead_cols = [
            ("function", "VARCHAR(32) NOT NULL DEFAULT 'BUY'"),
            ("source_channel", "VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN'"),
            ("source_owner_type", "VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN'"),
            ("source_owner_id", "VARCHAR(64)"),
            ("source_detail", "TEXT"),
            ("attributed_at", "DATETIME"),
            ("locked", "BOOLEAN NOT NULL DEFAULT 0"),
            ("valid_till", "DATETIME"),
            ("consent_flag", "BOOLEAN NOT NULL DEFAULT 0"),
            ("reward_status", "VARCHAR(32)"),
        ]
        for col_name, col_def in lead_cols:
            try:
                await conn.execute(text(f"ALTER TABLE leads ADD COLUMN {col_name} {col_def}"))
            except Exception:
                pass

        try:
            await conn.execute(text("ALTER TABLE audit_logs ADD COLUMN actor_role VARCHAR(32)"))
        except Exception:
            pass

        await conn.run_sync(
            lambda sync_conn: AttributionEvent.metadata.create_all(
                sync_conn,
                tables=[AttributionEvent.__table__, ExportLog.__table__],
                checkfirst=True,
            )
        )
