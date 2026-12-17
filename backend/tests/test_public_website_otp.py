import pytest
from httpx import AsyncClient
from app.core.config import settings


@pytest.mark.asyncio
async def test_demo_test_otp_works_only_for_whitelisted_numbers_on_demo_host(
    test_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setenv("PUBLIC_WEBSITE_URL", "https://demo.propira.com")
    monkeypatch.setenv("DEMO_TEST_OTP_ENABLED", "true")
    monkeypatch.setenv("DEMO_TEST_OTP_NUMBERS", "9000000001,9000000002,9000000003,9000000004,9000000005")
    monkeypatch.setenv("DEMO_TEST_OTP_CODE", "123456")
    monkeypatch.delenv("WHATSAPP_CLOUD_TOKEN", raising=False)
    monkeypatch.delenv("WHATSAPP_PHONE_NUMBER_ID", raising=False)
    monkeypatch.delenv("DOUBLETICK_API_KEY", raising=False)
    monkeypatch.delenv("FAST2SMS_API_KEY", raising=False)
    monkeypatch.delenv("MSG91_AUTH_KEY", raising=False)

    # 1. Whitelisted test number succeeds on demo.propira.com
    send_res = await test_client.post(
        "/v1/public/auth/whatsapp-otp/send",
        json={"mobile": "9000000001", "mode": "signup", "full_name": "Naresh", "user_role": "OWNER"},
    )
    assert send_res.status_code == 200
    body = send_res.json()
    assert body["sent"] is True
    assert body["channel"] == "demo_test_otp"
    assert "dev_otp" not in body

    # Wrong OTP fails
    bad_verify = await test_client.post(
        "/v1/public/auth/whatsapp-otp/verify",
        json={"mobile": "9000000001", "otp": "999999", "full_name": "Naresh", "user_role": "OWNER"},
    )
    assert bad_verify.status_code == 400

    # Correct fixed test OTP succeeds and creates WebsiteUser
    ok_verify = await test_client.post(
        "/v1/public/auth/whatsapp-otp/verify",
        json={"mobile": "9000000001", "otp": "123456", "full_name": "Naresh", "user_role": "OWNER"},
    )
    assert ok_verify.status_code == 200
    vbody = ok_verify.json()
    assert vbody["authenticated"] is True
    assert vbody["token"].startswith("am_usr_")
    assert vbody["user"]["mobile"] == "9000000001"
    assert vbody["user"]["name"] == "Naresh"
    assert vbody["user"]["user_role"] == "OWNER"

    # 2. Non-whitelisted number is NOT allowed to use fixed demo OTP
    non_test_res = await test_client.post(
        "/v1/public/auth/whatsapp-otp/send",
        json={"mobile": "9876543219", "mode": "login"},
    )
    assert non_test_res.status_code == 503


@pytest.mark.asyncio
async def test_demo_test_otp_strictly_blocked_on_live_domain(
    test_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setenv("PUBLIC_WEBSITE_URL", "https://propira.com")
    monkeypatch.setenv("DEMO_TEST_OTP_ENABLED", "true")
    monkeypatch.setenv("DEMO_TEST_OTP_NUMBERS", "9000000001")
    monkeypatch.setenv("DEMO_TEST_OTP_CODE", "123456")
    monkeypatch.delenv("WHATSAPP_CLOUD_TOKEN", raising=False)
    monkeypatch.delenv("WHATSAPP_PHONE_NUMBER_ID", raising=False)
    monkeypatch.delenv("DOUBLETICK_API_KEY", raising=False)
    monkeypatch.delenv("FAST2SMS_API_KEY", raising=False)
    monkeypatch.delenv("MSG91_AUTH_KEY", raising=False)

    res = await test_client.post(
        "/v1/public/auth/whatsapp-otp/send",
        json={"mobile": "9000000001", "mode": "login"},
    )
    assert res.status_code == 503

    verify_res = await test_client.post(
        "/v1/public/auth/whatsapp-otp/verify",
        json={"mobile": "9000000001", "otp": "123456"},
    )
    assert verify_res.status_code == 400
