"""Tests for exact ₹/Gaj rounding, Gaj/Sq.Ft. unit labeling, and skipping carpet-area check on plots."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.properties import TblProperty


@pytest.mark.asyncio
async def test_price_per_gaj_no_double_rounding_and_unit_label(
    test_client: AsyncClient, db_session: AsyncSession
):
    # 100 Gaj @ ₹50,00,000 -> exact ₹50,000 / Gaj (previously 5556 * 9 = 50,004 due to double rounding)
    plot = TblProperty(
        propertyid_no="OP-2026-00971",
        slug="scheme-2-plot-op-2026-00971",
        property_type=2,
        looking_type=1,
        looking_subcat_type=3,  # Residential Plot
        transaction_type=1,
        project_name="Scheme 2 Plot",
        sublocality_address="Scheme 2, Alwar",
        area="100",
        area_unit=2,  # Gaj (Sq.Yd.)
        expected_price=5000000,
        verified_status=1,
        is_active=1,
        sold_status=0,
        expiarydate=datetime.now(timezone.utc) + timedelta(days=30),
    )
    db_session.add(plot)
    await db_session.commit()

    resp = await test_client.get("/v1/public/properties/scheme-2-plot-op-2026-00971")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["area_unit"] == 2
    assert data["area_unit_label"] == "Gaj (Sq.Yd.)"
    assert data["price_per_gaj"] == 50000
    assert data["price_per_sqft"] == 5556


@pytest.mark.asyncio
async def test_carpet_area_check_skipped_for_plots_but_enforced_for_flats(
    auth_client_md: AsyncClient,
):
    # Plot with carpet_area >= super_area must NOT fail validation
    plot_resp = await auth_client_md.post(
        "/v1/properties/create",
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 3,  # Residential Plot
            "source_owner_name": "Plot Owner",
            "source_owner_mobile": "9829123456",
            "expected_price": 5000000,
            "sublocality_address": "Scheme 2, Alwar",
            "area": "100",
            "area_unit": 2,
            "super_area": "900",
            "carpet_area": "900",
        },
    )
    assert plot_resp.status_code == 201, plot_resp.text

    # Flat with carpet_area >= super_area MUST still fail with 422
    flat_resp = await auth_client_md.post(
        "/v1/properties/create",
        json={
            "property_type": 2,
            "transaction_type": 1,
            "looking_type": 1,
            "looking_subcat_type": 1,  # Apartment / Flat
            "source_owner_name": "Flat Owner",
            "source_owner_mobile": "9829123457",
            "expected_price": 4500000,
            "sublocality_address": "Scheme 2, Alwar",
            "area": "1200",
            "area_unit": 1,
            "super_area": "1200",
            "carpet_area": "1200",
        },
    )
    assert flat_resp.status_code == 422, flat_resp.text
