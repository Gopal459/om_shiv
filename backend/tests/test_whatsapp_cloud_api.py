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
