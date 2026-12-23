"""Tests for Direct Meta WhatsApp Cloud API Gateway, Webhooks, Message Store, and Admin API."""

from __future__ import annotations

import hashlib
import hmac
import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy import select

from app.models.whatsapp import WhatsAppMessage
from app.services.notifications.whatsapp_gateway import (
    WhatsAppGateway,
    normalize_whatsapp_phone,
)
from app.services.notifications.whatsapp_message_store import (
    is_within_24h_window,
    record_whatsapp_message,
    update_delivery_status,
)


def test_normalize_whatsapp_phone():
    assert normalize_whatsapp_phone("9829012345") == "919829012345"
    assert normalize_whatsapp_phone("+91 98290-12345") == "919829012345"
    assert normalize_whatsapp_phone("09829012345") == "919829012345"
    assert normalize_whatsapp_phone("919829012345") == "919829012345"


@pytest.mark.asyncio
async def test_meta_cloud_gateway_text_template_media_buttons_and_retry():
    gw = WhatsAppGateway(
        access_token="test_meta_token",
        phone_number_id="123456789012345",
        api_version="v21.0",
        max_retries=1,
        force_live=True,
    )
    assert gw.is_configured is True
    assert gw.messages_url == "https://graph.facebook.com/v21.0/123456789012345/messages"

    fail_resp = MagicMock(status_code=500, text="Internal Server Error")
    fail_resp.json.return_value = {"error": {"code": 500, "message": "Transient"}}

    ok_resp = MagicMock(status_code=200, text='{"messages":[{"id":"wamid.HBgMOTE5ODI5MDEyMzQ1"}]}')
    ok_resp.json.return_value = {"messages": [{"id": "wamid.HBgMOTE5ODI5MDEyMzQ1"}]}

    mock_client = AsyncMock()
    mock_client.post.side_effect = [fail_resp, ok_resp]
    mock_cm = MagicMock()
    mock_cm.__aenter__ = AsyncMock(return_value=mock_client)
    mock_cm.__aexit__ = AsyncMock(return_value=None)

    with patch("app.services.notifications.whatsapp_gateway.httpx.AsyncClient", return_value=mock_cm):
        res = await gw.send_message_detailed("9829012345", "Hello from Propira!")

    assert res["ok"] is True
    assert res["mock"] is False
    assert res["wamid"] == "wamid.HBgMOTE5ODI5MDEyMzQ1"
    assert mock_client.post.call_count == 2
    sent_json = mock_client.post.call_args.kwargs["json"]
    assert sent_json["messaging_product"] == "whatsapp"
    assert sent_json["to"] == "919829012345"
    assert sent_json["type"] == "text"
    assert sent_json["text"]["body"] == "Hello from Propira!"


@pytest.mark.asyncio
async def test_meta_cloud_gateway_mock_mode_methods():
    gw = WhatsAppGateway(access_token="", phone_number_id="")
    assert gw.is_configured is False

    assert await gw.send_message("9829011111", "Hi") is True
    assert await gw.send_otp("9829011111", "654321") is True
    tpl_res = await gw.send_template("9829011111", "lead_welcome_v1")
    assert tpl_res["ok"] is True and tpl_res["mock"] is True
    media_res = await gw.send_media(
        "9829011111",
        "document",
        "https://propira.com/brochure.pdf",
        caption="Project Brochure",
        filename="brochure.pdf",
    )
    assert media_res["ok"] is True
    btn_res = await gw.send_interactive_buttons(
        "9829011111",
        "Would you like to book a site visit?",
        [{"id": "book_visit", "title": "Book Visit"}, {"id": "talk_agent", "title": "Talk to Advisor"}],
    )
    assert btn_res["ok"] is True
    assert await gw.mark_as_read("wamid.test.1") is True
    assert len(gw.sent_messages) == 5


