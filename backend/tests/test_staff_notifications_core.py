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


if __name__ == "__main__":
    unittest.main()
