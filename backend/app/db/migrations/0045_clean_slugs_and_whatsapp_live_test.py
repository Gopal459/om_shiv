"""Migration 0045: Scrub seller names from tbl_property slugs and enable whatsapp_agent LIVE mode."""

import re
from datetime import datetime, timezone
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_agents import AIAgentConfig
from app.models.properties import TblProperty

requires_session = True


async def upgrade(db: AsyncSession) -> None:
    # 1. Scrub seller name from any existing tbl_property.slug
    props = (await db.execute(select(TblProperty))).scalars().all()
    for prop in props:
        raw_slug = (prop.slug or "").strip().lower()
        owner_name = (prop.source_owner_name or "").strip().lower()
        if not raw_slug or not owner_name:
            continue
        owner_slug = re.sub(r"[^a-z0-9]+", "-", owner_name).strip("-")
        owner_tokens = [t for t in owner_slug.split("-") if len(t) >= 3]
        if owner_slug and (
            owner_slug in raw_slug
            or (owner_tokens and all(t in raw_slug.split("-") for t in owner_tokens))
        ):
            base = (prop.project_name or prop.sublocality_address or "property").strip().lower()
            clean_base = re.sub(r"[^a-z0-9]+", "-", base).strip("-") or "property"
            code = (prop.propertyid_no or f"prop-{prop.property_id}").strip().lower()
            prop.slug = f"{clean_base}-{code}"

    # 2. Turn on whatsapp_agent in LIVE mode (scoped to WHATSAPP_LIVE_TEST_NUMBERS when configured)
    cfg = (
        await db.execute(
            select(AIAgentConfig).where(AIAgentConfig.agent_name == "whatsapp_agent")
        )
    ).scalar_one_or_none()
    now = datetime.now(timezone.utc)
    if cfg:
        cfg.mode = "LIVE"
        cfg.updated_at = now
    else:
        db.add(
            AIAgentConfig(
                agent_name="whatsapp_agent",
                display_name="AI WhatsApp Agent",
                mode="LIVE",
                is_customer_facing=True,
                updated_at=now,
            )
        )

    await db.commit()
