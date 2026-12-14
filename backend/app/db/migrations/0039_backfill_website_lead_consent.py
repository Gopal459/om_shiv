"""Migration 0039: Backfill consent_flag=True and WhatsApp/Call opt-in for legacy website leads (R2-008)."""

from __future__ import annotations

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.leads import Lead
from app.services.ai.safety_guardrails import SafetyGuardrailsService

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    leads = (
        await db.execute(
            select(Lead).where(
                Lead.deleted_at.is_(None),
                Lead.consent_flag.is_(False),
                or_(
                    Lead.source.ilike("%WEB%"),
                    Lead.source.ilike("%PROPIRA%"),
                ),
            )
        )
    ).scalars().all()

    if not leads:
        return

    guardrails = SafetyGuardrailsService(db)
    for l in leads:
        l.consent_flag = True
        if l.mobile:
            for ch in ("WHATSAPP", "CALL"):
                await guardrails.register_consent(
                    mobile=l.mobile,
                    channel=ch,
                    is_opted_in=True,
                    source="LEGACY_WEBSITE_BACKFILL",
                )

    await db.commit()
