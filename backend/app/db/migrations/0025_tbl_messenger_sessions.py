"""Migration 0025: Create tbl_messenger_sessions for multi-turn Facebook Messenger AI."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.messenger_session import TblMessengerSession

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_messenger_sessions idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: TblMessengerSession.metadata.create_all(
                sync_conn,
                tables=[TblMessengerSession.__table__],
                checkfirst=True,
            )
        )
