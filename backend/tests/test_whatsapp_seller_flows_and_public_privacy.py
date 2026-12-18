"""Tests for WhatsApp Live test-number mode, 3 seller lifecycle flows, and public API/URL privacy."""
from __future__ import annotations

import importlib
from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_agents import AIAgentConfig
from app.models.properties import TblProperty
from app.services.ai.agents.whatsapp_agent import WhatsAppAgent

mig_0045 = importlib.import_module("app.db.migrations.0045_clean_slugs_and_whatsapp_live_test")


class _FakeGateway:
    def __init__(self):
        self.sent: list[dict] = []

    async def send_message(self, mobile: str, text: str) -> bool:
        self.sent.append({"mobile": mobile, "text": text})
        return True


@pytest.mark.asyncio
async def test_public_api_and_url_strip_verification_notes_and_seller_name(
    auth_client_md: AsyncClient, test_client: AsyncClient, db_session: AsyncSession
):
    # 1. New property created in CRM must not put seller name in slug
    create_resp = await auth_client_md.post(
        "/v1/properties/create",
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 1,
            "project_name": "Sunrise Residency",
            "source_owner_name": "Ramesh Sharma",
            "source_owner_mobile": "9829001122",
            "expected_price": 4800000,
            "sublocality_address": "Scheme 2, Alwar",
            "area": "1350",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    created_slug = create_resp.json()["slug"]
    assert "ramesh" not in created_slug.lower()
    assert "sharma" not in created_slug.lower()

    # 2. Legacy property with seller name in slug + internal verification notes
    legacy_prop = TblProperty(
        propertyid_no="OP-2026-00999",
        slug="ramesh-sharma-op-2026-00999",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        transaction_type=1,
        project_name="Aravali Heights",
        sublocality_address="Scheme 10, Alwar",
        area="1400",
        expected_price=5200000,
        source_owner_name="Ramesh Sharma",
        source_owner_mobile="9829001122",
        verification_description="INTERNAL NOTE: Owner docs checked via call",
        verified_status=1,
        is_active=1,
        sold_status=0,
        expiarydate=datetime.now(timezone.utc) + timedelta(days=30),
    )
    db_session.add(legacy_prop)
    await db_session.commit()

    # Public list API must omit verification_description & sanitize slug
    list_resp = await test_client.get("/v1/public/properties?property_type=2")
    assert list_resp.status_code == 200, list_resp.text
    items = list_resp.json()["items"]
    legacy_item = next(it for it in items if it["propertyid_no"] == "OP-2026-00999")
    assert "verification_description" not in legacy_item
    assert "source_owner_name" not in legacy_item
    assert "ramesh" not in legacy_item["slug"].lower()
    assert "sharma" not in legacy_item["slug"].lower()

    # Public detail API must also omit verification_description and still resolve old URL via code
    detail_resp = await test_client.get("/v1/public/properties/ramesh-sharma-op-2026-00999")
    assert detail_resp.status_code == 200, detail_resp.text
    detail_data = detail_resp.json()
    assert "verification_description" not in detail_data
    assert "source_owner_name" not in detail_data
    assert "ramesh" not in detail_data["slug"].lower()

    # Migration 0045 scrubs DB slug and enables whatsapp_agent LIVE mode
    await mig_0045.upgrade(db_session)
    await db_session.refresh(legacy_prop)
    assert "ramesh" not in (legacy_prop.slug or "").lower()
    cfg = (
        await db_session.execute(
            select(AIAgentConfig).where(AIAgentConfig.agent_name == "whatsapp_agent")
        )
    ).scalar_one()
    assert cfg.mode == "LIVE"


@pytest.mark.asyncio
async def test_whatsapp_live_for_test_numbers_and_three_seller_flows(
    db_session: AsyncSession, monkeypatch
):
    test_mobile = "9829001122"
    other_mobile = "9829998877"
    monkeypatch.setenv("WHATSAPP_LIVE_TEST_NUMBERS", test_mobile)

    await mig_0045.upgrade(db_session)

    fake_gw = _FakeGateway()
    agent = WhatsAppAgent(db_session, gateway=fake_gw)

    # Flow 1: Seller completion -> LIVE for test number, SHADOW for non-test number
    res_test = await agent.send_seller_completion_message(
        mobile=test_mobile,
        property_code="OP-2026-00701",
        title="2 BHK Flat in Scheme 2",
        missing_fields=["Photos", "Map Pin"],
        completeness_score=65,
    )
    assert res_test["mode"] == "LIVE"
    assert res_test["dispatched_live"] is True
    assert "Photos, Map Pin" in fake_gw.sent[-1]["text"]

    res_other = await agent.send_seller_completion_message(
        mobile=other_mobile,
        property_code="OP-2026-00702",
        title="Plot in MIA",
        missing_fields=["Description"],
        completeness_score=70,
    )
    assert res_other["mode"] == "SHADOW"
    assert res_other["dispatched_live"] is False
    assert len(fake_gw.sent) == 1

    # Flow 2: "Your listing is live"
    live_res = await agent.send_listing_live_message(
        mobile=test_mobile,
        property_code="OP-2026-00701",
        title="2 BHK Flat in Scheme 2",
        slug="2-bhk-flat-scheme-2-op-2026-00701",
    )
    assert live_res["mode"] == "LIVE"
    assert live_res["dispatched_live"] is True
    assert "now LIVE on Propira" in fake_gw.sent[-1]["text"]
    assert "2-bhk-flat-scheme-2-op-2026-00701" in fake_gw.sent[-1]["text"]

    # Flow 3: 30-day renewal reminder + expired prompt + inbound RENEW reply
    rem_res = await agent.send_30day_renewal_message(
        mobile=test_mobile,
        property_code="OP-2026-00701",
        title="2 BHK Flat in Scheme 2",
        days_remaining=2,
        is_expired=False,
    )
    assert rem_res["mode"] == "LIVE"
    assert rem_res["dispatched_live"] is True
    assert "expires in 2 days" in fake_gw.sent[-1]["text"]

    expired_prop = TblProperty(
        propertyid_no="OP-2026-00701",
        slug="2-bhk-flat-scheme-2-op-2026-00701",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        transaction_type=1,
        project_name="2 BHK Flat in Scheme 2",
        sublocality_address="Scheme 2, Alwar",
        area="1100",
        expected_price=3800000,
        source_owner_name="Test Seller",
        source_owner_mobile=test_mobile,
        verified_status=1,
        is_active=0,
        sold_status=2,
        expiarydate=datetime.now(timezone.utc) - timedelta(days=1),
    )
    db_session.add(expired_prop)
    await db_session.commit()

    exp_res = await agent.send_30day_renewal_message(
        mobile=test_mobile,
        property_code="OP-2026-00701",
        title="2 BHK Flat in Scheme 2",
        days_remaining=0,
        is_expired=True,
    )
    assert exp_res["mode"] == "LIVE"
    assert exp_res["dispatched_live"] is True
    assert "RENEW OP-2026-00701" in fake_gw.sent[-1]["text"]

    # Seller replies "RENEW OP-2026-00701" -> renews property for 30 days & puts back LIVE
    reply_res = await agent.handle_incoming_message(
        mobile=test_mobile,
        text="RENEW OP-2026-00701",
    )
    assert reply_res["mode"] == "LIVE"
    assert reply_res["dispatched_live"] is True
    assert reply_res["renewed_property_code"] == "OP-2026-00701"
    await db_session.refresh(expired_prop)
    assert expired_prop.is_active == 1
    assert expired_prop.sold_status == 0
    exp_utc = expired_prop.expiarydate.replace(tzinfo=timezone.utc) if expired_prop.expiarydate.tzinfo is None else expired_prop.expiarydate
    assert (exp_utc - datetime.now(timezone.utc)).total_seconds() > 29 * 86400