@pytest.mark.asyncio
async def test_whatsapp_message_store_status_progression_and_24h_window(db_session):
    await record_whatsapp_message(
        db_session,
        direction="INBOUND",
        mobile="9829099999",
        message_type="text",
        body_preview="Looking for 2BHK in Alwar",
        wamid="wamid.in.001",
        status="received",
    )
    assert await is_within_24h_window(db_session, "9829099999") is True
    assert await is_within_24h_window(db_session, "9829000000") is False

    await record_whatsapp_message(
        db_session,
        direction="OUTBOUND",
        mobile="9829099999",
        message_type="text",
        body_preview="Here are 2BHK flats in Alwar",
        wamid="wamid.out.001",
        status="sent",
    )
    await update_delivery_status(db_session, wamid="wamid.out.001", new_status="delivered")
    await update_delivery_status(db_session, wamid="wamid.out.001", new_status="read")
    # Out-of-order older status must not downgrade 'read' back to 'delivered'
    updated = await update_delivery_status(db_session, wamid="wamid.out.001", new_status="delivered")
    assert updated is not None
    assert updated.status == "read"


@pytest.mark.asyncio
async def test_webhook_hmac_dedup_and_status_receipts(test_client, db_session, monkeypatch):
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "super_secret_meta_key")

    inbound_payload = {
        "object": "whatsapp_business_account",
        "entry": [
            {
                "id": "WABA_1",
                "changes": [
                    {
                        "field": "messages",
                        "value": {
                            "messages": [
                                {
                                    "id": "wamid.inbound.unique.42",
                                    "from": "919829044444",
                                    "type": "interactive",
                                    "interactive": {
                                        "type": "button_reply",
                                        "button_reply": {"id": "btn_1", "title": "Book Visit"},
                                    },
                                }
                            ]
                        },
                    }
                ],
            }
        ],
    }
    raw = json.dumps(inbound_payload).encode("utf-8")

    # 1. Missing signature -> 403
    bad_resp = await test_client.post(
        "/v1/ai/webhooks/whatsapp",
        content=raw,
        headers={"Content-Type": "application/json"},
    )
    assert bad_resp.status_code == 403

    # 2. Valid HMAC signature -> 200
    sig = "sha256=" + hmac.new(b"super_secret_meta_key", raw, hashlib.sha256).hexdigest()
    ok_resp = await test_client.post(
        "/v1/ai/webhooks/whatsapp",
        content=raw,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": sig},
    )
    assert ok_resp.status_code == 200

    # 3. Duplicate wamid -> DUPLICATE_IGNORED
    dup_resp = await test_client.post(
        "/v1/ai/webhooks/whatsapp",
        content=raw,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": sig},
    )
    assert dup_resp.status_code == 200
    assert dup_resp.json()["status"] == "DUPLICATE_IGNORED"

    # 4. Delivery status webhook updates outbound record
    await record_whatsapp_message(
        db_session,
        direction="OUTBOUND",
        mobile="919829044444",
        message_type="text",
        body_preview="Confirmed!",
        wamid="wamid.out.track.99",
        status="sent",
    )
    status_payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "statuses": [
                                {"id": "wamid.out.track.99", "status": "delivered"},
                            ]
                        }
                    }
                ]
            }
        ]
    }
    raw_st = json.dumps(status_payload).encode("utf-8")
    sig_st = "sha256=" + hmac.new(b"super_secret_meta_key", raw_st, hashlib.sha256).hexdigest()
    st_resp = await test_client.post(
        "/v1/ai/webhooks/whatsapp",
        content=raw_st,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": sig_st},
    )
    assert st_resp.status_code == 200
    assert st_resp.json()["status"] == "STATUS_UPDATED"
    assert st_resp.json()["updated"] == 1

    row = (
        await db_session.execute(
            select(WhatsAppMessage).where(WhatsAppMessage.wamid == "wamid.out.track.99")
        )
    ).scalar_one()
    assert row.status == "delivered"


