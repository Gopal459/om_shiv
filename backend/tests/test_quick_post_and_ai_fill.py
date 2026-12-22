import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.properties import TblProperty


@pytest.mark.asyncio
async def test_ai_parse_150_gaj_plot(test_client: AsyncClient):
    res = await test_client.post(
        "/v1/public/properties/ai-parse",
        json={"text": "150 gaj residential plot for sale Tijara Road Alwar 45 lakh 30 ft road boundary wall"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["property_type"] == 2
    assert data["looking_type"] == 1
    assert data["looking_subcat_type"] == 3  # Residential Plot (not Builder Floor)
    assert data["noof_bhk"] == 0
    assert data["area"] == "150"
    assert data["area_unit"] == 2  # Gaj (Sq.Yd.)
    assert data["expected_price"] == 4500000
    assert data["locality"] == "Tijara Road"
    assert data["road_width"] == "30"
    assert data["boundary"] == 1


@pytest.mark.asyncio
async def test_ai_parse_varg_gaj_no_assumptions(test_client: AsyncClient):
    for text in ("200 वर्गगज", "200 Varg Gaj"):
        res = await test_client.post(
            "/v1/public/properties/ai-parse",
            json={"text": text},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["area"] == "200"
        assert data["area_unit"] == 2  # Gaj (Sq.Yd.), never Sq.Meter (4)
        assert data["property_type"] is None
        assert data["looking_type"] is None
        assert data["looking_subcat_type"] is None


@pytest.mark.asyncio
async def test_ai_parse_rent_flat_and_farmhouse_bigha(test_client: AsyncClient):
    res_flat = await test_client.post(
        "/v1/public/properties/ai-parse",
        json={"text": "2 BHK furnished flat for rent in Scheme 3 Alwar 18000"},
    )
    assert res_flat.status_code == 200
    d1 = res_flat.json()
    assert d1["property_type"] == 1
    assert d1["looking_subcat_type"] == 1
    assert d1["noof_bhk"] == 2
    assert d1["furnishing"] == "Furnished"
    assert d1["expected_price"] == 18000

    res_farm = await test_client.post(
        "/v1/public/properties/ai-parse",
        json={"text": "2 bigha farmhouse on Jaipur Road Alwar 1.5 cr"},
    )
    assert res_farm.status_code == 200
    d2 = res_farm.json()
    assert d2["looking_type"] == 3
    assert d2["looking_subcat_type"] == 9
    assert d2["area"] == "2"
    assert d2["area_unit"] == 6  # Bigha
    assert d2["expected_price"] == 15000000


@pytest.mark.asyncio
async def test_quick_submit_150_gaj_plot_preserves_unit_subcat_road_boundary(
    test_client: AsyncClient,
    db_session: AsyncSession,
):
    res = await test_client.post(
        "/v1/public/properties/submit",
        json={
            "property_type": 2,
            "looking_type": 1,
            "looking_subcat_type": 3,
            "sub_category_label": "Plot",
            "owner_name": "Test Seller Owner",
            "owner_mobile": "9876543210",
            "city": "Alwar",
            "locality": "Tijara Road",
            "area": "150",
            "area_unit": 2,
            "noof_bhk": 0,
            "expected_price": 4500000,
            "quick_submit": True,
            "road_width": "30",
            "boundary": 1,
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert "tbl_property" not in body.get("message", "").lower()

    prop = (
        await db_session.execute(
            select(TblProperty).where(TblProperty.propertyid_no == body["propertyid_no"])
        )
    ).scalar_one()
    assert prop.looking_subcat_type == 3
    assert prop.area == "150"
    assert prop.area_unit == 2
    assert prop.width_facing_road == "30"
    assert prop.boundary == 1
    assert prop.noof_bhk == 0


@pytest.mark.asyncio
async def test_auth_mobile_6_to_9_validation_and_opaque_uid(test_client: AsyncClient):
    bad = await test_client.post(
        "/v1/public/auth/whatsapp-otp/send",
        json={"mobile": "5000000123", "mode": "signup", "full_name": "Dummy", "terms_accepted": True},
    )
    assert bad.status_code == 422

    send_res = await test_client.post(
        "/v1/public/auth/whatsapp-otp/send",
        json={
            "mobile": "9876500011",
            "mode": "signup",
            "full_name": "Test Seller",
            "user_role": "OWNER",
            "terms_accepted": True,
        },
    )
    assert send_res.status_code == 200
    dev_otp = send_res.json()["dev_otp"]

    verify_res = await test_client.post(
        "/v1/public/auth/whatsapp-otp/verify",
        json={
            "mobile": "9876500011",
            "otp": dev_otp,
            "full_name": "Test Seller",
            "user_role": "OWNER",
            "terms_accepted": True,
        },
    )
    assert verify_res.status_code == 200
    user = verify_res.json()["user"]
    assert user["user_role"] == "OWNER"
    assert "500011" not in user["id"]
    assert "0011" not in user["id"]


@pytest.mark.asyncio
async def test_step1_and_step2_draft_saved_in_db_and_promoted_on_submit(
    test_client: AsyncClient,
    db_session: AsyncSession,
):
    # Step 1 Next -> creates draft (live_request_sent=0)
    s1 = await test_client.post(
        "/v1/public/properties/draft",
        json={
            "property_type": 2,
            "looking_type": 1,
            "looking_subcat_type": 3,
            "sub_category_label": "Plot",
            "owner_name": "Draft Seller",
            "owner_mobile": "9876543211",
            "city": "Alwar",
            "locality": "Tijara Road",
        },
    )
    assert s1.status_code == 200
    d1 = s1.json()
    assert d1["status"] == "draft"
    draft_id = d1["property_id"]

    row1 = (
        await db_session.execute(select(TblProperty).where(TblProperty.property_id == draft_id))
    ).scalar_one()
    assert row1.live_request_sent == 0
    assert row1.verified_status == 0

    # Step 2 Next -> updates same DB draft with area & unit
    s2 = await test_client.post(
        "/v1/public/properties/draft",
        json={
            "property_id": draft_id,
            "property_type": 2,
            "looking_type": 1,
            "looking_subcat_type": 3,
            "owner_mobile": "9876543211",
            "locality": "Tijara Road",
            "area": "150",
            "area_unit": 2,
            "road_width": "30",
            "boundary": 1,
        },
    )
    assert s2.status_code == 200
    assert s2.json()["property_id"] == draft_id

    # Step 3 Final Submit -> promotes same DB row to live_request_sent=1
    sub = await test_client.post(
        "/v1/public/properties/submit",
        json={
            "draft_property_id": draft_id,
            "property_type": 2,
            "looking_type": 1,
            "looking_subcat_type": 3,
            "owner_name": "Draft Seller",
            "owner_mobile": "9876543211",
            "city": "Alwar",
            "locality": "Tijara Road",
            "area": "150",
            "area_unit": 2,
            "expected_price": 4500000,
            "road_width": "30",
            "boundary": 1,
            "images": ["https://example.com/plot.jpg"],
        },
    )
    assert sub.status_code == 201
    assert sub.json()["property_id"] == draft_id

    await db_session.refresh(row1)
    assert row1.live_request_sent == 1
    assert row1.area == "150"
    assert row1.area_unit == 2
