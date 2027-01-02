"""Unit tests for staff push notification schema, migration 0061, and Firebase config."""

from __future__ import annotations

import importlib
import unittest

from sqlalchemy import select

import app.db.base  # noqa: F401
from app.core.config import settings
from app.core.database import Base
from app.db.migrations.runner import MIGRATION_STEPS
from app.models.identity import Employee
from app.models.notifications import StaffDeviceToken, StaffNotification
from tests.notif_test_utils import make_sqlite_async_session


class TestNotificationSchemaAndConfig(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.db = make_sqlite_async_session()

    async def asyncTearDown(self) -> None:
        await self.db.close()
        self.db.engine.dispose()

    def test_firebase_settings_defaults_present(self) -> None:
        self.assertEqual(settings.FIREBASE_PROJECT_ID, "propira-c11ef")
        self.assertTrue(hasattr(settings, "FIREBASE_SERVICE_ACCOUNT_PATH"))
        self.assertTrue(hasattr(settings, "FIREBASE_SERVICE_ACCOUNT_JSON"))
        self.assertIsInstance(settings.FIREBASE_SERVICE_ACCOUNT_PATH, str)
        self.assertIsInstance(settings.FIREBASE_SERVICE_ACCOUNT_JSON, str)

    def test_metadata_tables_and_migration_0061_registered(self) -> None:
        self.assertIn("staff_device_tokens", Base.metadata.tables)
        self.assertIn("staff_notifications", Base.metadata.tables)

        self.assertEqual(
            MIGRATION_STEPS[-1],
            "app.db.migrations.0061_staff_push_notifications",
        )
        migration_mod = importlib.import_module("app.db.migrations.0061_staff_push_notifications")
        self.assertFalse(getattr(migration_mod, "requires_session", True))
        self.assertTrue(callable(getattr(migration_mod, "upgrade", None)))

        token_cols = set(Base.metadata.tables["staff_device_tokens"].columns.keys())
        self.assertTrue(
            {
                "id",
                "employee_id",
                "fcm_token",
                "platform",
                "device_name",
                "app_version",
                "is_active",
                "last_seen_at",
                "created_at",
                "updated_at",
            }.issubset(token_cols)
        )

        notif_cols = set(Base.metadata.tables["staff_notifications"].columns.keys())
        self.assertTrue(
            {
                "id",
                "employee_id",
                "category",
                "event_type",
                "title",
                "body",
                "target_screen",
                "target_id",
                "payload_json",
                "dedup_key",
                "is_read",
                "read_at",
                "push_sent",
                "created_at",
            }.issubset(notif_cols)
        )

    async def test_persist_employee_device_token_and_notification_defaults(self) -> None:
        emp = Employee(
            employee_id="EMP-T1",
            name="Test Sales Executive",
            mobile="9829011122",
            is_active=True,
        )
        self.db.add(emp)
        await self.db.flush()

        device_token = StaffDeviceToken(
            employee_id="EMP-T1",
            fcm_token="fcm_test_token_propira_001",
            device_name="Pixel 8 Pro",
            app_version="1.0.0",
        )
        notification = StaffNotification(
            employee_id="EMP-T1",
            category="PROPERTY",
            event_type="PROPERTY_ASSIGNED",
            title="New Property Assigned",
            body="Property OP-2027-00124 in Vaishali Nagar assigned to you.",
            target_screen="PropertyForm",
            target_id="124",
            payload_json={"propertyId": 124, "mode": "edit", "channelId": "propira_assignments"},
            dedup_key="prop_assign:124:EMP-T1",
        )
        self.db.add(device_token)
        self.db.add(notification)
        await self.db.commit()

        saved_token = await self.db.scalar(
            select(StaffDeviceToken).where(StaffDeviceToken.employee_id == "EMP-T1")
        )
        self.assertIsNotNone(saved_token)
        self.assertEqual(saved_token.fcm_token, "fcm_test_token_propira_001")
        self.assertEqual(saved_token.platform, "android")
        self.assertEqual(saved_token.device_name, "Pixel 8 Pro")
        self.assertEqual(saved_token.app_version, "1.0.0")
        self.assertTrue(saved_token.is_active)
        self.assertIsNotNone(saved_token.last_seen_at)
        self.assertIsNotNone(saved_token.created_at)
        self.assertIsNotNone(saved_token.updated_at)

        saved_notif = await self.db.scalar(
            select(StaffNotification).where(StaffNotification.employee_id == "EMP-T1")
        )
        self.assertIsNotNone(saved_notif)
        self.assertEqual(saved_notif.category, "PROPERTY")
        self.assertEqual(saved_notif.event_type, "PROPERTY_ASSIGNED")
        self.assertEqual(saved_notif.target_screen, "PropertyForm")
        self.assertEqual(saved_notif.target_id, "124")
        self.assertEqual(
            saved_notif.payload_json,
            {"propertyId": 124, "mode": "edit", "channelId": "propira_assignments"},
        )
        self.assertEqual(saved_notif.dedup_key, "prop_assign:124:EMP-T1")
        self.assertFalse(saved_notif.is_read)
        self.assertIsNone(saved_notif.read_at)
        self.assertFalse(saved_notif.push_sent)
        self.assertIsNotNone(saved_notif.created_at)

        # Verify nested savepoint rollback support in make_sqlite_async_session()
        try:
            async with self.db.begin_nested():
                self.db.add(
                    StaffDeviceToken(
                        employee_id="EMP-T1",
                        fcm_token="fcm_test_token_propira_001",  # duplicate unique token
                    )
                )
                await self.db.flush()
        except Exception:
            pass

        tokens = (await self.db.scalars(select(StaffDeviceToken))).all()
        self.assertEqual(len(tokens), 1)

    async def test_migration_0061_upgrade_creates_tables_idempotently(self) -> None:
        from sqlalchemy import create_engine, inspect

        migration_mod = importlib.import_module("app.db.migrations.0061_staff_push_notifications")
        raw_engine = create_engine("sqlite:///:memory:")
        try:
            Base.metadata.create_all(raw_engine, tables=[Employee.__table__], checkfirst=True)

            class _FakeAsyncConn:
                def __init__(self, sync_conn):
                    self._sync_conn = sync_conn

                async def run_sync(self, fn):
                    return fn(self._sync_conn)

            class _FakeBeginCtx:
                def __init__(self, sync_engine):
                    self._sync_engine = sync_engine
                    self._ctx = None

                async def __aenter__(self):
                    self._ctx = self._sync_engine.begin()
                    return _FakeAsyncConn(self._ctx.__enter__())

                async def __aexit__(self, exc_type, exc_val, exc_tb):
                    return self._ctx.__exit__(exc_type, exc_val, exc_tb)

            class _FakeAsyncEngine:
                def __init__(self, sync_engine):
                    self._sync_engine = sync_engine

                def begin(self):
                    return _FakeBeginCtx(self._sync_engine)

            fake_engine = _FakeAsyncEngine(raw_engine)
            await migration_mod.upgrade(fake_engine)
            await migration_mod.upgrade(fake_engine)  # second run verifies checkfirst=True idempotency

            inspector = inspect(raw_engine)
            table_names = set(inspector.get_table_names())
            self.assertIn("staff_device_tokens", table_names)
            self.assertIn("staff_notifications", table_names)
        finally:
            raw_engine.dispose()


def _generate_test_service_account(project_id: str = "propira-c11ef") -> tuple[dict, str]:
    """Generate an ephemeral 2048-bit RSA keypair and service-account dict for unit tests."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    public_pem = (
        private_key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode("utf-8")
    )
    sa_info = {
        "type": "service_account",
        "project_id": project_id,
        "private_key_id": "testkey123",
        "private_key": private_pem,
        "client_email": f"firebase-adminsdk-test@{project_id}.iam.gserviceaccount.com",
        "token_uri": "https://oauth2.googleapis.com/token",
    }
    return sa_info, public_pem


class TestFCMGateway(unittest.IsolatedAsyncioTestCase):
    def test_fcm_gateway_unconfigured_skips_cleanly(self) -> None:
        import asyncio
        from unittest.mock import patch
        from app.services.notifications.fcm_gateway import FCMGateway, fcm_gateway

        with patch.object(settings, "FIREBASE_SERVICE_ACCOUNT_PATH", ""), patch.object(
            settings, "FIREBASE_SERVICE_ACCOUNT_JSON", ""
        ):
            fcm_gateway.reload_credentials()
            self.assertFalse(fcm_gateway.is_configured())
            res = asyncio.run(fcm_gateway.send_to_tokens(["tok1"], "T", "B"))
            self.assertEqual(
                res,
                {
                    "sent": 0,
                    "failed": 0,
                    "skipped": True,
                    "unregistered_tokens": [],
                },
            )

            gw = FCMGateway(service_account_path="", service_account_json="")
            self.assertFalse(gw.is_configured())

    async def test_fcm_gateway_stringifies_data_and_omits_click_action(self) -> None:
        import base64
        import json
        import os
        import tempfile
        from unittest.mock import patch
        import httpx
        import jwt

        from app.services.notifications.fcm_gateway import FCMGateway

        sa_info, public_pem = _generate_test_service_account("propira-c11ef")

        # Verify base64 JSON and file path credential loaders both work cleanly
        b64_sa = base64.b64encode(json.dumps(sa_info).encode("utf-8")).decode("utf-8")
        gw_b64 = FCMGateway(service_account_json=b64_sa)
        self.assertTrue(gw_b64.is_configured())

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tmp:
            json.dump(sa_info, tmp)
            tmp_path = tmp.name
        try:
            gw_file = FCMGateway(service_account_path=tmp_path)
            self.assertTrue(gw_file.is_configured())
        finally:
            os.unlink(tmp_path)

        oauth_calls: list[dict] = []
        fcm_calls: list[dict] = []

        class _FakeAsyncClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc_val, exc_tb):
                return False

            async def post(self, url: str, *, data=None, json=None, headers=None, **kwargs):
                if url == "https://oauth2.googleapis.com/token":
                    oauth_calls.append({"url": url, "data": data})
                    return httpx.Response(
                        200,
                        json={"access_token": "ya29.mock_fcm_bearer_token", "expires_in": 3600},
                    )

                fcm_calls.append({"url": url, "json": json, "headers": headers})
                tok = json["message"]["token"]
                if tok == "tok_unregistered_404":
                    return httpx.Response(
                        404,
                        json={
                            "error": {
                                "code": 404,
                                "message": "Requested entity was not found.",
                                "status": "NOT_FOUND",
                                "details": [
                                    {
                                        "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                                        "errorCode": "UNREGISTERED",
                                    }
                                ],
                            }
                        },
                    )
                if tok == "tok_bad_400":
                    return httpx.Response(
                        400,
                        json={
                            "error": {
                                "code": 400,
                                "message": "The registration token is not a valid FCM registration token",
                                "status": "INVALID_ARGUMENT",
                            }
                        },
                    )
                return httpx.Response(
                    200,
                    json={"name": f"projects/propira-c11ef/messages/{tok}"},
                )

        gw = FCMGateway(service_account_json=json.dumps(sa_info))
        self.assertTrue(gw.is_configured())

        with patch("app.services.notifications.fcm_gateway.httpx.AsyncClient", _FakeAsyncClient):
            res1 = await gw.send_to_tokens(
                ["tok_valid_1", "tok_unregistered_404", "tok_bad_400"],
                "Property Assigned",
                "OP-2027-00042 assigned to you",
                data={
                    "property_id": 42,
                    "flag": True,
                    "archived": False,
                    "ignored_none": None,
                },
                channel_id="propira_alerts",
            )
            # Second send should reuse cached OAuth2 bearer token without another /token exchange
            res2 = await gw.send_to_tokens(
                ["tok_valid_2"],
                "Second Alert",
                "Follow-up due",
                data={"lead_id": "OB-2027-000001"},
            )

        self.assertEqual(len(oauth_calls), 1)
        oauth_form = oauth_calls[0]["data"]
        self.assertEqual(oauth_form["grant_type"], "urn:ietf:params:oauth:grant-type:jwt-bearer")
        decoded_jwt = jwt.decode(
            oauth_form["assertion"],
            public_pem,
            algorithms=["RS256"],
            audience="https://oauth2.googleapis.com/token",
        )
        self.assertEqual(
            decoded_jwt["scope"],
            "https://www.googleapis.com/auth/firebase.messaging",
        )
        self.assertEqual(decoded_jwt["iss"], sa_info["client_email"])

        self.assertEqual(
            res1,
            {
                "sent": 1,
                "failed": 2,
                "skipped": False,
                "unregistered_tokens": ["tok_unregistered_404", "tok_bad_400"],
            },
        )
        self.assertEqual(
            res2,
            {
                "sent": 1,
                "failed": 0,
                "skipped": False,
                "unregistered_tokens": [],
            },
        )
        self.assertEqual(len(fcm_calls), 4)

        first_call = fcm_calls[0]
        self.assertEqual(
            first_call["url"],
            "https://fcm.googleapis.com/v1/projects/propira-c11ef/messages:send",
        )
        self.assertEqual(
            first_call["headers"]["Authorization"],
            "Bearer ya29.mock_fcm_bearer_token",
        )
        msg = first_call["json"]["message"]
        self.assertEqual(
            msg["notification"],
            {"title": "Property Assigned", "body": "OP-2027-00042 assigned to you"},
        )
        self.assertEqual(
            msg["data"],
            {"property_id": "42", "flag": "true", "archived": "false"},
        )
        self.assertNotIn("ignored_none", msg["data"])
        self.assertEqual(msg["android"]["priority"], "HIGH")
        self.assertEqual(
            msg["android"]["notification"],
            {
                "channel_id": "propira_alerts",
                "sound": "default",
                "color": "#D7191F",
            },
        )
        self.assertNotIn("click_action", msg["android"]["notification"])
        await gw.aclose()

    async def test_fcm_gateway_reuses_client_bounded_concurrency_and_recreates_when_closed(self) -> None:
        import asyncio
        import json
        from unittest.mock import patch
        import httpx

        from app.services.notifications.fcm_gateway import FCMGateway

        sa_info, _ = _generate_test_service_account("propira-c11ef")
        created_clients: list["_PooledFakeClient"] = []
        in_flight = 0
        max_in_flight = 0

        class _PooledFakeClient:
            def __init__(self, *args, **kwargs):
                self.is_closed = False
                self.timeout = kwargs.get("timeout")
                created_clients.append(self)

            async def aclose(self) -> None:
                self.is_closed = True

            async def post(self, url: str, *, data=None, json=None, headers=None, **kwargs):
                nonlocal in_flight, max_in_flight
                if url == "https://oauth2.googleapis.com/token":
                    return httpx.Response(
                        200,
                        json={"access_token": "ya29.pooled_token", "expires_in": 3600},
                    )
                in_flight += 1
                if in_flight > max_in_flight:
                    max_in_flight = in_flight
                try:
                    await asyncio.sleep(0.01)
                    tok = json["message"]["token"]
                    return httpx.Response(
                        200,
                        json={"name": f"projects/propira-c11ef/messages/{tok}"},
                    )
                finally:
                    in_flight -= 1

        gw = FCMGateway(service_account_json=json.dumps(sa_info))
        tokens = [f"tok_{i}" for i in range(12)]

        with patch("app.services.notifications.fcm_gateway.httpx.AsyncClient", _PooledFakeClient):
            res1 = await gw.send_to_tokens(tokens, "Concurrent Alert", "Testing semaphore")
            res2 = await gw.send_to_tokens(["tok_extra"], "Follow-up", "Reusing client")
            self.assertEqual(res1["sent"], 12)
            self.assertEqual(res2["sent"], 1)
            # Same shared client reused across all 13 token sends and 2 send_to_tokens calls
            self.assertEqual(len(created_clients), 1)
            self.assertFalse(created_clients[0].is_closed)
            # Concurrency bounded by Semaphore(8) while running multiple requests in parallel
            self.assertGreater(max_in_flight, 1)
            self.assertLessEqual(max_in_flight, 8)

            # Closing via aclose() marks underlying client closed and recreates lazily on next send
            await gw.aclose()
            self.assertTrue(created_clients[0].is_closed)

            res3 = await gw.send_to_tokens(["tok_after_close"], "Recreated", "Fresh pool")
            self.assertEqual(res3["sent"], 1)
            self.assertEqual(len(created_clients), 2)
            self.assertFalse(created_clients[1].is_closed)
            await gw.aclose()


class TestStaffNotificationService(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.db = make_sqlite_async_session()

    async def asyncTearDown(self) -> None:
        await self.db.close()
        self.db.engine.dispose()

    async def _seed_staff(self) -> dict[str, Employee]:
        from app.models.identity import Department, Role

        dept = Department(name="Sales & Ops", code="SALES_OPS", is_active=True)
        self.db.add(dept)
        await self.db.flush()

        role_admin = Role(
            department_id=dept.id,
            name="Super Admin",
            code="SUPER_ADMIN",
            permissions={},
            is_active=True,
        )
        role_sales = Role(
            department_id=dept.id,
            name="Sales Executive",
            code="SALES_EXECUTIVE",
            permissions={},
            is_active=True,
        )
        self.db.add_all([role_admin, role_sales])
        await self.db.flush()

        emp_admin = Employee(
            employee_id="EMP-ADMIN-1",
            name="Admin One",
            mobile="9829000001",
            department_id=dept.id,
            role_id=role_admin.id,
            is_active=True,
        )
        emp_sales_1 = Employee(
            employee_id="EMP-SALES-1",
            name="Sales One",
            mobile="9829000002",
            department_id=dept.id,
            role_id=role_sales.id,
            is_active=True,
        )
        emp_sales_2 = Employee(
            employee_id="EMP-SALES-2",
            name="Sales Two",
            mobile="9829000003",
            department_id=dept.id,
            role_id=role_sales.id,
            is_active=True,
        )
        emp_inactive = Employee(
            employee_id="EMP-INACTIVE",
            name="Inactive Admin",
            mobile="9829000004",
            department_id=dept.id,
            role_id=role_admin.id,
            is_active=False,
        )
        self.db.add_all([emp_admin, emp_sales_1, emp_sales_2, emp_inactive])
        await self.db.commit()
        return {
            "admin": emp_admin,
            "sales1": emp_sales_1,
            "sales2": emp_sales_2,
            "inactive": emp_inactive,
        }

    async def test_notify_staff_resolves_pks_codes_roles_and_prunes_dead_tokens(self) -> None:
        from unittest.mock import AsyncMock, patch
        from app.services.notifications.staff_notification_service import notify_staff

        staff = await self._seed_staff()

        # Register active + dead tokens across recipients
        self.db.add_all(
            [
                StaffDeviceToken(
                    employee_id="EMP-ADMIN-1",
                    fcm_token="tok_admin_live",
                    is_active=True,
                ),
                StaffDeviceToken(
                    employee_id="EMP-ADMIN-1",
                    fcm_token="tok_admin_dead",
                    is_active=True,
                ),
                StaffDeviceToken(
                    employee_id="EMP-SALES-1",
                    fcm_token="tok_sales1_live",
                    is_active=True,
                ),
            ]
        )
        await self.db.commit()

        async def _fake_send_to_tokens(tokens, title, body, data=None, channel_id="propira_assignments"):
            dead = [t for t in tokens if "dead" in t]
            live = [t for t in tokens if "dead" not in t]
            return {
                "sent": len(live),
                "failed": len(dead),
                "skipped": False,
                "unregistered_tokens": dead,
            }

        mock_send = AsyncMock(side_effect=_fake_send_to_tokens)
        with patch(
            "app.services.notifications.staff_notification_service.fcm_gateway.send_to_tokens",
            mock_send,
        ):
            # Overlapping employee_pks, employee_ids, and role_codes + excluding EMP-SALES-2
            created = await notify_staff(
                self.db,
                category="PROPERTY",
                event_type="PROPERTY_ASSIGNED",
                title="New Property Assigned",
                body="OP-2027-00124 assigned",
                target_screen="PropertyForm",
                target_id="124",
                payload={"propertyId": 124, "mode": "edit"},
                channel_id="propira_assignments",
                employee_pks=[staff["sales1"].id, staff["sales2"].id],
                employee_ids=["EMP-SALES-1", "EMP-ADMIN-1", "EMP-INACTIVE"],
                role_codes=["SUPER_ADMIN"],
                exclude_employee_id="EMP-SALES-2",
                allow_self=False,
            )

        recipient_ids = [n.employee_id for n in created]
        self.assertEqual(set(recipient_ids), {"EMP-ADMIN-1", "EMP-SALES-1"})
        self.assertEqual(len(recipient_ids), 2)  # No duplicates, no inactive, no excluded self

        # Both recipients had at least 1 live token, so push_sent should be True
        saved_rows = (
            await self.db.scalars(
                select(StaffNotification).order_by(StaffNotification.employee_id.asc())
            )
        ).all()
        self.assertEqual(len(saved_rows), 2)
        for row in saved_rows:
            self.assertTrue(row.push_sent)
            self.assertEqual(row.target_screen, "PropertyForm")
            self.assertEqual(row.target_id, "124")
            self.assertEqual(row.payload_json["propertyId"], 124)

        # Verify standardized FCM data keys were sent
        self.assertEqual(mock_send.await_count, 2)
        sent_data = mock_send.await_args_list[0].kwargs["data"]
        self.assertIn("notification_id", sent_data)
        self.assertEqual(sent_data["category"], "PROPERTY")
        self.assertEqual(sent_data["event_type"], "PROPERTY_ASSIGNED")
        self.assertEqual(sent_data["target_screen"], "PropertyForm")
        self.assertEqual(sent_data["screen"], "PropertyForm")
        self.assertEqual(sent_data["target_id"], "124")
        self.assertEqual(sent_data["channel_id"], "propira_assignments")
        self.assertEqual(sent_data["propertyId"], 124)

        # Dead token must be pruned (is_active = False), live tokens remain True
        dead_tok = await self.db.scalar(
            select(StaffDeviceToken).where(StaffDeviceToken.fcm_token == "tok_admin_dead")
        )
        live_tok = await self.db.scalar(
            select(StaffDeviceToken).where(StaffDeviceToken.fcm_token == "tok_admin_live")
        )
        self.assertFalse(dead_tok.is_active)
        self.assertTrue(live_tok.is_active)

        # When allow_self=True, exclude_employee_id is NOT excluded
        with patch(
            "app.services.notifications.staff_notification_service.fcm_gateway.send_to_tokens",
            AsyncMock(
                return_value={"sent": 0, "failed": 0, "skipped": True, "unregistered_tokens": []}
            ),
        ):
            self_notifs = await notify_staff(
                self.db,
                category="SYSTEM",
                event_type="TEST_PUSH",
                title="Self Test",
                body="Testing push delivery",
                target_screen="Notifications",
                employee_ids=["EMP-SALES-2"],
                exclude_employee_id="EMP-SALES-2",
                allow_self=True,
            )
        self.assertEqual([n.employee_id for n in self_notifs], ["EMP-SALES-2"])

    async def test_notify_staff_permanent_and_windowed_dedup(self) -> None:
        from datetime import datetime, timedelta, timezone
        from unittest.mock import AsyncMock, patch
        from app.services.notifications.staff_notification_service import notify_staff

        await self._seed_staff()
        self.db.add(
            StaffDeviceToken(
                employee_id="EMP-SALES-1",
                fcm_token="tok_sales1_dedup",
                is_active=True,
            )
        )
        await self.db.commit()

        mock_send = AsyncMock(
            return_value={"sent": 1, "failed": 0, "skipped": False, "unregistered_tokens": []}
        )
        with patch(
            "app.services.notifications.staff_notification_service.fcm_gateway.send_to_tokens",
            mock_send,
        ):
            # 1. Permanent dedup: second insert with dedup_key="sla:REM:OB-1" skipped forever
            first_perm = await notify_staff(
                self.db,
                category="LEAD",
                event_type="SLA_UNTOUCHED_REMINDER",
                title="SLA Reminder",
                body="Lead OB-1 untouched for 15m",
                target_screen="LeadDetail",
                target_id="OB-1",
                employee_ids=["EMP-SALES-1"],
                dedup_key="sla:REM:OB-1",
            )
            self.assertEqual(len(first_perm), 1)
            self.assertEqual(mock_send.await_count, 1)

            # Even if marked read and old, permanent dedup still blocks duplicate
            first_perm[0].is_read = True
            first_perm[0].created_at = datetime.now(timezone.utc) - timedelta(days=7)
            await self.db.commit()

            second_perm = await notify_staff(
                self.db,
                category="LEAD",
                event_type="SLA_UNTOUCHED_REMINDER",
                title="SLA Reminder",
                body="Lead OB-1 untouched again",
                target_screen="LeadDetail",
                target_id="OB-1",
                employee_ids=["EMP-SALES-1"],
                dedup_key="sla:REM:OB-1",
            )
            self.assertEqual(second_perm, [])
            self.assertEqual(mock_send.await_count, 1)

            # 2. Windowed dedup: updates existing unread body without firing a second FCM push
            first_win = await notify_staff(
                self.db,
                category="WHATSAPP",
                event_type="WHATSAPP_INBOUND_MESSAGE",
                title="New WhatsApp Reply",
                body="Customer: Hi, is the plot available?",
                target_screen="WhatsAppInbox",
                target_id="9829000009",
                payload={"mobile": "9829000009"},
                channel_id="propira_messages",
                employee_ids=["EMP-SALES-1"],
                dedup_key="wa_in:9829000009",
                dedup_window_seconds=300,
            )
            self.assertEqual(len(first_win), 1)
            self.assertEqual(mock_send.await_count, 2)

            await notify_staff(
                self.db,
                category="WHATSAPP",
                event_type="WHATSAPP_INBOUND_MESSAGE",
                title="New WhatsApp Reply",
                body="Customer: Please share location pin",
                target_screen="WhatsAppInbox",
                target_id="9829000009",
                payload={"mobile": "9829000009"},
                channel_id="propira_messages",
                employee_ids=["EMP-SALES-1"],
                dedup_key="wa_in:9829000009",
                dedup_window_seconds=300,
            )
            # Still no second FCM push for the burst message!
            self.assertEqual(mock_send.await_count, 2)

            wa_rows = (
                await self.db.scalars(
                    select(StaffNotification).where(
                        StaffNotification.dedup_key == "wa_in:9829000009"
                    )
                )
            ).all()
            self.assertEqual(len(wa_rows), 1)
            self.assertEqual(wa_rows[0].body, "Customer: Please share location pin")

            # Once outside the 300s window, a new notification and push SHOULD fire
            wa_rows[0].created_at = datetime.now(timezone.utc) - timedelta(seconds=360)
            await self.db.commit()

            after_win = await notify_staff(
                self.db,
                category="WHATSAPP",
                event_type="WHATSAPP_INBOUND_MESSAGE",
                title="New WhatsApp Reply",
                body="Customer: Following up later",
                target_screen="WhatsAppInbox",
                target_id="9829000009",
                payload={"mobile": "9829000009"},
                channel_id="propira_messages",
                employee_ids=["EMP-SALES-1"],
                dedup_key="wa_in:9829000009",
                dedup_window_seconds=300,
            )
            self.assertEqual(len(after_win), 1)
            self.assertEqual(mock_send.await_count, 3)
            wa_rows_after = (
                await self.db.scalars(
                    select(StaffNotification).where(
                        StaffNotification.dedup_key == "wa_in:9829000009"
                    )
                )
            ).all()
            self.assertEqual(len(wa_rows_after), 2)

            # 3. dedup_unread_only=True vs default False when notification is already read inside window:
            # 3a. Default dedup_unread_only=False (idempotency window, e.g. prop_status:101:APPROVED)
            # still suppresses duplicate within 60s even if first alert was marked read immediately.
            status_first = await notify_staff(
                self.db,
                category="PROPERTY",
                event_type="PROPERTY_STATUS_CHANGED",
                title="Property Approved",
                body="OP-2027-00101 is live",
                target_screen="PropertyForm",
                target_id="101",
                employee_ids=["EMP-SALES-1"],
                dedup_key="prop_status:101:APPROVED",
                dedup_window_seconds=60,
            )
            self.assertEqual(len(status_first), 1)
            self.assertEqual(mock_send.await_count, 4)
            status_first[0].is_read = True
            await self.db.commit()

            status_dup = await notify_staff(
                self.db,
                category="PROPERTY",
                event_type="PROPERTY_STATUS_CHANGED",
                title="Property Approved",
                body="OP-2027-00101 is live (second patch)",
                target_screen="PropertyForm",
                target_id="101",
                employee_ids=["EMP-SALES-1"],
                dedup_key="prop_status:101:APPROVED",
                dedup_window_seconds=60,
            )
            self.assertEqual(status_dup, [])
            self.assertEqual(mock_send.await_count, 4)

            # 3b. dedup_unread_only=True (WhatsApp inbound burst coalescing):
            # once rep reads the notification, a new reply within 300s creates a fresh unread row + push!
            wa_read_first = await notify_staff(
                self.db,
                category="WHATSAPP",
                event_type="WHATSAPP_INBOUND_MESSAGE",
                title="WhatsApp from Customer",
                body="First message",
                target_screen="WhatsAppInbox",
                target_id="9829000099",
                employee_ids=["EMP-SALES-1"],
                dedup_key="wa_in:9829000099",
                dedup_window_seconds=300,
                dedup_unread_only=True,
            )
            self.assertEqual(len(wa_read_first), 1)
            self.assertEqual(mock_send.await_count, 5)

            # Mark read within the 5-minute window
            wa_read_first[0].is_read = True
            await self.db.commit()

            wa_after_read = await notify_staff(
                self.db,
                category="WHATSAPP",
                event_type="WHATSAPP_INBOUND_MESSAGE",
                title="WhatsApp from Customer",
                body="Follow-up reply 30s after rep read previous alert",
                target_screen="WhatsAppInbox",
                target_id="9829000099",
                employee_ids=["EMP-SALES-1"],
                dedup_key="wa_in:9829000099",
                dedup_window_seconds=300,
                dedup_unread_only=True,
            )
            self.assertEqual(len(wa_after_read), 1)
            self.assertNotEqual(wa_after_read[0].id, wa_read_first[0].id)
            self.assertFalse(wa_after_read[0].is_read)
            self.assertEqual(mock_send.await_count, 6)
            wa_99_rows = (
                await self.db.scalars(
                    select(StaffNotification).where(
                        StaffNotification.dedup_key == "wa_in:9829000099"
                    )
                )
            ).all()
            self.assertEqual(len(wa_99_rows), 2)

    async def test_notify_staff_swallows_exceptions_without_breaking_caller(self) -> None:
        from unittest.mock import AsyncMock, patch
        from app.services.notifications.staff_notification_service import notify_staff

        await self._seed_staff()
        self.db.add(
            StaffDeviceToken(
                employee_id="EMP-SALES-1",
                fcm_token="tok_sales1_err",
                is_active=True,
            )
        )
        await self.db.commit()

        with patch(
            "app.services.notifications.staff_notification_service.fcm_gateway.send_to_tokens",
            AsyncMock(side_effect=RuntimeError("FCM gateway timeout")),
        ):
            notifs = await notify_staff(
                self.db,
                category="LEAD",
                event_type="LEAD_ASSIGNED",
                title="New Lead Assigned",
                body="OB-2027-00055 assigned to you",
                target_screen="LeadDetail",
                target_id="OB-2027-00055",
                payload={"leadId": "OB-2027-00055"},
                employee_ids=["EMP-SALES-1"],
            )

        self.assertEqual(len(notifs), 1)
        saved = await self.db.scalar(
            select(StaffNotification).where(StaffNotification.target_id == "OB-2027-00055")
        )
        self.assertIsNotNone(saved)
        self.assertEqual(saved.employee_id, "EMP-SALES-1")
        self.assertFalse(saved.push_sent)

    async def test_resolve_tbl_property_id_variants(self) -> None:
        from app.models.properties import Property, TblProperty
        from app.models.property_master import PincodeMaster
        from app.services.notifications.staff_notification_service import resolve_tbl_property_id

        self.db.add(
            PincodeMaster(
                pincode="301001",
                city="Alwar",
                district="Alwar",
                state="Rajasthan",
                is_serviceable=True,
            )
        )
        tbl_prop = TblProperty(propertyid_no="OP-2027-00777")
        self.db.add(tbl_prop)
        await self.db.flush()

        linked_prop = Property(
            property_id="OP-2027-00777",
            listing_type=2,
            category_code=1,
            sub_category_code=1,
            title="3 BHK Linked",
            pincode="301001",
            city="Alwar",
            expected_price=4500000,
            owner_name="Owner A",
            owner_mobile="9829100001",
        )
        unlinked_prop = Property(
            property_id="OP-2027-00999",
            listing_type=2,
            category_code=1,
            sub_category_code=1,
            title="Plot Unlinked",
            pincode="301001",
            city="Alwar",
            expected_price=2500000,
            owner_name="Owner B",
            owner_mobile="9829100002",
        )
        self.db.add_all([linked_prop, unlinked_prop])
        await self.db.commit()

        self.assertEqual(await resolve_tbl_property_id(self.db, tbl_prop), tbl_prop.property_id)
        self.assertEqual(
            await resolve_tbl_property_id(self.db, tbl_prop.property_id),
            tbl_prop.property_id,
        )
        self.assertEqual(
            await resolve_tbl_property_id(self.db, str(tbl_prop.property_id)),
            tbl_prop.property_id,
        )
        self.assertEqual(
            await resolve_tbl_property_id(self.db, "OP-2027-00777"),
            tbl_prop.property_id,
        )
        self.assertEqual(
            await resolve_tbl_property_id(self.db, linked_prop),
            tbl_prop.property_id,
        )
        self.assertIsNone(await resolve_tbl_property_id(self.db, unlinked_prop))
        self.assertIsNone(await resolve_tbl_property_id(self.db, "OP-2027-99999"))
        self.assertIsNone(await resolve_tbl_property_id(self.db, None))


if __name__ == "__main__":
    unittest.main()
