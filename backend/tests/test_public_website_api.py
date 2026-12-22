from datetime import datetime, timedelta, timezone
import pytest
from app.models.properties import TblProperty


@pytest.mark.asyncio
async def test_public_properties_filters_live_only_and_strips_pii(test_client, db_session):
    now = datetime.now(timezone.utc)
    live_prop = TblProperty(
        propertyid_no="PR-PUB-001",
        slug="3-bhk-villa-scheme-3-alwar",
        property_type=2,
        looking_type=1,
        looking_subcat_type=2,
        project_name="Alwar Greens Villa",
        location="Scheme No. 3, Alwar",
        sublocality_address="Scheme No. 3",
        nearby_area="Alwar",
        noof_bhk=3,
        baathroom=3,
        area="1650",
        area_unit=1,
        expected_price=6500000.00,
        price_negociable=1,
        possession_status=1,
        is_exclusive=1,
        verified_status=1,
        is_active=1,
        sold_status=0,
        recyclebin_status=0,
        source_owner_name="Secret Owner",
        source_owner_mobile="9829099999",
        source_owner_email="secret@example.com",
        expiarydate=now + timedelta(days=30),
    )
    unverified_prop = TblProperty(
        propertyid_no="PR-PUB-002",
        slug="unverified-plot",
        property_type=2,
        looking_type=1,
        looking_subcat_type=3,
        project_name="Unverified Plot",
        location="Tapukara",
        expected_price=1500000.00,
        verified_status=0,
        is_active=1,
        sold_status=0,
        recyclebin_status=0,
    )
    sold_prop = TblProperty(
        propertyid_no="PR-PUB-003",
        slug="sold-flat",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        project_name="Sold Flat",
        location="Mannaka",
        expected_price=2500000.00,
        verified_status=1,
        is_active=1,
        sold_status=1,
        recyclebin_status=0,
    )
    expired_prop = TblProperty(
        propertyid_no="PR-PUB-004",
        slug="expired-flat",
        property_type=1,
        looking_type=1,
        looking_subcat_type=1,
        project_name="Expired Rental",
        location="RIICO",
        expected_price=18000.00,
        verified_status=1,
        is_active=1,
        sold_status=0,
        recyclebin_status=0,
        expiarydate=now - timedelta(days=1),
    )
    db_session.add_all([live_prop, unverified_prop, sold_prop, expired_prop])
    await db_session.commit()

    resp = await test_client.get("/v1/public/properties")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert item["propertyid_no"] == "PR-PUB-001"
    assert item["project_name"] == "Alwar Greens Villa"
    assert "source_owner_mobile" not in item
    assert "source_owner_email" not in item
    assert "source_owner_name" not in item
    assert "assigned_user_id" not in item

    # Filter by property_type & search
    resp_search = await test_client.get("/v1/public/properties?property_type=2&search=Scheme")
    assert resp_search.status_code == 200
    assert resp_search.json()["total"] == 1

    resp_miss = await test_client.get("/v1/public/properties?property_type=1")
    assert resp_miss.status_code == 200
    assert resp_miss.json()["total"] == 0


@pytest.mark.asyncio
async def test_public_property_detail_by_slug_or_id_and_404_on_unverified(test_client, db_session):
    live_prop = TblProperty(
        propertyid_no="PR-PUB-010",
        slug="mannaka-heights-2bhk",
        property_type=1,
        looking_type=1,
        looking_subcat_type=1,
        project_name="Mannaka Heights",
        location="Mannaka, Alwar",
        noof_bhk=2,
        baathroom=2,
        area="1100",
        area_unit=1,
        expected_price=18000.00,
        verified_status=1,
        is_active=1,
        sold_status=0,
        recyclebin_status=0,
        source_owner_mobile="9999988888",
    )
    hidden_prop = TblProperty(
        propertyid_no="PR-PUB-011",
        slug="hidden-recycle-prop",
        property_type=2,
        looking_type=1,
        looking_subcat_type=1,
        project_name="Hidden Prop",
        location="Alwar",
        expected_price=3000000.00,
        verified_status=1,
        is_active=1,
        sold_status=0,
        recyclebin_status=1,
    )
    db_session.add_all([live_prop, hidden_prop])
    await db_session.commit()

    by_slug = await test_client.get("/v1/public/properties/mannaka-heights-2bhk")
    assert by_slug.status_code == 200
    detail = by_slug.json()
    assert detail["propertyid_no"] == "PR-PUB-010"
    assert "source_owner_mobile" not in detail

    by_code = await test_client.get("/v1/public/properties/PR-PUB-010")
    assert by_code.status_code == 200

    hidden = await test_client.get("/v1/public/properties/hidden-recycle-prop")
    assert hidden.status_code == 404


