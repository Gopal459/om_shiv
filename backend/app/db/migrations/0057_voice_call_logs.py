"""Migration 0057: Create voice_call_logs table for AI Voice Calling tracking."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.voice_calls import VoiceCallLog

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create voice_call_logs idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: VoiceCallLog.metadata.create_all(
                sync_conn,
                tables=[VoiceCallLog.__table__],
                checkfirst=True,
            )
        )
