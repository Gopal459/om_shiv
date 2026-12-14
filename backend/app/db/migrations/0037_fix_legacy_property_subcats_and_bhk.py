"""Migration 0037: Clean up legacy plot subcategories, plot/land specs, BHK title mismatches, and missing PG rows."""

from __future__ import annotations

import re
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.properties import TblPayingGuest, TblProperty

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    props = (
        await db.execute(select(TblProperty).where(TblProperty.deleted_at.is_(None)))
    ).scalars().all()

    for p in props:
        name = (p.project_name or "").strip()
        low = name.lower()

        # 1. Fix "Plot in ..." saved under Flat (1) or Builder Floor (4)
        if "plot" in low and p.looking_subcat_type in (1, 4):
            if p.looking_type == 2:
                p.looking_subcat_type = 7  # Commercial Plot / Land
            elif p.looking_type == 4:
                p.looking_subcat_type = 11  # Industrial Plot
            else:
                p.looking_subcat_type = 3  # Residential Plot

        # 2. Zero out residential room/floor specs on Plots and Agricultural Land
        if p.looking_subcat_type in (3, 7, 8, 11):
            p.noof_bhk = 0
            p.baathroom = 0
            p.balcony = 0
            p.noof_floors = 0
            p.constructed_floors = 0
            p.property_which_floors = "0"
            if p.looking_subcat_type == 8:
                p.transaction_type = 0

        # 3. Sync explicit "<N> BHK" in project_name with noof_bhk for residential units
        elif p.looking_subcat_type in (1, 2, 4):
            m = re.search(r"\b([1-9])\s*bhk\b", low)
            if m:
                bhk_val = int(m.group(1))
                if p.noof_bhk != bhk_val:
                    p.noof_bhk = bhk_val

        # 4. Ensure PG properties have a tbl_payingguest metadata row
        if p.property_type == 3:
            existing_pg = (
                await db.execute(
                    select(TblPayingGuest).where(TblPayingGuest.property_id == p.property_id)
                )
            ).scalar_one_or_none()
            if not existing_pg:
                desc_low = f"{low} {(p.description or '').lower()} {(p.rentalallow_forid or '').lower()}"
                gender = 3
                if "boy" in desc_low and "girl" not in desc_low:
                    gender = 1
                elif "girl" in desc_low and "boy" not in desc_low:
                    gender = 2
                room_type = 1 if any(k in desc_low for k in ("working", "professional", "private", "single")) else 2
                db.add(
                    TblPayingGuest(
                        property_id=p.property_id,
                        pg_name=name or "Propira PG",
                        gender=gender,
                        room_type=room_type,
                        food_option=1,
                    )
                )

    await db.commit()
