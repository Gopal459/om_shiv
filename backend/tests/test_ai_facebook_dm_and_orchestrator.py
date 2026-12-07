"""Tests for Central AIOrchestrator and FacebookDMAgent (Casual, FAQ, Buyer, Seller, 24h Window)."""

import pytest
from httpx import AsyncClient, ASGITransport
from sqlalchemy import select

from app.main import app
from app.models.properties import TblProperty


@pytest.mark.asyncio
async def test_all_15_ai_agents_registered():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/v1/ai/agents")
        assert res.status_code == 200
        names = {a["agent_name"] for a in res.json().get("agents", [])}
        assert "facebook_dm_agent" in names
        assert "ai_orchestrator" in names
        assert len(names) >= 15


@pytest.mark.asyncio
async def test_facebook_dm_casual_and_faq_no_forced_questions():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r1 = await client.post(
            "/v1/ai/webhooks/facebook-dm",
            json={"sender_id": "TEST_CASUAL_1", "text": "Hi"},
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["success"] is True
        assert d1["turn_mode"] == "CASUAL"
        assert d1["lead_id"] is None

        r2 = await client.post(
            "/v1/ai/webhooks/facebook-dm",
            json={"sender_id": "TEST_CASUAL_1", "text": "What are your office hours?"},
        )
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["success"] is True
        assert d2["lead_id"] is None
        assert "10" in d2["reply_text"] or "Monday" in d2["reply_text"] or "Monday" in str(d2)


@pytest.mark.asyncio
async def test_facebook_dm_buyer_and_seller_multiturn(db_session):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Buyer multi-turn
        b_psid = "TEST_BUYER_901"
        await client.post(
            "/v1/ai/webhooks/facebook-dm",
            json={"sender_id": b_psid, "text": "Mujhe Jaipur mein 2 BHK flat chahiye"},
        )
        b2 = await client.post(
            "/v1/ai/webhooks/facebook-dm",
            json={
                "sender_id": b_psid,
                "text": "Vaishali Nagar, budget 40 lakh, ready to move, Rahul 9829011122",
            },
        )
        assert b2.status_code == 200
        bd = b2.json()
        assert bd["intent"] == "BUY"
        assert bd["lead_id"] is not None
        assert bd["sales_notified"] is True
        assert bd["within_24h_window"] is True

        # Seller multi-turn (must create UNVERIFIED draft verified_status=0)
        s_psid = "TEST_SELLER_902"
        await client.post(
            "/v1/ai/webhooks/facebook-dm",
            json={"sender_id": s_psid, "text": "Mujhe Alwar mein apna plot sell karna hai"},
        )
        s2 = await client.post(
            "/v1/ai/webhooks/facebook-dm",
            json={
                "sender_id": s_psid,
                "text": "Tapukara, 1500 sq ft, 35 lakh, I am owner Mahesh 9829033344",
            },
        )
        assert s2.status_code == 200
        sd = s2.json()
        assert sd["intent"] == "SELL"
        assert sd["lead_id"] is not None
        assert sd["draft_property_id"] is not None
        assert sd["sales_notified"] is True

        from app.db.session import AsyncSessionLocal

        async with AsyncSessionLocal() as check_session:
            prop = (
                await check_session.execute(
                    select(TblProperty).where(TblProperty.property_id == sd["draft_property_id"])
                )
            ).scalar_one_or_none()
        assert prop is not None
        assert prop.verified_status == 0
        assert prop.is_active == 0
