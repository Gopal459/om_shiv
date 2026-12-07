import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_agents import CustomerConsent
from app.services.ai.safety_guardrails import SafetyGuardrailsService


@pytest.mark.asyncio
async def test_whatsapp_stop_automatically_disables_marketing_consent(
    test_client, db_session: AsyncSession
):
    mobile = "9876543210"
    guardrails = SafetyGuardrailsService(db_session)

    # 1. Opt-in via enquiry/signup
    await guardrails.register_consent(
        mobile=mobile,
        channel="WHATSAPP",
        is_opted_in=True,
        source="WEBSITE_SIGNUP",
    )
    assert await guardrails.verify_consent(mobile, "WHATSAPP") is True

    # 2. User sends "STOP" on WhatsApp webhook
    resp = await test_client.post(
        "/v1/ai/webhooks/whatsapp",
        json={"mobile": mobile, "text": "STOP"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "OPTED_OUT"
    assert body["opt_out"] is True

    # 3. Marketing consent is now False
    assert await guardrails.verify_consent(mobile, "WHATSAPP") is False


@pytest.mark.asyncio
async def test_enquiry_marketing_consent_optional(
    test_client, db_session: AsyncSession
):
    # 1. Inquiry WITHOUT marketing_consent -> should NOT opt in
    resp1 = await test_client.post(
        "/v1/intake/inquiry",
        json={
            "inquiry_type": "CONTACT_US",
            "full_name": "No Marketing User",
            "mobile": "9811111111",
            "terms_accepted": True,
            "marketing_consent": False,
        },
    )
    assert resp1.status_code == 201
    guardrails = SafetyGuardrailsService(db_session)
    assert await guardrails.verify_consent("9811111111", "WHATSAPP") is False

    # 2. Inquiry WITH marketing_consent=True -> should opt in
    resp2 = await test_client.post(
        "/v1/intake/inquiry",
        json={
            "inquiry_type": "CONTACT_US",
            "full_name": "Opted In User",
            "mobile": "9822222222",
            "terms_accepted": True,
            "marketing_consent": True,
        },
    )
    assert resp2.status_code == 201
    assert await guardrails.verify_consent("9822222222", "WHATSAPP") is True

    # 3. Verify record in CustomerConsent
    row = (
        await db_session.execute(
            select(CustomerConsent).where(CustomerConsent.mobile == "9822222222")
        )
    ).scalar_one_or_none()
    assert row is not None
    assert row.is_opted_in is True
