"""Migration 0059: Add property_category/notes to assignment_rules and create assignment_rule_access table."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Add property_category & notes columns to assignment_rules and create assignment_rule_access idempotently."""
    for col_name, col_type in [
        ("property_category", "VARCHAR(32)"),
        ("notes", "VARCHAR(255)"),
    ]:
        try:
            async with engine.begin() as conn:
                await conn.execute(
                    text(f"ALTER TABLE assignment_rules ADD COLUMN {col_name} {col_type}")
                )
        except Exception:
            # Column already exists
            pass

    from app.models.leads import AssignmentRuleAccess

    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: AssignmentRuleAccess.metadata.create_all(
                sync_conn,
                tables=[AssignmentRuleAccess.__table__],
                checkfirst=True,
            )
        )
