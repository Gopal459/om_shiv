"""Regression tests for /v1/intake/callback with foreign-key enforcement enabled.

SQLite disables foreign key checks by default, which masked PostgreSQL FK
violations on lead_activities.performed_by when public listing enquiries passed
the literal string "SYSTEM" instead of NULL.
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base, get_db
from app.main import app
from app.models.leads import Lead, LeadActivity
from app.models.properties import TblProperty


@pytest_asyncio.fixture
async def fk_db_session():
    """In-memory SQLite session with PRAGMA foreign_keys = ON (mirrors PostgreSQL)."""
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)

    @event.listens_for(engine.sync_engine, "connect")
    def _enable_sqlite_fks(dbapi_conn, _connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with session_factory() as session:
        yield session
        await session.rollback()

    await engine.dispose()


@pytest_asyncio.fixture
async def fk_client(fk_db_session: AsyncSession):
    async def override_get_db():
        yield fk_db_session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_listing_enquiry_intake_callback_new_and_repeat_with_fks_enabled(
    fk_client: AsyncClient, fk_db_session: AsyncSession
):
    """Public listing enquiry (/v1/intake/callback with property_id/property_code)
    must not violate lead_activities.performed_by FK on either new or repeat leads.
    """
    prop = TblProperty(
        propertyid_no="OP-2026-00901",
        property_type=1,  # 1 => Rent
        sublocality_address="Scheme 2, Alwar",
        location="Alwar",
        is_active=1,
        verified_status=1,
    )
    fk_db_session.add(prop)
    await fk_db_session.commit()
    await fk_db_session.refresh(prop)

    payload = {
        "name": "Rahul Sharma",
        "mobile_number": "9829112233",
        "phone_code": "+91",
        "property_id": prop.property_id,
        "property_code": prop.propertyid_no,
        "message": "Interested in this 2 BHK rental",
        "terms_accepted": True,
        "marketing_consent": True,
    }

    # 1. First listing enquiry (creates new Lead + TblLead + LeadActivity)
    resp1 = await fk_client.post("/v1/intake/callback", json=payload)
    assert resp1.status_code == 201, resp1.text
    data1 = resp1.json()
    assert data1["property_id"] == prop.property_id
    assert data1["property_code"] == prop.propertyid_no

    leads = (await fk_db_session.execute(select(Lead))).scalars().all()
    assert len(leads) == 1
    assert leads[0].lead_type == "RENT"

    activities = (
        await fk_db_session.execute(
            select(LeadActivity).where(LeadActivity.lead_id == leads[0].lead_id)
        )
    ).scalars().all()
    assert len(activities) == 1
    assert activities[0].action_type == "WEBSITE_ENQUIRY"
    assert activities[0].performed_by is None

    # 2. Repeat listing enquiry for the same mobile (links to existing Lead + adds REPEAT_INQUIRY LeadActivity)
    resp2 = await fk_client.post(
        "/v1/intake/callback",
        json={**payload, "message": "Calling again for site visit"},
    )
    assert resp2.status_code == 201, resp2.text

    activities_after = (
        await fk_db_session.execute(
            select(LeadActivity).where(LeadActivity.lead_id == leads[0].lead_id)
        )
    ).scalars().all()
    assert len(activities_after) == 2
    assert any(a.action_type == "REPEAT_INQUIRY" and a.performed_by is None for a in activities_after)

    # 3. Repeated /v1/intake/lead + /v1/intake/callback for same mobile must NOT create separate leads
    lead_resp = await fk_client.post(
        "/v1/intake/lead",
        json={
            "source": "Propira_PROPERTY_DETAIL",
            "full_name": "Rahul Sharma",
            "mobile": "9829112233",
            "lead_type": "BUYER",
            "related_listing_id": prop.propertyid_no,
            "terms_accepted": True,
        },
    )
    assert lead_resp.status_code in (200, 201), lead_resp.text
    assert lead_resp.json()["lead_id"] == leads[0].lead_id
    assert lead_resp.json()["status"] == "duplicate"

    all_leads = (await fk_db_session.execute(select(Lead))).scalars().all()
    assert len(all_leads) == 1
