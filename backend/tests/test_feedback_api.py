"""Tests for 2-step 3-digit OTP Feedback flow and Read-Only Admin Feedback listing."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_feedback_2step_otp_and_admin_list(test_client: AsyncClient):
    # 1. Validation: invalid mobile (not 10 digits)
    bad_res = await test_client.post(
        "/v1/feedback/submit",
        json={
            "rating": "Awesome",
            "email": "user@example.com",
            "mobile": "12345",
            "message": "Great site!",
        },
    )
    assert bad_res.status_code == 422

    # 2. Submit feedback 1 -> verify=0, 3-digit OTP sent
    res1 = await test_client.post(
        "/v1/feedback/submit",
        json={
            "rating": "Good",
            "email": "first@example.com",
            "mobile": "9876543210",
            "message": "Initial feedback",
        },
    )
    assert res1.status_code == 200
    data1 = res1.json()
    assert data1["status"] == "otp_sent"
    assert len(data1["dev_otp"]) == 3
    fid1 = data1["feedback_id"]

    # 3. Unverified feedback must NOT appear in Admin list
    admin_before = await test_client.get("/v1/admin/feedback")
    assert admin_before.status_code == 200
    assert all(it["feedback_id"] != fid1 for it in admin_before.json()["items"])

    # 4. Wrong OTP -> Invalid OTP
    wrong_res = await test_client.post(
        "/v1/feedback/verify",
        json={"mobile": "9876543210", "otp": "000"},
    )
    assert wrong_res.status_code == 400
    assert wrong_res.json()["detail"] == "Invalid OTP"

    # 5. Correct OTP -> verify=1
    ok_res = await test_client.post(
        "/v1/feedback/verify",
        json={"mobile": "9876543210", "otp": data1["dev_otp"]},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["verified"] is True
    assert ok_res.json()["message"] == "Thank you for sharing your feedback with us."

    # 6. Duplicate mobile overwrites same feedback_id and resets verify=0
    res2 = await test_client.post(
        "/v1/feedback/submit",
        json={
            "rating": "Awesome",
            "email": "updated@example.com",
            "mobile": "9876543210",
            "message": "Updated feedback",
        },
    )
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["feedback_id"] == fid1

    admin_reset = await test_client.get("/v1/admin/feedback")
    assert all(it["feedback_id"] != fid1 for it in admin_reset.json()["items"])

    # 7. Re-verify updated OTP -> appears in Admin list with updated fields
    reverify = await test_client.post(
        "/v1/feedback/verify",
        json={"mobile": "9876543210", "otp": data2["dev_otp"]},
    )
    assert reverify.status_code == 200

    admin_after = await test_client.get("/v1/admin/feedback")
    assert admin_after.status_code == 200
    items = admin_after.json()["items"]
    matched = [it for it in items if it["feedback_id"] == fid1]
    assert len(matched) == 1
    assert matched[0]["rating"] == "Awesome"
    assert matched[0]["email_id"] == "updated@example.com"
    assert matched[0]["message"] == "Updated feedback"
