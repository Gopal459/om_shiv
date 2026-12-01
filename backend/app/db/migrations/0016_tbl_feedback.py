"""Migration 0016: Create tbl_feedback table for 2-step OTP verified user feedback."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.feedback import TblFeedback

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_feedback idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: TblFeedback.metadata.create_all(
                sync_conn,
                tables=[TblFeedback.__table__],
                checkfirst=True,
            )
        )
