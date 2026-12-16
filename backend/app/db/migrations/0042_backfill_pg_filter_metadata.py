"""Migration 0042: Backfill mandatory PG Gender, Room Type, and Food Option metadata in tbl_payingguest."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.properties import TblPayingGuest, TblProperty

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    pg_props = (
        await db.execute(
            select(TblProperty).where(
                TblProperty.property_type == 3,
                TblProperty.deleted_at.is_(None),
            )
        )
    ).scalars().all()

    for p in pg_props:
        desc_low = f"{p.project_name or ''} {p.description or ''} {p.rentalallow_forid or ''}".lower()
        inferred_gender = 3
        if "boy" in desc_low and "girl" not in desc_low:
            inferred_gender = 1
        elif "girl" in desc_low and "boy" not in desc_low:
            inferred_gender = 2

        inferred_room = 1 if any(k in desc_low for k in ("working", "professional", "private", "single", "studio")) else 2
        inferred_food = 2 if any(k in desc_low for k in ("without food", "no food", "room only")) else 1

        pg_row = (
            await db.execute(
                select(TblPayingGuest).where(TblPayingGuest.property_id == p.property_id)
            )
        ).scalar_one_or_none()

        if not pg_row:
            db.add(
                TblPayingGuest(
                    property_id=p.property_id,
                    pg_name=(p.project_name or "Propira PG").strip(),
                    gender=inferred_gender,
                    room_type=inferred_room,
                    food_option=inferred_food,
                )
            )
        else:
            if pg_row.gender not in (1, 2, 3):
                pg_row.gender = inferred_gender
            if pg_row.room_type not in (1, 2, 3):
                pg_row.room_type = inferred_room
            if pg_row.food_option not in (1, 2):
                pg_row.food_option = inferred_food

    await db.commit()
