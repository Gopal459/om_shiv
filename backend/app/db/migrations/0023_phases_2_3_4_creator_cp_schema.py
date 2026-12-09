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
    is_sqlite = "sqlite" in str(engine.url)
    async with engine.begin() as conn:
        cp_cols = [
            ("terms_accepted_at", "DATETIME", "TIMESTAMP WITH TIME ZONE"),
            ("cp_status", "VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'", "VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'"),
            ("zones", "JSON NOT NULL DEFAULT '[]'", "JSON NOT NULL DEFAULT '[]'::json"),
            ("access_level", "VARCHAR(24) NOT NULL DEFAULT 'L1'", "VARCHAR(24) NOT NULL DEFAULT 'L1'"),
            ("last_visit_at", "DATETIME", "TIMESTAMP WITH TIME ZONE"),
            ("agreement_file", "VARCHAR(500)", "VARCHAR(500)"),
        ]
        payout_cols = [
            ("deal_id", "INTEGER", "INTEGER"),
            ("due_date", "DATETIME", "TIMESTAMP WITH TIME ZONE"),
            ("tds_amount", "NUMERIC(14,2) NOT NULL DEFAULT 0", "NUMERIC(14,2) NOT NULL DEFAULT 0"),
            ("gst_amount", "NUMERIC(14,2) NOT NULL DEFAULT 0", "NUMERIC(14,2) NOT NULL DEFAULT 0"),
            ("clawback_flag", "BOOLEAN NOT NULL DEFAULT 0", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ]

        if is_sqlite:
            res_cp = await conn.execute(text("PRAGMA table_info(channel_partners)"))
            existing_cp_cols = {row[1] for row in res_cp.fetchall()}
            for col_name, sqlite_def, _pg_def in cp_cols:
                if col_name not in existing_cp_cols:
                    await conn.execute(text(f"ALTER TABLE channel_partners ADD COLUMN {col_name} {sqlite_def}"))

            res_payout = await conn.execute(text("PRAGMA table_info(partner_payouts)"))
            existing_payout_cols = {row[1] for row in res_payout.fetchall()}
            for col_name, sqlite_def, _pg_def in payout_cols:
                if col_name not in existing_payout_cols:
                    await conn.execute(text(f"ALTER TABLE partner_payouts ADD COLUMN {col_name} {sqlite_def}"))
        else:
            for col_name, _sqlite_def, pg_def in cp_cols:
                await conn.execute(text(f"ALTER TABLE channel_partners ADD COLUMN IF NOT EXISTS {col_name} {pg_def}"))
            for col_name, _sqlite_def, pg_def in payout_cols:
                await conn.execute(text(f"ALTER TABLE partner_payouts ADD COLUMN IF NOT EXISTS {col_name} {pg_def}"))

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