@pytest.mark.asyncio
async def test_admin_whatsapp_status_test_send_and_messages(auth_client_md):
    st = await auth_client_md.get("/v1/ai/whatsapp/status")
    assert st.status_code == 200
    st_data = st.json()
    assert st_data["provider"] == "meta_whatsapp_cloud_api"
    assert st_data["webhook_endpoint"] == "/v1/ai/webhooks/whatsapp"

    send = await auth_client_md.post(
        "/v1/ai/whatsapp/test-send",
        json={"mobile": "9829012345", "mode": "text", "text": "Hello Admin Test"},
    )
    assert send.status_code == 200
    assert send.json()["success"] is True

    msgs = await auth_client_md.get("/v1/ai/whatsapp/messages?limit=10")
    assert msgs.status_code == 200
    assert msgs.json()["total"] >= 1


@pytest.mark.asyncio
async def test_super_admin_whatsapp_inbox_conversations_send_and_retry(auth_client_md, db_session):
    # 1. Seed inbound message (awaiting reply) + failed outbound message
    await record_whatsapp_message(
        db_session,
        direction="INBOUND",
        mobile="9829077777",
        message_type="text",
        body_preview="Hi, 3BHK flat chahiye Alwar me",
        wamid="wamid.inbox.in.1",
        status="received",
    )
    failed_msg = await record_whatsapp_message(
        db_session,
        direction="OUTBOUND",
        mobile="9829088888",
        message_type="text",
        body_preview="Site visit reminder",
        wamid="wamid.inbox.fail.1",
        status="failed",
        error_message="Temporary Meta API error",
    )
    assert failed_msg is not None

    # 2. Conversations list shows KPIs + pending reply + failed counts
    conv_res = await auth_client_md.get("/v1/ai/whatsapp/conversations")
    assert conv_res.status_code == 200
    conv_data = conv_res.json()
    assert conv_data["summary"]["total_chats"] >= 2
    assert conv_data["summary"]["needs_reply_chats"] >= 1
    assert conv_data["summary"]["failed"] >= 1

    # 3. Filter needs_reply returns 919829077777
    pending_res = await auth_client_md.get("/v1/ai/whatsapp/conversations?filter=needs_reply")
    assert pending_res.status_code == 200
    mobiles = [c["mobile"] for c in pending_res.json()["conversations"]]
    assert "919829077777" in mobiles

    # 4. Admin sends direct reply to 919829077777
    send_res = await auth_client_md.post(
        "/v1/ai/whatsapp/send",
        json={"mobile": "919829077777", "mode": "text", "text": "Namaste! 3BHK options share kar rahe hain."},
    )
    assert send_res.status_code == 200
    assert send_res.json()["success"] is True

    # 5. Thread endpoint returns full chronological conversation (inbound + admin reply)
    thread_res = await auth_client_md.get("/v1/ai/whatsapp/conversations/919829077777/messages")
    assert thread_res.status_code == 200
    thread = thread_res.json()
    assert thread["within_24h_window"] is True
    assert thread["total"] == 2
    assert thread["messages"][0]["direction"] == "INBOUND"
    assert thread["messages"][1]["direction"] == "OUTBOUND"
    assert thread["messages"][1]["sent_by"] == "EMP-0001"

    # 6. Retry failed message succeeds and transitions status to 'sent'
    retry_res = await auth_client_md.post(f"/v1/ai/whatsapp/messages/{failed_msg.id}/retry")
    assert retry_res.status_code == 200
    assert retry_res.json()["success"] is True
    assert retry_res.json()["status"] == "sent"


