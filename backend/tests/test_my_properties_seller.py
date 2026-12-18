"""Regression tests for GET /v1/public/my-properties for sellers."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.public_website import _sign_website_token
from app.models.properties import TblProperty


@pytest.mark.asyncio
async def test_my_properties_returns_200_for_zero_bhk_plot_and_spec_fields(
    test_client: AsyncClient, db_session: AsyncSession
):
    """GET /v1/public/my-properties must not 500 when a seller has a 0-BHK listing
    (e.g. plot/land/shop) and _compute_listing_completeness checks furnishing/road width.
    """
    seller_mobile = "9829554433"
    plot = TblProperty(
        propertyid_no="OP-2026-00950",
        property_type=2,  # Sale
        looking_type=1,
        looking_subcat_type=3,  # Plot
        project_name="Scheme 10 Corner Plot",
        sublocality_address="Scheme 10, Alwar",
        nearby_area="Alwar",
        area="1800",
        expected_price=4500000,
        noof_bhk=0,
        feature_furnished=0,
        furnished_type="0",
        width_facing_road="40 ft",
        source_owner_mobile=seller_mobile,
        source_owner_name="Test Seller",
        is_active=1,
        verified_status=1,
    )
    furnished_shop = TblProperty(
        propertyid_no="OP-2026-00951",
        property_type=1,  # Rent
        looking_type=2,
        looking_subcat_type=5,
        project_name="Main Market Shop",
        sublocality_address="Hope Circus, Alwar",
        nearby_area="Alwar",
        area="400",
        expected_price=25000,
        noof_bhk=0,
        feature_furnished=1,
        furnished_type="Semi-Furnished",
        width_facing_road="0",
        source_owner_mobile=f"+91{seller_mobile}",
        source_owner_name="Test Seller",
        is_active=0,
        verified_status=0,
        live_request_sent=1,
    )
    db_session.add_all([plot, furnished_shop])
    await db_session.commit()

    token = _sign_website_token(
        {
            "sub": "USR-TEST-1",
            "name": "Test Seller",
            "mobile": seller_mobile,
            "role": "OWNER",
            "exp": int((datetime.now(timezone.utc) + timedelta(hours=1)).timestamp()),
        }
    )

    resp = await test_client.get(
        "/v1/public/my-properties",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["total"] == 2
    assert len(data["items"]) == 2
    by_code = {item["propertyid_no"]: item for item in data["items"]}
    assert "Specifications" not in by_code["OP-2026-00950"]["missing_fields"]
    assert "Specifications" not in by_code["OP-2026-00951"]["missing_fields"]
