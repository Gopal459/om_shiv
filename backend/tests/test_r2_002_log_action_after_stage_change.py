import pytest
from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.leads import Lead
from app.services.pipeline_service import pipeline_service


@pytest.mark.asyncio
async def test_r2_002_log_note_succeeds_after_stage_change(db_session: AsyncSession):
    """R2-002 / R5-01: Logging a note/interaction without changing stage never returns 422."""
    lead = Lead(
        lead_id="OB-TEST-STAGE-01",
        full_name="Stage Change Buyer",
        mobile="919876554433",
        lead_type="BUY",
        source="WEBSITE",
        stage="NEW",
        is_untouched=True,
    )
    db_session.add(lead)
    await db_session.commit()

    # 1. Move to CONNECTED with valid temperature & follow-up
    future_dt = datetime.now(timezone.utc) + timedelta(days=2)
    lead, _ = await pipeline_service.log_sales_action(
        db=db_session,
        lead=lead,
        action_type="CALL",
        outcome="Connected",
        note="Initial discovery call",
        stage="CONNECTED",
        temperature="WARM",
        follow_up_date=future_dt,
        actor_id="EMP-0001",
    )
    assert lead.stage == "CONNECTED"

    # 2. Log a plain note AFTER stage change (no stage, no follow_up_date) -> must succeed (no 422)
    lead, act1 = await pipeline_service.log_sales_action(
        db=db_session,
        lead=lead,
        action_type="NOTE",
        outcome="Note Added",
        note="Client prefers east-facing plot near Scheme 3",
        stage=None,
        temperature=None,
        follow_up_date=None,
        actor_id="EMP-0001",
    )
    assert act1.note == "Client prefers east-facing plot near Scheme 3"
    assert lead.stage == "CONNECTED"

    # 3. Even if lead is in LOST (without lost_reason) or non-canonical stage, logging a note succeeds
    lead.stage = "LOST"
    lead.lost_reason = None
    await db_session.commit()

    lead, act2 = await pipeline_service.log_sales_action(
        db=db_session,
        lead=lead,
        action_type="NOTE",
        outcome="Note Added",
        note="Re-engaged later via WhatsApp",
        stage=None,
        actor_id="EMP-0001",
    )
    assert act2.note == "Re-engaged later via WhatsApp"
