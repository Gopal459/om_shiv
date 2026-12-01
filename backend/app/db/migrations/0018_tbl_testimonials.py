"""Migration 0018: Create tbl_testimonials table."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.testimonials import TblTestimonial

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_testimonials idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: TblTestimonial.metadata.create_all(
                sync_conn,
                tables=[TblTestimonial.__table__],
                checkfirst=True,
            )
        )
