"""REST API endpoint tests for /v1/notifications device token and inbox routes."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from httpx import ASGITransport
from sqlalchemy import select

import app.db.base  # noqa: F401
from app.core.database import get_db
from app.core.rbac import get_current_employee
from app.main import app
from app.models.identity import Employee
from app.models.notifications import StaffDeviceToken, StaffNotification
from app.services.notifications.fcm_gateway import fcm_gateway
from tests.notif_test_utils import make_sqlite_async_session


class TestStaffNotificationsAPI(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.db = make_sqlite_async_session()
        self.emp1 = Employee(
            employee_id="EMP-API-01",
            name="Aarav Sharma",
            mobile="9829000101",
            is_active=True,
        )
        self.emp2 = Employee(
            employee_id="EMP-API-02",
            name="Priya Verma",
            mobile="9829000102",
            is_active=True,
        )
        self.db.add_all([self.emp1, self.emp2])
        await self.db.commit()
        await self.db.refresh(self.emp1)
        await self.db.refresh(self.emp2)

        self.current_actor: Employee = self.emp1

        async def _override_get_db():
            yield self.db

        async def _override_get_current_employee() -> Employee:
            return self.current_actor

        app.dependency_overrides[get_db] = _override_get_db
        app.dependency_overrides[get_current_employee] = _override_get_current_employee

        self.client = httpx.AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
        )

    async def asyncTearDown(self) -> None:
        await self.client.aclose()
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(get_current_employee, None)
        await self.db.close()
        self.db.engine.dispose()

    async def test_register_and_unregister_token_lifecycle(self) -> None:
        with patch.object(fcm_gateway, "is_configured", return_value=True):
            reg_res = await self.client.post(
                "/v1/notifications/register-token",
                json={
                    "fcm_token": "fcm-tok-lifecycle-001",
                    "platform": "android",
                    "device_name": "Pixel 8 Pro",
                    "app_version": "1.0.0",
                },
            )
        self.assertEqual(reg_res.status_code, 200)
        reg_body = reg_res.json()
        self.assertTrue(reg_body["success"])
        self.assertIsInstance(reg_body["token_id"], int)
        self.assertTrue(reg_body["fcm_configured"])

        tok_row = await self.db.scalar(
            select(StaffDeviceToken).where(
                StaffDeviceToken.fcm_token == "fcm-tok-lifecycle-001"
            )
        )
        self.assertIsNotNone(tok_row)
        assert tok_row is not None
        self.assertEqual(tok_row.employee_id, self.emp1.employee_id)
        self.assertEqual(tok_row.platform, "android")
        self.assertEqual(tok_row.device_name, "Pixel 8 Pro")
        self.assertEqual(tok_row.app_version, "1.0.0")
        self.assertTrue(tok_row.is_active)

        # Unregistering from a different employee must NOT deactivate emp1's token
        self.current_actor = self.emp2
        other_unreg = await self.client.post(
            "/v1/notifications/unregister-token",
            json={"fcm_token": "fcm-tok-lifecycle-001"},
        )
        self.assertEqual(other_unreg.status_code, 200)
        self.assertEqual(other_unreg.json(), {"success": True})
        await self.db.refresh(tok_row)
        self.assertTrue(tok_row.is_active)

        # Unregistering as emp1 deactivates the token
        self.current_actor = self.emp1
        unreg_res = await self.client.post(
            "/v1/notifications/unregister-token",
            json={"fcm_token": "fcm-tok-lifecycle-001"},
        )
        self.assertEqual(unreg_res.status_code, 200)
        self.assertEqual(unreg_res.json(), {"success": True})

        await self.db.refresh(tok_row)
        self.assertFalse(tok_row.is_active)

    async def test_register_token_reassigns_shared_device_to_new_employee(self) -> None:
        shared_token = "fcm-shared-device-token-999"
        old_seen = datetime.now(timezone.utc) - timedelta(hours=3)

        existing = StaffDeviceToken(
            employee_id=self.emp1.employee_id,
            fcm_token=shared_token,
            platform="android",
            device_name="Samsung Galaxy S23",
            app_version="0.9.0",
            is_active=False,
            last_seen_at=old_seen,
            created_at=old_seen,
            updated_at=old_seen,
        )
        self.db.add(existing)
        await self.db.commit()
        await self.db.refresh(existing)

        # Second employee logs into the same physical device and registers the same FCM token
        self.current_actor = self.emp2
        with patch.object(fcm_gateway, "is_configured", return_value=False):
            res = await self.client.post(
                "/v1/notifications/register-token",
                json={
                    "fcm_token": shared_token,
                    "platform": "android",
                    "device_name": "Samsung Galaxy S23",
                    "app_version": "1.0.0",
                },
            )

        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["token_id"], existing.id)
        self.assertFalse(data["fcm_configured"])

        all_rows = (
            await self.db.scalars(
                select(StaffDeviceToken).where(StaffDeviceToken.fcm_token == shared_token)
            )
        ).all()
        self.assertEqual(len(all_rows), 1)
        reassigned = all_rows[0]
        self.assertEqual(reassigned.employee_id, self.emp2.employee_id)
        self.assertTrue(reassigned.is_active)
        self.assertEqual(reassigned.app_version, "1.0.0")
        reassigned_seen = (
            reassigned.last_seen_at.replace(tzinfo=timezone.utc)
            if reassigned.last_seen_at.tzinfo is None
            else reassigned.last_seen_at
        )
        self.assertGreater(reassigned_seen, old_seen)

    async def test_list_notifications_filters_unread_and_category(self) -> None:
        base_time = datetime.now(timezone.utc) - timedelta(minutes=10)
        n1 = StaffNotification(
            employee_id=self.emp1.employee_id,
            category="PROPERTY",
            event_type="PROPERTY_ASSIGNED",
            title="Property OP-2027-00001 assigned",
            body="3BHK in Vaishali Nagar",
            target_screen="PropertyForm",
            target_id="101",
            payload_json={"propertyId": 101, "mode": "edit"},
            is_read=True,
            read_at=base_time + timedelta(minutes=1),
            push_sent=True,
            created_at=base_time,
        )
        n2 = StaffNotification(
            employee_id=self.emp1.employee_id,
            category="LEAD",
            event_type="LEAD_ASSIGNED",
            title="New Lead OB-2027-00010",
            body="Buyer enquiry for Mansarovar",
            target_screen="LeadDetail",
            target_id="OB-2027-00010",
            payload_json={"leadId": "OB-2027-00010"},
            is_read=False,
            push_sent=True,
            created_at=base_time + timedelta(minutes=2),
        )
        n3 = StaffNotification(
            employee_id=self.emp1.employee_id,
            category="PROPERTY",
            event_type="PROPERTY_STATUS_CHANGED",
            title="Property OP-2027-00002 approved",
            body="Listing is now live",
            target_screen="PropertyForm",
            target_id="102",
            payload_json=None,
            is_read=False,
            push_sent=False,
            created_at=base_time + timedelta(minutes=4),
        )
        other_emp_notif = StaffNotification(
            employee_id=self.emp2.employee_id,
            category="LEAD",
            event_type="LEAD_ASSIGNED",
            title="Other employee lead",
            body="Must never appear in emp1 inbox",
            target_screen="LeadDetail",
            target_id="OB-2027-99999",
            is_read=False,
            created_at=base_time + timedelta(minutes=5),
        )
        self.db.add_all([n1, n2, n3, other_emp_notif])
        await self.db.commit()

        # 1. Unfiltered list for emp1: ordered created_at DESC, excludes emp2
        all_res = await self.client.get("/v1/notifications")
        self.assertEqual(all_res.status_code, 200)
        all_data = all_res.json()
        self.assertEqual(all_data["total"], 3)
        self.assertEqual(all_data["unread_count"], 2)
        self.assertEqual([item["title"] for item in all_data["items"]], [n3.title, n2.title, n1.title])
        # Verify serialized schema keys including payload fallback from None -> {}
        self.assertEqual(all_data["items"][0]["payload"], {})
        self.assertEqual(all_data["items"][1]["payload"], {"leadId": "OB-2027-00010"})
        expected_keys = {
            "id",
            "employee_id",
            "category",
            "event_type",
            "title",
            "body",
            "target_screen",
            "target_id",
            "payload",
            "is_read",
            "read_at",
            "push_sent",
            "created_at",
        }
        self.assertEqual(set(all_data["items"][0].keys()), expected_keys)

        # 2. unread_only=true
        unread_res = await self.client.get("/v1/notifications?unread_only=true")
        self.assertEqual(unread_res.status_code, 200)
        unread_data = unread_res.json()
        self.assertEqual(unread_data["total"], 2)
        self.assertEqual(unread_data["unread_count"], 2)
        self.assertEqual([item["title"] for item in unread_data["items"]], [n3.title, n2.title])

        # 3. category=PROPERTY + pagination
        cat_res = await self.client.get("/v1/notifications?category=PROPERTY&limit=1&offset=0")
        self.assertEqual(cat_res.status_code, 200)
        cat_data = cat_res.json()
        self.assertEqual(cat_data["total"], 2)
        self.assertEqual(cat_data["unread_count"], 2)
        self.assertEqual(len(cat_data["items"]), 1)
        self.assertEqual(cat_data["items"][0]["title"], n3.title)

        # 4. Lightweight unread-count badge endpoint
        badge_res = await self.client.get("/v1/notifications/unread-count")
        self.assertEqual(badge_res.status_code, 200)
        self.assertEqual(badge_res.json(), {"unread_count": 2})

    async def test_mark_read_rejects_other_employees_notification(self) -> None:
        emp1_notif = StaffNotification(
            employee_id=self.emp1.employee_id,
            category="LEAD",
            event_type="LEAD_ASSIGNED",
            title="Emp1 own lead",
            body="Assigned to emp1",
            target_screen="LeadDetail",
            target_id="OB-2027-001",
            is_read=False,
        )
        emp2_notif = StaffNotification(
            employee_id=self.emp2.employee_id,
            category="LEAD",
            event_type="LEAD_ASSIGNED",
            title="Emp2 private lead",
            body="Assigned to emp2",
            target_screen="LeadDetail",
            target_id="OB-2027-002",
            is_read=False,
        )
        self.db.add_all([emp1_notif, emp2_notif])
        await self.db.commit()
        await self.db.refresh(emp1_notif)
        await self.db.refresh(emp2_notif)

        # emp1 trying to mark emp2's notification as read MUST return 404
        forbidden_res = await self.client.post(f"/v1/notifications/{emp2_notif.id}/read")
        self.assertEqual(forbidden_res.status_code, 404)

        await self.db.refresh(emp2_notif)
        self.assertFalse(emp2_notif.is_read)
        self.assertIsNone(emp2_notif.read_at)

        # emp1 marking their own notification succeeds and updates unread_count
        ok_res = await self.client.post(f"/v1/notifications/{emp1_notif.id}/read")
        self.assertEqual(ok_res.status_code, 200)
        self.assertEqual(ok_res.json(), {"success": True, "unread_count": 0})

        await self.db.refresh(emp1_notif)
        self.assertTrue(emp1_notif.is_read)
        self.assertIsNotNone(emp1_notif.read_at)

    async def test_mark_all_read_zeros_unread_count(self) -> None:
        self.db.add_all(
            [
                StaffNotification(
                    employee_id=self.emp1.employee_id,
                    category="LEAD",
                    event_type="LEAD_ASSIGNED",
                    title="Unread 1",
                    body="Body 1",
                    is_read=False,
                ),
                StaffNotification(
                    employee_id=self.emp1.employee_id,
                    category="OPPORTUNITY",
                    event_type="OPPORTUNITY_ASSIGNED",
                    title="Unread 2",
                    body="Body 2",
                    is_read=False,
                ),
                StaffNotification(
                    employee_id=self.emp1.employee_id,
                    category="SYSTEM",
                    event_type="TEST_PUSH",
                    title="Already read",
                    body="Body 3",
                    is_read=True,
                    read_at=datetime.now(timezone.utc),
                ),
                StaffNotification(
                    employee_id=self.emp2.employee_id,
                    category="LEAD",
                    event_type="LEAD_ASSIGNED",
                    title="Emp2 unread stays unread",
                    body="Body 4",
                    is_read=False,
                ),
            ]
        )
        await self.db.commit()

        res = await self.client.post("/v1/notifications/read-all")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            res.json(),
            {"success": True, "marked_count": 2, "unread_count": 0},
        )

        badge_res = await self.client.get("/v1/notifications/unread-count")
        self.assertEqual(badge_res.status_code, 200)
        self.assertEqual(badge_res.json(), {"unread_count": 0})

        # Verify emp2's unread notification was untouched
        self.current_actor = self.emp2
        emp2_badge = await self.client.get("/v1/notifications/unread-count")
        self.assertEqual(emp2_badge.status_code, 200)
        self.assertEqual(emp2_badge.json(), {"unread_count": 1})

    async def test_send_self_test_notification_creates_inbox_item(self) -> None:
        self.db.add(
            StaffDeviceToken(
                employee_id=self.emp1.employee_id,
                fcm_token="fcm-self-test-tok",
                platform="android",
                is_active=True,
            )
        )
        await self.db.commit()

        with (
            patch.object(fcm_gateway, "is_configured", return_value=True),
            patch.object(
                fcm_gateway,
                "send_to_tokens",
                new=AsyncMock(
                    return_value={
                        "sent": 1,
                        "failed": 0,
                        "skipped": False,
                        "unregistered_tokens": [],
                    }
                ),
            ) as mock_send,
        ):
            res = await self.client.post("/v1/notifications/test")

        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["success"])
        self.assertIsInstance(body["notification_id"], int)
        self.assertTrue(body["fcm_configured"])
        mock_send.assert_awaited_once()

        saved = await self.db.get(StaffNotification, body["notification_id"])
        self.assertIsNotNone(saved)
        assert saved is not None
        self.assertEqual(saved.employee_id, self.emp1.employee_id)
        self.assertEqual(saved.category, "SYSTEM")
        self.assertEqual(saved.event_type, "TEST_PUSH")
        self.assertFalse(saved.is_read)
        self.assertTrue(saved.push_sent)

    async def test_endpoints_require_authentication_when_unauthenticated(self) -> None:
        app.dependency_overrides.pop(get_current_employee, None)
        res = await self.client.get("/v1/notifications/unread-count")
        self.assertEqual(res.status_code, 401)


if __name__ == "__main__":
    unittest.main()
