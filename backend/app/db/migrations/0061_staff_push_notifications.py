"""Migration 0061: Create staff_device_tokens and staff_notifications tables for FCM push and In-App Inbox."""

from sqlalchemy.ext.asyncio import AsyncEngine

import app.models.identity  # noqa: F401 - ensure employees table exists in Base.metadata
from app.core.database import Base
from app.models.notifications import StaffDeviceToken, StaffNotification

requires_session = False


async def upgrade(engine: AsyncEngine) -> None:
    """Create staff_device_tokens and staff_notifications idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(
            lambda sync_conn: Base.metadata.create_all(
                sync_conn,
                tables=[
                    StaffDeviceToken.__table__,
                    StaffNotification.__table__,
                ],
                checkfirst=True,
            )
        )
