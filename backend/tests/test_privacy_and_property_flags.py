from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.identity import WebsiteUser
from app.models.leads import Lead, LeadActivity
from app.models.properties import TblProperty
from app.services.ai.safety_guardrails import SafetyGuardrailsService
from app.workers.ai_scheduler import (
    _RECORDING_PURGE_PLACEHOLDER,
    run_pii_retention_purge,
)


@pytest.mark.asyncio
async def test_recording_retention_purge_12_months(db_session: AsyncSession):
    lead = Lead(
        lead_id="OB-2025-990001",
        full_name="Test Lead",
        mobile="9870001111",
        lead_type="BUYER",
        source="WEBSITE",
        stage="NEW",
    )
    db_session.add(lead)
    await db_session.flush()

    old_date = datetime.now(timezone.utc) - timedelta(days=400)
    recent_date = datetime.now(timezone.utc) - timedelta(days=30)

    old_act = LeadActivity(
        lead_id=lead.lead_id,
        action_type="CALL",
        note="Call completed. Recording: https://cdn.example.com/rec/old.mp3",
        performed_by="SYSTEM",
        created_at=old_date,
    )
    recent_act = LeadActivity(
        lead_id=lead.lead_id,
        action_type="CALL",
        note="Call completed. Recording: https://cdn.example.com/rec/recent.mp3",
        performed_by="SYSTEM",
        created_at=recent_date,
    )
    db_session.add_all([old_act, recent_act])
    await db_session.commit()

    result = await run_pii_retention_purge(
        db_session, retention_days=90, recording_retention_days=365
    )
    await db_session.commit()

    assert result["recordings_purged_count"] >= 1
    await db_session.refresh(old_act)
    await db_session.refresh(recent_act)
    assert old_act.note == _RECORDING_PURGE_PLACEHOLDER
    assert "recent.mp3" in (recent_act.note or "")


@pytest.mark.asyncio
async def test_delete_public_account_soft_deletes_user_only(test_client, db_session: AsyncSession):
    mobile = "9876501234"
    email = "deleteme@example.com"
    user = WebsiteUser(
        user_uid="USR-501234",
        name="Delete Me User",
        mobile=mobile,
        email=email,
        provider="whatsapp",
        is_active=True,
        deleted_at=None,
    )
    lead = Lead(
        lead_id="OB-2026-990002",
        full_name="Delete Me User",
        mobile=mobile,
        email=email,
        lead_type="BUYER",
        source="WEBSITE",
        stage="NEW",
    )
    db_session.add_all([user, lead])
    await db_session.commit()

    guardrails = SafetyGuardrailsService(db_session)
    await guardrails.register_consent(
        mobile=mobile, channel="WHATSAPP", is_opted_in=True, source="WEBSITE_SIGNUP"
    )

    resp = await test_client.post(
        "/v1/public/auth/delete-account",
        json={"mobile": mobile, "email": email},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["deleted"] is True
    assert body["deleted_at"] is not None

    # Only website_users.deleted_at should be set; leads and consents remain intact
    await db_session.refresh(user)
    await db_session.refresh(lead)
    assert user.deleted_at is not None
    assert user.is_active is False
    assert lead.full_name == "Delete Me User"
    assert lead.mobile == mobile
    assert lead.deleted_at is None
    assert await guardrails.verify_consent(mobile, "WHATSAPP") is True


@pytest.mark.asyncio
async def test_property_hide_owner_phone_and_associate_listing_tag(
    test_client, db_session: AsyncSession
):
    from datetime import datetime, timezone
    from app.api.v1.endpoints.public_website import _sign_website_token

    tok = _sign_website_token(
        {
            "uid": "USR-PRIV01",
            "mobile": "+919812345678",
            "exp": int(datetime.now(timezone.utc).timestamp()) + 3600,
        }
    )
    resp = await test_client.post(
        "/v1/public/properties/submit",
        headers={"Authorization": f"Bearer {tok}"},
        json={
            "property_type": 2,
            "looking_type": 1,
            "looking_subcat_type": 1,
            "sub_category_label": "Apartment",
            "owner_name": "Associate Partner",
            "owner_mobile": "9812345678",
            "locality": "Vaishali Nagar",
            "city": "Alwar",
            "area": "1200",
            "images": ["/uploads/sample.webp"],
            "expected_price": 4500000,
            "hide_owner_phone": True,
            "is_associate_listing": True,
            "whatsapp_opt_in": False,
            "terms_accepted": True,
        },
    )
    assert resp.status_code == 201
    prop_id = resp.json()["property_id"]

    prop = (
        await db_session.execute(
            select(TblProperty).where(TblProperty.property_id == prop_id)
        )
    ).scalar_one()
    prop.verified_status = 1
    prop.is_active = 1
    await db_session.commit()

    detail_resp = await test_client.get(f"/v1/public/properties/{prop.slug}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["hide_owner_phone"] is True
    assert detail["is_associate_listing"] is True
    assert "source_owner_mobile" not in detail