@pytest.mark.asyncio
async def test_custom_template_button_handlers(db_session):
    from app.models.leads import Lead, LeadActivity, SiteVisit
    from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

    lead = Lead(
        lead_id="OB-2026-990001",
        full_name="Gopal Saini",
        mobile="917742544602",
        lead_type="BUYER",
        source="WHATSAPP",
    )
    db_session.add(lead)
    await db_session.flush()

    visit = SiteVisit(
        lead_id=lead.lead_id,
        property_title="3BHK Flat Vijay Nagar",
        scheduled_date="2026-12-25",
        scheduled_time="11:00",
        status="SCHEDULED",
    )
    db_session.add(visit)
    await db_session.commit()
    await db_session.refresh(visit)

    agent = WhatsAppAgent(db_session)

    # 1. Confirm button -> CONFIRMED
    res_confirm = await agent.handle_incoming_message("917742544602", "Confirm")
    assert res_confirm["status"] == "SUCCESS"
    assert res_confirm["action"] == "CONFIRM_VISIT"
    assert res_confirm["visit_id"] == visit.id
    await db_session.refresh(visit)
    assert visit.status == "CONFIRMED"

    # 2. Reschedule button -> RESCHEDULE_REQUESTED
    res_resched = await agent.handle_incoming_message("917742544602", "Reschedule")
    assert res_resched["status"] == "SUCCESS"
    assert res_resched["action"] == "RESCHEDULE_VISIT"
    await db_session.refresh(visit)
    assert visit.status == "RESCHEDULE_REQUESTED"

    # 3. Interested button -> logs LeadActivity
    res_int = await agent.handle_incoming_message("917742544602", "Interested")
    assert res_int["status"] == "SUCCESS"
    assert res_int["action"] == "PROPERTY_INTERESTED"

    # 4. Show Options button -> returns options / guidance
    res_opts = await agent.handle_incoming_message("917742544602", "Show Options")
    assert res_opts["status"] == "SUCCESS"
    assert res_opts["action"] == "SHOW_OPTIONS"
    assert res_opts["reply_text"]

    # 5. Renew Now button -> routes to renewal flow
    res_renew = await agent.handle_incoming_message("917742544602", "Renew Now")
    assert res_renew["status"] in ("RENEWED", "NO_EXPIRED_LISTING", "SUCCESS", "SHADOW_LOGGED")

    # Verify LeadActivities were recorded
    acts = (
        await db_session.execute(
            select(LeadActivity.action_type).where(LeadActivity.lead_id == lead.lead_id)
        )
    ).scalars().all()
    assert "SITE_VISIT_CONFIRMED_WHATSAPP" in acts
    assert "SITE_VISIT_RESCHEDULE_REQUESTED" in acts
    assert "WHATSAPP_PROPERTY_INTERESTED" in acts


@pytest.mark.asyncio
async def test_seller_lifecycle_flows_use_approved_templates(db_session):
    from app.models.ai_agents import AIAgentConfig
    from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

    db_session.add(
        AIAgentConfig(
            agent_name="whatsapp_agent",
            display_name="AI WhatsApp Agent",
            mode="LIVE",
            is_customer_facing=True,
        )
    )
    await db_session.commit()

    gw = WhatsAppGateway(access_token="", phone_number_id="")
    agent = WhatsAppAgent(db_session, gateway=gw)

    r1 = await agent.send_seller_completion_message(
        mobile="9829066661",
        property_code="OP-2026-88001",
        title="3BHK Flat Vijay Nagar",
        missing_fields=["Price", "Area", "Photos"],
        completeness_score=40,
    )
    assert r1["status"] == "SUCCESS"
    assert r1["used_template"] is True
    assert r1["template_name"] == "seller_listing_nudge_v1"

    r2 = await agent.send_listing_live_message(
        mobile="9829066661",
        property_code="OP-2026-88001",
        title="3BHK Flat Vijay Nagar",
        slug="3bhk-flat-vijay-nagar-op-2026-88001",
    )
    assert r2["status"] == "SUCCESS"
    assert r2["used_template"] is True
    assert r2["template_name"] == "seller_listing_live_v1"

    r3 = await agent.send_30day_renewal_message(
        mobile="9829066661",
        property_code="OP-2026-88001",
        title="3BHK Flat Vijay Nagar",
        days_remaining=3,
    )
    assert r3["status"] == "SUCCESS"
    assert r3["used_template"] is True
    assert r3["template_name"] == "seller_listing_renewal_v1"


