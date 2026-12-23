"""Migration 0056: Create tbl_whatsapp_messages for Direct Meta WhatsApp Cloud API logs."""

from sqlalchemy.ext.asyncio import AsyncEngine
from app.models.whatsapp import WhatsAppMessage

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create tbl_whatsapp_messages idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: WhatsAppMessage.metadata.create_all(
                sync_conn,
                tables=[WhatsAppMessage.__table__],
                checkfirst=True,
            )
        )
