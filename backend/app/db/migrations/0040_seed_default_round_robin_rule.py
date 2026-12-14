"""Migration 0040: Seed default Global Round-Robin assignment rule when none exist (R5-08)."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import LeadAssignmentRule

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    count = (await db.execute(select(func.count(LeadAssignmentRule.id)))).scalar_one() or 0
    if count > 0:
        return

    db.add(
        LeadAssignmentRule(
            name="Default Sales Round-Robin",
            priority=100,
            strategy="ROUND_ROBIN",
            target_role_code="FIELD_EXECUTIVE",
            fallback_role_code="SALES_MANAGER",
            is_active=True,
        )
    )
    await db.commit()
