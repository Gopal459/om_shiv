"""Migration 0035: Align legacy SALE role permissions with FIELD_EXECUTIVE (no view_all leads, no unpublish/delete)."""

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import Role

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    await db.execute(
        update(Role)
        .where(Role.code == "SALE")
        .values(
            permissions={
                "leads": ["view_assigned", "edit_stage"],
                "properties": ["view_all"],
            }
        )
    )
    await db.commit()
