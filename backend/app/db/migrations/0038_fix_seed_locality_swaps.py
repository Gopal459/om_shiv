"""Migration 0038: Fix swapped locality/city on seeded properties (e.g. AM-SEED-018)."""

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
        subloc = (p.sublocality_address or "").strip()
        city = (p.nearby_area or "").strip()
        if subloc.lower() == "alwar" and city and city.lower() != "alwar":
            p.sublocality_address = city
            p.nearby_area = "Alwar"
            p.location = f"{city}, Alwar"

    await db.commit()
