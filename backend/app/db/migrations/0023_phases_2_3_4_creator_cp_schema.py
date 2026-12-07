"""Migration 0023: Phases 2-4 — CP lifecycle, screening, warnings, deals, creator map & claims."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.models.franchise import (
    AttributionClaim,
    CPScreening,
    CPWarning,
    Deal,
    ListingCreatorMap,
)

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add lifecycle/payout columns and create Phase 2-3 tables idempotently."""
    async with engine.begin() as conn:
        cp_cols = [
            ("terms_accepted_at", "DATETIME"),
            ("cp_status", "VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'"),
            ("zones", "JSON NOT NULL DEFAULT '[]'"),
            ("access_level", "VARCHAR(24) NOT NULL DEFAULT 'L1'"),
            ("last_visit_at", "DATETIME"),
            ("agreement_file", "VARCHAR(500)"),
        ]
        for col_name, col_def in cp_cols:
            try:
                await conn.execute(text(f"ALTER TABLE channel_partners ADD COLUMN {col_name} {col_def}"))
            except Exception:
                pass

        payout_cols = [
            ("deal_id", "INTEGER"),
            ("due_date", "DATETIME"),
            ("tds_amount", "NUMERIC(14,2) NOT NULL DEFAULT 0"),
            ("gst_amount", "NUMERIC(14,2) NOT NULL DEFAULT 0"),
            ("clawback_flag", "BOOLEAN NOT NULL DEFAULT 0"),
        ]
        for col_name, col_def in payout_cols:
            try:
                await conn.execute(text(f"ALTER TABLE partner_payouts ADD COLUMN {col_name} {col_def}"))
            except Exception:
                pass

        await conn.run_sync(
            lambda sync_conn: Deal.metadata.create_all(
                sync_conn,
                tables=[
                    CPScreening.__table__,
                    CPWarning.__table__,
                    Deal.__table__,
                    ListingCreatorMap.__table__,
                    AttributionClaim.__table__,
                ],
                checkfirst=True,
            )
        )
