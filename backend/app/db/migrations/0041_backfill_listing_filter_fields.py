"""Migration 0041: Backfill mandatory source_type (Listed By) and transaction_type (New/Resale) on existing listings."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.properties import TblProperty

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    props = (
        await db.execute(select(TblProperty).where(TblProperty.deleted_at.is_(None)))
    ).scalars().all()

    for p in props:
        # 1. Backfill Listed By (1=Agent, 2=Owner, 3=Builder)
        if p.source_type not in (1, 2, 3):
            owner_low = f"{p.source_owner_name or ''} {p.project_name or ''}".lower()
            if any(k in owner_low for k in ("builder", "developer", "buildcon", "infratech", "residency", "imperial")):
                p.source_type = 3
            elif any(k in owner_low for k in ("agent", "broker", "associate")):
                p.source_type = 1
            else:
                p.source_type = 2

        # 2. Backfill Transaction Type (1=Resale, 2=New Property) on Sale non-Agri listings
        if p.property_type == 2 and p.looking_subcat_type != 8 and p.transaction_type not in (1, 2):
            name_low = f"{p.project_name or ''} {p.description or ''}".lower()
            if p.possession_status == 2 or any(k in name_low for k in ("new", "newly built", "launch", "builder floor")):
                p.transaction_type = 2
            else:
                p.transaction_type = 1

    await db.commit()