@pytest.mark.asyncio
async def test_whatsapp_otp_send_and_verify_flow(test_client):
    send_res = await test_client.post(
        "/v1/public/auth/whatsapp-otp/send",
        json={"mobile": "9829012345", "mode": "login", "full_name": "Rohit Alwar"},
    )
    assert send_res.status_code == 200
    send_data = send_res.json()
    assert send_data["sent"] is True
    assert send_data["mobile"] == "9829012345"
    otp = send_data["dev_otp"]

    bad_verify = await test_client.post(
        "/v1/public/auth/whatsapp-otp/verify",
        json={"mobile": "9829012345", "otp": "000000"},
    )
    assert bad_verify.status_code == 400

    good_verify = await test_client.post(
        "/v1/public/auth/whatsapp-otp/verify",
        json={"mobile": "9829012345", "otp": otp},
    )
    assert good_verify.status_code == 200
    vdata = good_verify.json()
    assert vdata["authenticated"] is True
    assert vdata["user"]["name"] == "Rohit Alwar"
    assert vdata["user"]["whatsapp_verified"] is True


def _make_website_auth_headers(mobile: str, uid: str = "USR-TEST01") -> dict:
    from datetime import datetime, timezone
    from app.api.v1.endpoints.public_website import _sign_website_token

    tok = _sign_website_token(
        {
            "uid": uid,
            "mobile": mobile if mobile.startswith("+91") else f"+91{mobile[-10:]}",
            "exp": int(datetime.now(timezone.utc).timestamp()) + 3600,
        }
    )
    return {"Authorization": f"Bearer {tok}"}


@pytest.mark.asyncio
async def test_public_property_submit_requires_otp_token_and_ignores_spoofed_mobile(test_client, db_session):
    from sqlalchemy import select
    from app.models.properties import TblProperty

    # 1. No Authorization header -> 401 Unauthorized
    unauth = await test_client.post(
        "/v1/public/properties/submit",
        json={
            "property_type": 3,
            "owner_name": "Unauth Attacker",
            "owner_mobile": "9999900000",
            "locality": "Alwar",
            "expected_price": 6000,
        },
    )
    assert unauth.status_code == 401

    # 2. Valid token for 9829055566 with spoofed owner_mobile=9999900000 -> saves token mobile
    headers = _make_website_auth_headers("9829055566", uid="USR-VERIFIED1")
    ok = await test_client.post(
        "/v1/public/properties/submit",
        headers=headers,
        json={
            "property_type": 3,
            "owner_name": "Verified Owner",
            "owner_mobile": "9999900000",
            "locality": "Scheme No. 2",
            "pg_name": "Verified Token PG",
            "expected_price": 7000,
            "images": ["/uploads/pg.webp"],
        },
    )
    assert ok.status_code == 201
    prop_id = ok.json()["property_id"]
    prop = (
        await db_session.execute(select(TblProperty).where(TblProperty.property_id == prop_id))
    ).scalar_one()
    assert prop.source_owner_mobile.endswith("9829055566")
    assert not prop.source_owner_mobile.endswith("9999900000")


@pytest.mark.asyncio
async def test_public_property_submit_sale_and_pg(test_client):
    sale_res = await test_client.post(
        "/v1/public/properties/submit",
        headers=_make_website_auth_headers("9829011122", uid="USR-SALE01"),
        json={
            "property_type": 2,
            "looking_type": 1,
            "looking_subcat_type": 1,
            "sub_category_label": "Apartment",
            "is_exclusive": True,
            "whatsapp_opt_in": True,
            "owner_name": "Ramesh Alwar",
            "owner_mobile": "9829011122",
            "locality": "Scheme No. 3",
            "noof_bhk": 3,
            "baathroom": 2,
            "area": "1450",
            "expected_price": 5500000,
            "images": ["/uploads/sample.webp"],
        },
    )
    assert sale_res.status_code == 201
    assert sale_res.json()["submitted"] is True
    assert sale_res.json()["propertyid_no"].startswith("OP-")

    pg_res = await test_client.post(
        "/v1/public/properties/submit",
        headers=_make_website_auth_headers("9829033344", uid="USR-PG01"),
        json={
            "property_type": 3,
            "owner_name": "Suresh PG",
            "owner_mobile": "9829033344",
            "locality": "Tapukara",
            "pg_name": "Suresh Residency PG",
            "pg_gender": 1,
            "pg_room_type": 2,
            "pg_food_option": 1,
            "expected_price": 7500,
            "images": ["/uploads/pg.webp"],
        },
    )
    assert pg_res.status_code == 201
    assert pg_res.json()["property_type"] == 3
    # Verify sequential unique OP-YYYY-NNNNN codes (not random 5-digit)
    sale_code = sale_res.json()["propertyid_no"]
    pg_code = pg_res.json()["propertyid_no"]
    assert sale_code != pg_code
    assert int(pg_code.split("-")[-1]) == int(sale_code.split("-")[-1]) + 1