@pytest.mark.asyncio
async def test_whatsapp_seller_draft_autofill_text_and_photo(db_session):
    from pathlib import Path
    from app.models.properties import TblProperty
    from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

    prop = TblProperty(
        propertyid_no="OP-2026-77001",
        property_type=1,
        project_name="Gopal Residency",
        sublocality_address="Vijay Nagar, Alwar",
        source_owner_name="Gopal Saini",
        source_owner_mobile="917742544602",
        verified_status=0,
        is_active=0,
        recyclebin_status=0,
    )
    db_session.add(prop)
    await db_session.commit()
    await db_session.refresh(prop)

    agent = WhatsAppAgent(db_session)

    # 1. Seller replies with Hinglish text details on WhatsApp
    res_text = await agent.handle_incoming_message(
        "917742544602",
        "Price 45 lakh, 1250 sq ft, 3BHK semi-furnished east facing spacious flat near Vijay Nagar park",
    )
    assert res_text["status"] == "DRAFT_UPDATED"
    assert "Price" in res_text["updated_fields"]
    assert "Area" in res_text["updated_fields"]
    assert "3 BHK" in res_text["updated_fields"]
    assert res_text["completeness_score"] > res_text["before_score"]

    await db_session.refresh(prop)
    assert int(prop.expected_price) == 4500000
    assert str(prop.area) == "1250"
    assert prop.noof_bhk == 3
    assert prop.furnished_type == "Semi-Furnished"
    assert prop.facing == 3
    assert prop.verified_status == 0  # NEVER auto-published
    assert prop.is_active == 0

    # 2. Seller sends a property photo on WhatsApp
    fake_jpg = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
    res_img = await agent.handle_incoming_message(
        "917742544602",
        "Front view photo",
        media_bytes=fake_jpg,
        media_mime="image/jpeg",
    )
    assert res_img["status"] == "DRAFT_UPDATED"
    assert "Photo" in res_img["updated_fields"]
    saved_url = res_img["saved_photo_url"]
    assert saved_url and saved_url.startswith("/uploads/whatsapp-listings/OP-2026-77001_")

    await db_session.refresh(prop)
    assert saved_url in (prop.images or "")
    assert prop.verified_status == 0

    # Clean up test file
    disk_path = Path(__file__).resolve().parents[1] / saved_url.lstrip("/")
    if disk_path.exists():
        disk_path.unlink()


@pytest.mark.asyncio
async def test_facebook_dm_ignores_delivery_read_echo_and_duplicate_mid(test_client):
    # 1. Delivery receipt must be ignored (no infinite reply loop)
    delivery_payload = {
        "object": "page",
        "entry": [
            {
                "id": "1523443357514748",
                "messaging": [
                    {
                        "sender": {"id": "USER_123"},
                        "recipient": {"id": "1523443357514748"},
                        "delivery": {"mids": ["m_abc"], "watermark": 1700000000},
                    }
                ],
            }
        ],
    }
    r1 = await test_client.post("/v1/ai/webhooks/facebook-dm", json=delivery_payload)
    assert r1.status_code == 200
    assert r1.json()["status"] == "IGNORED_NON_MESSAGE_EVENT"

    # 2. Read receipt must be ignored
    read_payload = {
        "object": "page",
        "entry": [
            {
                "id": "1523443357514748",
                "messaging": [
                    {
                        "sender": {"id": "USER_123"},
                        "recipient": {"id": "1523443357514748"},
                        "read": {"watermark": 1700000001},
                    }
                ],
            }
        ],
    }
    r2 = await test_client.post("/v1/ai/webhooks/facebook-dm", json=read_payload)
    assert r2.status_code == 200
    assert r2.json()["status"] == "IGNORED_NON_MESSAGE_EVENT"

    # 3. Duplicate mid retry must be ignored
    msg_payload = {
        "object": "page",
        "entry": [
            {
                "id": "1523443357514748",
                "messaging": [
                    {
                        "sender": {"id": "USER_123"},
                        "recipient": {"id": "1523443357514748"},
                        "message": {"mid": "m_unique_fb_001", "text": "Hi"},
                    }
                ],
            }
        ],
    }
    r3 = await test_client.post("/v1/ai/webhooks/facebook-dm", json=msg_payload)
    assert r3.status_code == 200
    r4 = await test_client.post("/v1/ai/webhooks/facebook-dm", json=msg_payload)
    assert r4.status_code == 200
    assert r4.json()["status"] == "IGNORED_DUPLICATE_MID"
