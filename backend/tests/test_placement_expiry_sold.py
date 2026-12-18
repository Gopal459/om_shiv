"""Tests for property placement ordering, 30-day expiry offline/Expired queue, and Mark as Sold."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.properties import TblProperty
from app.workers.property_expiry_worker import process_property_expiries


@pytest.mark.asyncio
async def test_placement_ordering_alwaystop_top_normal_then_newest(
    test_client: AsyncClient, db_session: AsyncSession
):
    now = datetime.now(timezone.utc)
    future = now + timedelta(days=30)

    p_normal_old = TblProperty(
        propertyid_no="OP-2026-00801",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        transaction_type=1,
        project_name="Normal Old",
        sublocality_address="Scheme 2, Alwar",
        area="1200",
        expected_price=4000000,
        verified_status=1,
        is_active=1,
        sold_status=0,
        placement="NORMAL",
        expiarydate=future,
    )
    p_top_old = TblProperty(
        propertyid_no="OP-2026-00802",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        transaction_type=1,
        project_name="Top Old",
        sublocality_address="Scheme 2, Alwar",
        area="1200",
        expected_price=4500000,
        verified_status=1,
        is_active=1,
        sold_status=0,
        placement="TOP",
        expiarydate=future,
    )
    p_alwaystop = TblProperty(
        propertyid_no="OP-2026-00803",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        transaction_type=1,
        project_name="Always Top Listing",
        sublocality_address="Scheme 2, Alwar",
        area="1200",
        expected_price=5000000,
        verified_status=1,
        is_active=1,
        sold_status=0,
        placement="ALWAYSTOP",
        expiarydate=future,
    )
    p_top_new = TblProperty(
        propertyid_no="OP-2026-00804",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        transaction_type=1,
        project_name="Top New",
        sublocality_address="Scheme 2, Alwar",
        area="1200",
        expected_price=4600000,
        verified_status=1,
        is_active=1,
        sold_status=0,
        placement="TOP",
        expiarydate=future,
    )
    p_normal_new = TblProperty(
        propertyid_no="OP-2026-00805",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        transaction_type=1,
        project_name="Normal New",
        sublocality_address="Scheme 2, Alwar",
        area="1200",
        expected_price=4100000,
        verified_status=1,
        is_active=1,
        sold_status=0,
        placement="NORMAL",
        expiarydate=future,
    )
    db_session.add_all([p_normal_old, p_top_old, p_alwaystop, p_top_new, p_normal_new])
    await db_session.commit()

    # Order must be ALWAYSTOP -> TOP (newest first) -> NORMAL (newest first)
    resp = await test_client.get("/v1/public/properties?property_type=2&sort=newest&limit=10")
    assert resp.status_code == 200, resp.text
    codes = [it["propertyid_no"] for it in resp.json()["items"]]
    assert codes == [
        "OP-2026-00803",  # ALWAYSTOP
        "OP-2026-00804",  # TOP (newest)
        "OP-2026-00802",  # TOP (older)
        "OP-2026-00805",  # NORMAL (newest)
        "OP-2026-00801",  # NORMAL (older)
    ]

    # Featured / Trending returns ALWAYSTOP and TOP in placement order
    feat_resp = await test_client.get("/v1/public/properties?featured=true&sort=newest&limit=10")
    assert feat_resp.status_code == 200, feat_resp.text
    feat_codes = [it["propertyid_no"] for it in feat_resp.json()["items"]]
    assert feat_codes == ["OP-2026-00803", "OP-2026-00804", "OP-2026-00802"]


@pytest.mark.asyncio
async def test_30_day_expiry_moves_offline_and_mark_as_sold(
    auth_client_md: AsyncClient, test_client: AsyncClient, db_session: AsyncSession
):
    # 1. Create a property and make it Live -> gets 30-day expiarydate
    create_resp = await auth_client_md.post(
        "/v1/properties/create",
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 1,
            "source_owner_name": "Expiry Owner",
            "source_owner_mobile": "9829666111",
            "expected_price": 4200000,
            "sublocality_address": "Scheme 5, Alwar",
            "area": "1100",
            "placement": "TOP",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    prop_id = create_resp.json()["property_id"]

    # Verify & make live
    v_resp = await auth_client_md.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        json={"verified_status": 1, "verification_description": "Verified"},
    )
    assert v_resp.status_code == 200
    l_resp = await auth_client_md.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        json={"is_active": 1},
    )
    assert l_resp.status_code == 200
    prop = (
        await db_session.execute(select(TblProperty).where(TblProperty.property_id == prop_id))
    ).scalar_one()
    assert prop.expiarydate is not None
    assert prop.placement == "TOP"
    exp_utc = prop.expiarydate.replace(tzinfo=timezone.utc) if prop.expiarydate.tzinfo is None else prop.expiarydate
    delta_days = (exp_utc - datetime.now(timezone.utc)).total_seconds() / 86400
    assert 29.0 <= delta_days <= 30.5

    # 2. Simulate 31 days elapsed -> expiry worker takes it offline & moves to Expired
    prop.expiarydate = datetime.now(timezone.utc) - timedelta(days=1)
    await db_session.commit()

    exp_res = await process_property_expiries(db_session)
    assert exp_res["tbl_expired_count"] >= 1
    await db_session.refresh(prop)
    assert prop.is_active == 0
    assert prop.sold_status == 2

    # Must not appear on public website, must appear in CRM Expired tab
    pub_resp = await test_client.get("/v1/public/properties?property_type=2")
    assert all(it["property_id"] != prop_id for it in pub_resp.json()["items"])

    expired_hub = await auth_client_md.get("/v1/properties/hub?tab=expired")
    assert expired_hub.status_code == 200
    assert any(it["property_id"] == prop_id for it in expired_hub.json()["items"])

    # 3. Re-live (renews 30-day validity), then Mark as Sold -> goes offline & moves to Sold tab
    relive = await auth_client_md.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        json={"is_active": 1},
    )
    assert relive.status_code == 200
    await db_session.refresh(prop)
    assert prop.is_active == 1
    assert prop.sold_status == 0

    sold_resp = await auth_client_md.patch(
        f"/v1/properties/tbl/{prop_id}/status",
        json={"sold_status": 1},
    )
    assert sold_resp.status_code == 200
    await db_session.refresh(prop)
    assert prop.sold_status == 1
    assert prop.is_active == 0

    sold_hub = await auth_client_md.get("/v1/properties/hub?tab=sold")
    assert sold_hub.status_code == 200
    assert any(it["property_id"] == prop_id for it in sold_hub.json()["items"])