@pytest.mark.asyncio
async def test_public_property_number_visibility_free_paid_hidden(test_client, db_session):
    from sqlalchemy import select
    from app.models.properties import TblProperty
    from app.models.settings import SystemSetting

    # Submit a Rent property (type=1) and a Sale property (type=2), mark both live+verified
    rent_res = await test_client.post(
        "/v1/public/properties/submit",
        headers=_make_website_auth_headers("9829088811", uid="USR-NUM1"),
        json={
            "property_type": 1,
            "owner_name": "Rent Owner",
            "locality": "Scheme No. 2",
            "area": "900",
            "expected_price": 12000,
            "images": ["/uploads/rent.webp"],
        },
    )
    sale_res = await test_client.post(
        "/v1/public/properties/submit",
        headers=_make_website_auth_headers("9829088822", uid="USR-NUM2"),
        json={
            "property_type": 2,
            "owner_name": "Sale Owner",
            "locality": "Tijara Road",
            "area": "1500",
            "expected_price": 5000000,
            "images": ["/uploads/sale.webp"],
        },
    )
    assert rent_res.status_code == 201 and sale_res.status_code == 201

    rent_prop = (
        await db_session.execute(select(TblProperty).where(TblProperty.property_id == rent_res.json()["property_id"]))
    ).scalar_one()
    sale_prop = (
        await db_session.execute(select(TblProperty).where(TblProperty.property_id == sale_res.json()["property_id"]))
    ).scalar_one()
    rent_prop.verified_status = 1
    rent_prop.is_active = 1
    sale_prop.verified_status = 1
    sale_prop.is_active = 1
    await db_session.commit()

    # Default policy: Rent/PG = FREE, Sale = HIDDEN
    r_detail = (await test_client.get(f"/v1/public/properties/{rent_prop.slug}")).json()
    s_detail = (await test_client.get(f"/v1/public/properties/{sale_prop.slug}")).json()
    assert r_detail["owner_phone_visibility"] == "FREE"
    assert r_detail["owner_phone"] == "+91 98290 88811"
    assert s_detail["owner_phone_visibility"] == "HIDDEN"
    assert s_detail["owner_phone"] is None

    # Switch CRM setting: Rent/PG = PAID, Sale = FREE
    setting = SystemSetting(
        key="number_policy",
        value={
            "rent_pg_phone_visibility": "PAID",
            "sale_phone_visibility": "FREE",
            "facilities_phone_visibility": "HIDDEN",
        },
        data_type="JSON",
        category="OWNER_POLICY",
        description="test",
    )
    db_session.add(setting)
    await db_session.commit()

    r_paid = (await test_client.get(f"/v1/public/properties/{rent_prop.slug}")).json()
    s_free = (await test_client.get(f"/v1/public/properties/{sale_prop.slug}")).json()
    fac = (await test_client.get("/v1/public/facilities")).json()
    assert r_paid["owner_phone_visibility"] == "PAID"
    assert r_paid["owner_phone"] is None
    assert r_paid["owner_phone_masked"] is not None
    assert s_free["owner_phone_visibility"] == "FREE"
    assert s_free["owner_phone"] == "+91 98290 88822"
    assert fac["phone_visibility"] == "HIDDEN"


@pytest.mark.asyncio
async def test_public_upload_property_image_converts_real_png_to_webp(test_client):
    import io
    from PIL import Image

    buf = io.BytesIO()
    # Create a noisy 1200x900 RGB image > 10KB so Pillow optimizes it to WebP
    img = Image.effect_noise((1200, 900), 60).convert("RGB")
    img.save(buf, format="PNG")
    raw = buf.getvalue()
    assert len(raw) >= 10 * 1024

    files = {"file": ("villa_front.png", raw, "image/png")}
    resp = await test_client.post("/v1/public/properties/upload-image", files=files)
    assert resp.status_code == 201
    data = resp.json()
    assert data["format"] == "webp"
    assert data["url"].endswith(".webp")
    assert data["size"] < len(raw)


@pytest.mark.asyncio
async def test_my_properties_returns_submitted_listings_across_sessions(test_client):
    res = await test_client.get("/v1/public/my-properties?mobile=9829011122")
    assert res.status_code == 200
    # Ensure endpoint returns clean structure even when empty or populated
    assert "items" in res.json()

    await test_client.post(
        "/v1/public/properties/submit",
        headers=_make_website_auth_headers("9829077788", uid="USR-SESS01"),
        json={
            "property_type": 3,
            "owner_name": "Session Test Owner",
            "owner_mobile": "9829077788",
            "locality": "RIICO, Alwar",
            "pg_name": "Session Persist PG",
            "expected_price": 8000,
            "images": ["/uploads/pg.webp"],
        },
    )
    fetched = await test_client.get("/v1/public/my-properties?mobile=9829077788")
    assert fetched.status_code == 200
    body = fetched.json()
    assert body["total"] >= 1
    assert any(it["project_name"] == "Session Persist PG" for it in body["items"])

