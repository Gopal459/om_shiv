import logging
from datetime import datetime, timezone
from typing import Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_

from app.models.properties import Property, TblProperty

logger = logging.getLogger(__name__)


async def expire_overdue_tbl_properties(db: AsyncSession, commit: bool = True) -> int:
    """Moves expired tbl_property listings offline (is_active=0) and into Expired (sold_status=2)."""
    now = datetime.now(timezone.utc)
    stmt = select(TblProperty).where(
        and_(
            TblProperty.recyclebin_status == 0,
            TblProperty.deleted_at.is_(None),
            TblProperty.sold_status != 1,
            TblProperty.expiarydate.is_not(None),
            TblProperty.expiarydate <= now,
            (TblProperty.is_active == 1) | (TblProperty.sold_status != 2),
        )
    )
    overdue = list((await db.execute(stmt)).scalars().all())
    if not overdue:
        return 0

    for prop in overdue:
        prop.is_active = 0
        prop.sold_status = 2
        prop.modified_date = now
        logger.info("TblProperty %s expired: set offline (is_active=0, sold_status=2).", prop.propertyid_no)

    if commit:
        await db.commit()
    try:
        from app.core.redis_client import cache_delete_prefix
        await cache_delete_prefix("pub:")
    except Exception:
        pass

    # Flow 3a: Send 30-day expired renewal WhatsApp prompt to each newly expired seller
    try:
        from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

        wa_agent = WhatsAppAgent(db)
        for prop in overdue:
            if not prop.source_owner_mobile:
                continue
            title = prop.project_name or prop.sublocality_address or f"Property {prop.propertyid_no}"
            await wa_agent.send_30day_renewal_message(
                mobile=prop.source_owner_mobile,
                property_code=prop.propertyid_no,
                title=title,
                days_remaining=0,
                is_expired=True,
            )
    except Exception as exc:
        logger.warning("WhatsApp expired-renewal dispatch failed: %s", exc)

    return len(overdue)


async def notify_expiring_soon_tbl_properties(db: AsyncSession, within_days: int = 3) -> int:
    """Flow 3b: Sends 30-day renewal reminder on WhatsApp for live listings expiring within `within_days`."""
    from datetime import timedelta
    from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

    now = datetime.now(timezone.utc)
    cutoff = now + timedelta(days=within_days)
    stmt = select(TblProperty).where(
        and_(
            TblProperty.is_active == 1,
            TblProperty.verified_status == 1,
            TblProperty.sold_status == 0,
            TblProperty.recyclebin_status == 0,
            TblProperty.deleted_at.is_(None),
            TblProperty.expiarydate.is_not(None),
            TblProperty.expiarydate > now,
            TblProperty.expiarydate <= cutoff,
        )
    )
    expiring_soon = list((await db.execute(stmt)).scalars().all())
    if not expiring_soon:
        return 0

    wa_agent = WhatsAppAgent(db)
    sent = 0
    for prop in expiring_soon:
        if not prop.source_owner_mobile:
            continue
        exp_utc = prop.expiarydate.replace(tzinfo=timezone.utc) if prop.expiarydate.tzinfo is None else prop.expiarydate
        days_left = max(1, int((exp_utc - now).total_seconds() // 86400) + 1)
        title = prop.project_name or prop.sublocality_address or f"Property {prop.propertyid_no}"
        res = await wa_agent.send_30day_renewal_message(
            mobile=prop.source_owner_mobile,
            property_code=prop.propertyid_no,
            title=title,
            days_remaining=days_left,
            is_expired=False,
        )
        if res.get("status") == "SUCCESS":
            sent += 1
    return sent


async def process_property_expiries(db: AsyncSession) -> Dict[str, Any]:
    """Scans all live listings (Property + TblProperty) whose 30-day validity has passed and takes them offline."""
    now = datetime.now(timezone.utc)
    stmt = select(Property).where(
        and_(
            Property.is_live == True,
            Property.expires_at <= now,
        )
    )
    res = await db.execute(stmt)
    expired_listings = res.scalars().all()

    for prop in expired_listings:
        prop.is_live = False
        logger.info("Property %s expired and marked not live.", prop.property_id)

    tbl_expired_count = await expire_overdue_tbl_properties(db, commit=False)

    if expired_listings or tbl_expired_count:
        await db.commit()

    renewal_reminders_sent = 0
    try:
        renewal_reminders_sent = await notify_expiring_soon_tbl_properties(db, within_days=3)
    except Exception as exc:
        logger.warning("WhatsApp expiring-soon renewal reminder failed: %s", exc)

    return {
        "expired_count": len(expired_listings) + tbl_expired_count,
        "legacy_expired_count": len(expired_listings),
        "tbl_expired_count": tbl_expired_count,
        "renewal_reminders_sent": renewal_reminders_sent,
    }
