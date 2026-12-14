"""Migration 0032: Add budget_min, budget_max, target_cp_id, and fallback_employee_id to assignment_rules."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    is_sqlite = "sqlite" in str(engine.url)
    cols = [
        ("budget_min", "NUMERIC(14,2) NULL", "NUMERIC(14,2) NULL"),
        ("budget_max", "NUMERIC(14,2) NULL", "NUMERIC(14,2) NULL"),
        ("target_cp_id", "INTEGER NULL", "INTEGER NULL"),
        ("fallback_employee_id", "VARCHAR(32) NULL", "VARCHAR(32) NULL"),
    ]
    async with engine.begin() as conn:
        if is_sqlite:
            res = await conn.execute(text("PRAGMA table_info(assignment_rules)"))
            existing = {row[1] for row in res.fetchall()}
            for name, sqlite_def, _ in cols:
                if name not in existing:
                    await conn.execute(text(f"ALTER TABLE assignment_rules ADD COLUMN {name} {sqlite_def}"))
        else:
            for name, _, pg_def in cols:
                await conn.execute(text(f"ALTER TABLE assignment_rules ADD COLUMN IF NOT EXISTS {name} {pg_def}"))
