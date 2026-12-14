"""Migration 0033: Seed TEAM_LEAD, FINANCE_PAYOUTS, and AUDITOR roles idempotently."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.identity_seed import seed_departments_and_roles

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    await seed_departments_and_roles(db)
