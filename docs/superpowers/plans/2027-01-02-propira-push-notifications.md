# Propira Push Notifications & In-App Notification Inbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver real-time Firebase Cloud Messaging (HTTP v1) Android push notifications and a persistent In-App Notification Bell & Inbox across the Propira Admin Mobile App and FastAPI backend for all actionable CRM assignments, verifications, follow-ups, escalations, forms, and customer replies.

**Architecture:** A central FastAPI notification hub (`StaffDeviceToken` + `StaffNotification` models, `/v1/notifications` REST endpoints, `notify_staff` dispatcher, and zero-new-dependency async `FCMGateway` using `pyjwt` RS256 + `httpx` against Firebase project `propira-c11ef`) persists staff alerts and sends non-blocking Android pushes with automatic dead-token cleanup and anti-spam coalescing. On React Native (`com.propira.app`), `NotificationService` syncs/unregisters device FCM tokens around auth state, routes taps across 12 CRM screens, updates `useNotificationStore` in real time, and powers `<NotificationBellButton />` + `NotificationsScreen`.

**Tech Stack:** Python 3.11+, FastAPI, Async SQLAlchemy 2.0 (PostgreSQL & SQLite), `pyjwt` + `cryptography` + `httpx`, React Native 0.77.3, TypeScript, `@react-native-firebase/messaging`, Zustand, Kotlin (`MainApplication.kt`, `NotificationHelperModule.kt`), `unittest` (`IsolatedAsyncioTestCase`) & `bun test`.

**Spec:** `docs/superpowers/specs/2027-01-02-propira-push-notifications-design.md`

## Global Constraints

- **Secret Hygiene:** Never commit `/Users/mac/Downloads/propira-c11ef-firebase-adminsdk-fbsvc-b5e272dda7.json` or any `*firebase-adminsdk*.json` / `secrets/` file to Git; load credentials strictly via `FIREBASE_SERVICE_ACCOUNT_PATH` or `FIREBASE_SERVICE_ACCOUNT_JSON`.
- **Zero New Heavy Backend Dependencies:** Reuse `pyjwt`, `cryptography`, and `httpx` already in `backend/requirements.txt`; do not add `firebase-admin` or `grpcio`.
- **Transaction Safety:** `notify_staff()` and `fcm_gateway` must isolate DB errors (via nested savepoint / try-except) and network errors so CRM mutations (property create/update, lead intake, webhooks, status updates) never fail or roll back because of notification issues.
- **Firebase Project & Branding:** Project ID `propira-c11ef`, Android package `com.propira.app`, Propira crimson accent `#D7191F` (`0xFFD7191F`), Android channels `propira_assignments`, `propira_alerts`, `propira_messages` (omit custom `click_action` from FCM HTTP v1 payload).
- **Preserved Scope Boundaries:** Do not modify `frontend/` web admin UI; keep `Settings` and `Blog` hidden in `mobile-app/src/components/AdminMenuList.tsx`; keep mobile API base URL `https://api.propira.com/v1`.
- **Local Test Runners:**
  - Backend: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest <test_module> -v` (using an in-memory `sqlite:///:memory:` sync engine wrapped in an async-compatible `AsyncSession` adapter so tests run deterministically in sandbox and under `pytest`).
  - Mobile: `cd mobile-app && npx tsc --noEmit && bun test`.
  - Subagent Git Rule: Subagents leave changes uncommitted in the working tree; the orchestrator runs `git commit` after reviewer approval.

## Review Focus

1. **Shared physical phone switched between two staff accounts:** Employee A logs out (or token refreshes under Employee B) and Employee B logs in with the same device `fcm_token` — `POST /v1/notifications/register-token` must reassign the unique `fcm_token` row to Employee B (`is_active=True`) so Employee A stops receiving pushes on that phone (pinned in Task 3 `test_register_token_reassigns_shared_device_to_new_employee`).
2. **Non-string values in FCM HTTP v1 `data` map:** Passing integer IDs, booleans, or `None` inside `payload_json` to FCM HTTP v1 causes Google's API to reject the push with `400 INVALID_ARGUMENT` — `FCMGateway` must coerce every `data` key and non-null value to `str` and strip `None` values (pinned in Task 2 `test_fcm_gateway_stringifies_data_and_omits_click_action`).
3. **Cross-employee notification read/tamper attempt:** Employee B calls `POST /v1/notifications/{emp_a_notif_id}/read` — endpoint must scope the lookup by `actor.employee_id` and return `404` without mutating Employee A's unread state (pinned in Task 3 `test_mark_read_rejects_other_employees_notification`).
4. **Rapid multi-message WhatsApp burst or back-to-back property verify + status PATCH:** Customer sends 4 WhatsApp messages within 2 minutes or verifier triggers `verify-and-approve` followed immediately by `PATCH /properties/tbl/{id}/status` — `dedup_window_seconds` must coalesce/update the unread notification without sending duplicate FCM pushes (pinned in Task 2 `test_notify_staff_permanent_and_windowed_dedup` and Task 4 `test_property_status_dedup_prevents_double_alert`).
5. **Unauthenticated or mid-splash cold-start notification tap on mobile:** Staff taps an OS push notification while the app is cold-starting before `NavigationContainer` or auth hydration is ready — `NotificationService` must hold the parsed navigation intent until both `navigationRef.isReady()` and `useAuthStore.getState().isAuthenticated` are true instead of navigating before `MainTabs` mounts or crashing on malformed payloads (pinned in Task 6 `defers navigation until authenticated and navigation ready`).

---

### Task 1: Backend Notification Schema, Migration `0061`, Config & Secret Hygiene

**Files:**
- Modify: `.gitignore`
- Modify: `backend/.dockerignore`
- Modify: `.env.example`, `backend/.env.example`, `.env.prod.example`, `docker-compose.prod.yml`
- Modify: `backend/app/core/config.py`
- Create: `backend/app/models/notifications.py`
- Modify: `backend/app/db/base.py`
- Create: `backend/app/db/migrations/0061_staff_push_notifications.py`
- Modify: `backend/app/db/migrations/runner.py`
- Create: `backend/tests/notif_test_utils.py`
- Create: `backend/tests/test_staff_notifications_core.py`

**Interfaces:**
- Produces:
  - `Settings.FIREBASE_PROJECT_ID: str` (default `"propira-c11ef"`), `Settings.FIREBASE_SERVICE_ACCOUNT_PATH: str` (default `""`), `Settings.FIREBASE_SERVICE_ACCOUNT_JSON: str` (default `""`) in `app.core.config.settings`.
  - `StaffDeviceToken` (`__tablename__ = "staff_device_tokens"`) and `StaffNotification` (`__tablename__ = "staff_notifications"`) in `app.models.notifications`.
  - `make_sqlite_async_session()` test helper in `backend/tests/notif_test_utils.py` wrapping an in-memory `sqlite:///:memory:` SQLAlchemy `Session` with async methods (`execute`, `scalar`, `scalars`, `get`, `add`, `flush`, `commit`, `rollback`, `refresh`, `begin_nested`) for fast local `unittest` execution without `aiosqlite`.

- [ ] **Step 1: Write the failing schema & config test in `backend/tests/notif_test_utils.py` and `backend/tests/test_staff_notifications_core.py`**

Create `backend/tests/notif_test_utils.py` with `make_sqlite_async_session()` and write `TestNotificationSchemaAndConfig(unittest.IsolatedAsyncioTestCase)` asserting:
- `settings.FIREBASE_PROJECT_ID == "propira-c11ef"`, `hasattr(settings, "FIREBASE_SERVICE_ACCOUNT_PATH")`, `hasattr(settings, "FIREBASE_SERVICE_ACCOUNT_JSON")`.
- `"staff_device_tokens"` and `"staff_notifications"` exist in `Base.metadata.tables`.
- `"app.db.migrations.0061_staff_push_notifications"` is the final entry in `app.db.migrations.runner.MIGRATION_STEPS`.
- Inserting an `Employee` (`employee_id="EMP-T1"`), a `StaffDeviceToken`, and a `StaffNotification` persists all columns (`payload_json`, `is_read=False`, `push_sent=False`, `is_active=True`).

- [ ] **Step 2: Run test to verify it fails**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_core.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'app.models.notifications'`).

- [ ] **Step 3: Implement secret gitignores, env config, `app/models/notifications.py`, `app/db/base.py`, and migration `0061_staff_push_notifications.py`**

- Append `secrets/`, `backend/secrets/`, and `*firebase-adminsdk*.json` to `.gitignore` (and `*firebase-adminsdk*.json` / `secrets/` to `backend/.dockerignore`).
- Add `FIREBASE_PROJECT_ID=propira-c11ef`, `FIREBASE_SERVICE_ACCOUNT_PATH=`, and `FIREBASE_SERVICE_ACCOUNT_JSON=` to `.env.example`, `backend/.env.example`, `.env.prod.example`, `docker-compose.prod.yml` (pass-through env vars on the backend service), and `Settings` in `backend/app/core/config.py`.
- Create `backend/app/models/notifications.py` with `StaffDeviceToken` and `StaffNotification` matching Section 5.1 of the spec (`JSON_TYPE = JSON().with_variant(JSONB, "postgresql")`).
- Import `app.models.notifications` in `backend/app/db/base.py`.
- Create `backend/app/db/migrations/0061_staff_push_notifications.py` (`requires_session = False`, `upgrade(engine)` calling `Base.metadata.create_all(sync_conn, tables=[StaffDeviceToken.__table__, StaffNotification.__table__], checkfirst=True)`) and append `"app.db.migrations.0061_staff_push_notifications"` to `MIGRATION_STEPS` in `backend/app/db/migrations/runner.py`.

- [ ] **Step 4: Run test to verify it passes**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_core.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add .gitignore backend/.dockerignore .env.example backend/.env.example .env.prod.example docker-compose.prod.yml backend/app/core/config.py backend/app/models/notifications.py backend/app/db/base.py backend/app/db/migrations/0061_staff_push_notifications.py backend/app/db/migrations/runner.py backend/tests/notif_test_utils.py backend/tests/test_staff_notifications_core.py
git commit -m "feat(backend): add staff push notification models, migration 0061, and FCM config"
```

---

### Task 2: Async FCM HTTP v1 Gateway & Central `staff_notification_service` Dispatcher

**Files:**
- Create: `backend/app/services/notifications/fcm_gateway.py`
- Create: `backend/app/services/notifications/staff_notification_service.py`
- Modify: `backend/tests/test_staff_notifications_core.py`

**Interfaces:**
- Consumes: `StaffDeviceToken`, `StaffNotification`, `settings.FIREBASE_*`, `Employee`, `Role`.
- Produces:
  - `class FCMGateway` & singleton `fcm_gateway` in `app.services.notifications.fcm_gateway`:
    - `is_configured() -> bool`
    - `async def send_to_tokens(tokens: Sequence[str], title: str, body: str, data: Optional[Dict[str, Any]] = None, channel_id: str = "propira_assignments") -> Dict[str, Any]` returning `{"sent": int, "failed": int, "skipped": bool, "unregistered_tokens": List[str]}`
  - `async def notify_staff(db: AsyncSession, *, category: str, event_type: str, title: str, body: str, target_screen: str, target_id: Optional[str] = None, payload: Optional[Dict[str, Any]] = None, channel_id: str = "propira_assignments", employee_ids: Optional[Sequence[str]] = None, employee_pks: Optional[Sequence[int]] = None, role_codes: Optional[Sequence[str]] = None, exclude_employee_id: Optional[str] = None, allow_self: bool = False, dedup_key: Optional[str] = None, dedup_window_seconds: Optional[int] = None) -> List[StaffNotification]` in `app.services.notifications.staff_notification_service`.
  - `async def resolve_tbl_property_id(db: AsyncSession, prop_or_code: Any) -> Optional[int]` helper in `staff_notification_service.py` that returns integer `TblProperty.property_id` given an int, numeric string, `TblProperty`, `Property`, or `OP-YYYY-NNNNN` `propertyid_no`.

- [ ] **Step 1: Write failing unit tests for `FCMGateway` and `notify_staff` in `backend/tests/test_staff_notifications_core.py`**

Add tests covering:
- `test_fcm_gateway_unconfigured_skips_cleanly`: when no path/JSON is set, `is_configured()` is `False` and `send_to_tokens(["tok1"], "T", "B")` returns `{"sent": 0, "failed": 0, "skipped": True, "unregistered_tokens": []}`.
- `test_fcm_gateway_stringifies_data_and_omits_click_action`: using a temporary generated RSA private key service-account dict and mocked `httpx.AsyncClient`, verifies OAuth2 JWT exchange (`scope="https://www.googleapis.com/auth/firebase.messaging"`), token caching across two sends, stringified `data` values (`{"property_id": "42", "flag": "true"}` with `None` keys dropped), `android.notification.color == "#D7191F"`, absence of `click_action`, and `UNREGISTERED` / 404 token returned in `unregistered_tokens`.
- `test_notify_staff_resolves_pks_codes_roles_and_prunes_dead_tokens`: resolves `employee_pks`, `employee_ids`, and `role_codes` without duplicates, respects `exclude_employee_id` unless `allow_self=True`, persists `StaffNotification`, calls `fcm_gateway.send_to_tokens`, and marks returned `unregistered_tokens` `is_active = False`.
- `test_notify_staff_permanent_and_windowed_dedup`: permanent `dedup_key="sla:REM:OB-1"` skips second insert forever; windowed `dedup_key="wa_in:9829000009"`, `dedup_window_seconds=300` updates existing unread notification's `body` without firing a second FCM push.
- `test_notify_staff_swallows_exceptions_without_breaking_caller`: if `fcm_gateway.send_to_tokens` raises `RuntimeError`, caller still completes cleanly and DB notification row remains saved.

- [ ] **Step 2: Run tests to verify they fail**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_core.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'app.services.notifications.fcm_gateway'`).

- [ ] **Step 3: Implement `fcm_gateway.py` and `staff_notification_service.py`**

- In `fcm_gateway.py`: support raw JSON, base64 JSON (`FIREBASE_SERVICE_ACCOUNT_JSON`), or file path (`FIREBASE_SERVICE_ACCOUNT_PATH`); sign RS256 JWT with `jwt.encode(..., algorithm="RS256")`; cache bearer token until `exp - 300`; send to `https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`; stringify all non-null `data` entries; collect `UNREGISTERED` / HTTP 404 tokens.
- In `staff_notification_service.py`: resolve active `Employee` recipients across `employee_ids`, `employee_pks`, and `role_codes` (joining `Role`); apply `exclude_employee_id` when `not allow_self`; run DB writes inside `async with db.begin_nested():` wrapped in `try/except`; enforce permanent & windowed `dedup_key`; dispatch `fcm_gateway.send_to_tokens` and deactivate `unregistered_tokens`; implement `resolve_tbl_property_id`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_core.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/notifications/fcm_gateway.py backend/app/services/notifications/staff_notification_service.py backend/tests/test_staff_notifications_core.py
git commit -m "feat(backend): add async FCM HTTP v1 gateway and staff notification service"
```

---

### Task 3: `/v1/notifications` REST API Endpoints

**Files:**
- Create: `backend/app/api/v1/endpoints/notifications.py`
- Modify: `backend/app/main.py`
- Create: `backend/tests/test_staff_notifications_api.py`

**Interfaces:**
- Consumes: `StaffDeviceToken`, `StaffNotification`, `fcm_gateway.is_configured`, `notify_staff`, `get_current_employee`, `get_db`.
- Produces REST routes under `/v1/notifications`:
  - `POST /v1/notifications/register-token` -> `{"success": True, "token_id": int, "fcm_configured": bool}`
  - `POST /v1/notifications/unregister-token` -> `{"success": True}`
  - `GET /v1/notifications?unread_only=bool&category=str&limit=int&offset=int` -> `{"items": List[NotificationOut], "total": int, "unread_count": int}`
  - `GET /v1/notifications/unread-count` -> `{"unread_count": int}`
  - `POST /v1/notifications/{notification_id}/read` -> `{"success": True, "unread_count": int}`
  - `POST /v1/notifications/read-all` -> `{"success": True, "marked_count": int, "unread_count": 0}`
  - `POST /v1/notifications/test` -> `{"success": True, "notification_id": Optional[int], "fcm_configured": bool}`

- [ ] **Step 1: Write failing API endpoint tests in `backend/tests/test_staff_notifications_api.py`**

Using `httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://test")` with `app.dependency_overrides[get_db]` and `get_current_employee`, test:
- `test_register_and_unregister_token_lifecycle`
- `test_register_token_reassigns_shared_device_to_new_employee` (Review Focus #1)
- `test_list_notifications_filters_unread_and_category`
- `test_mark_read_rejects_other_employees_notification` (Review Focus #3 — returns 404)
- `test_mark_all_read_zeros_unread_count`
- `test_send_self_test_notification_creates_inbox_item`

- [ ] **Step 2: Run tests to verify they fail**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_api.py -v`
Expected: FAIL (404 / missing `notifications` router).

- [ ] **Step 3: Implement `backend/app/api/v1/endpoints/notifications.py` and mount in `backend/app/main.py`**

Implement all 7 endpoints with Pydantic v2 request/response schemas; serialize each `StaffNotification` item with `{id, employee_id, category, event_type, title, body, target_screen, target_id, payload: item.payload_json or {}, is_read, read_at, push_sent, created_at}` and mount `app.include_router(notifications.router, prefix="/v1/notifications", tags=["Notifications"])` in `backend/app/main.py`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_api.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/api/v1/endpoints/notifications.py backend/app/main.py backend/tests/test_staff_notifications_api.py
git commit -m "feat(backend): add /v1/notifications device token and inbox REST endpoints"
```

---

### Task 4: Backend CRM Event Triggers — Properties, Verifications, Leads & SLA (Triggers #1–#6)

**Files:**
- Modify: `backend/app/services/property_service.py`
- Modify: `backend/app/services/verification_service.py`
- Modify: `backend/app/api/v1/endpoints/public_website.py`
- Modify: `backend/app/services/ai/seller_draft_collector.py`
- Modify: `backend/app/services/ai/orchestrator.py`
- Modify: `backend/app/services/intake_service.py`
- Modify: `backend/app/api/v1/endpoints/leads.py`
- Modify: `backend/app/workers/sla_worker.py`
- Create: `backend/tests/test_staff_notifications_triggers.py`

**Interfaces:**
- Consumes: `notify_staff`, `resolve_tbl_property_id` from `app.services.notifications.staff_notification_service`.
- Produces automatic notifications for Triggers #1–#6 matching Section 5.4 of the spec:
  - `PROPERTY_ASSIGNED` -> `target_screen="PropertyForm"`, `payload={"propertyId": tbl_prop.property_id, "mode": "edit"}`, `channel_id="propira_assignments"`
  - `PROPERTY_VERIFICATION_ASSIGNED` -> `target_screen="PropertyVerification"`, `payload={"propertyId": resolved_tbl_id}`
  - `PROPERTY_STATUS_CHANGED` -> `target_screen="PropertyForm"`, `dedup_key=f"prop_status:{tbl_prop_id}:{status_label}"`, `dedup_window_seconds=60`, `channel_id="propira_alerts"`
  - `WEBSITE_PROPERTY_SUBMITTED` -> `role_codes=["SUPER_ADMIN", "ADMIN", "MD"]`, `exclude_employee_id=assigned_emp.employee_id if assigned_emp else None`, `target_screen="PropertyVerification"`
  - `LEAD_ASSIGNED` / `LEAD_REASSIGNED` -> `target_screen="LeadDetail"`, `payload={"leadId": lead.lead_id}`
  - `SLA_UNTOUCHED_REMINDER` / `SLA_MANAGER_ESCALATION` / `SLA_HOT_LEAD_ESCALATION` -> `target_screen="LeadDetail"`, `dedup_key=f"sla:{action_type}:{lead.lead_id}"`, `channel_id="propira_alerts"`

- [ ] **Step 1: Write failing trigger tests for Triggers #1–#6 in `backend/tests/test_staff_notifications_triggers.py`**

Write tests verifying:
- `test_property_manual_assign_via_status_patch_and_auto_assign_notifies_sales_rep`: changing `assigned_user_id` in `update_tbl_property_status` or `create_tbl_property` creates `PROPERTY_ASSIGNED` with integer `payload["propertyId"]` and does not re-fire when saving unrelated status fields with unchanged `assigned_user_id`.
- `test_public_property_submit_coalesces_sales_rep_and_admin_alerts`: auto-assigned sales rep gets `PROPERTY_ASSIGNED` only (no duplicate `WEBSITE_PROPERTY_SUBMITTED`), while `SUPER_ADMIN` gets `WEBSITE_PROPERTY_SUBMITTED`.
- `test_property_status_dedup_prevents_double_alert` (Review Focus #4): calling `verify_and_approve` followed by `update_tbl_property_status` within 60s creates only 1 `PROPERTY_STATUS_CHANGED` alert for the assigned sales rep.
- `test_lead_intake_and_reassignment_notifies_assignee`: `IntakeService.create_or_dedup_lead` and lead reassign emit `LEAD_ASSIGNED` / `LEAD_REASSIGNED` with `leadId`.
- `test_sla_worker_sends_rep_reminder_and_manager_escalation_once`: `process_sla_escalations` notifies `lead.assigned_to` on 3h reminder and `reporting_to` manager on 24h/HOT escalation, and running `process_sla_escalations` a second time emits 0 duplicates via `dedup_key`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_triggers.py -v`
Expected: FAIL (0 notifications created).

- [ ] **Step 3: Wire Triggers #1–#6 into property, verification, intake, leads, and SLA services**

Hook `notify_staff` into the exact methods listed in Files above, capturing `prev_assigned_user_id = int(prop.assigned_user_id or 0)` before mutation in `update_tbl_property` and `update_tbl_property_status` so `PROPERTY_ASSIGNED` fires only when `new_assigned_user_id > 0 and new_assigned_user_id != prev_assigned_user_id`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_triggers.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/property_service.py backend/app/services/verification_service.py backend/app/api/v1/endpoints/public_website.py backend/app/services/ai/seller_draft_collector.py backend/app/services/ai/orchestrator.py backend/app/services/intake_service.py backend/app/api/v1/endpoints/leads.py backend/app/workers/sla_worker.py backend/tests/test_staff_notifications_triggers.py
git commit -m "feat(backend): wire push notification triggers for properties, verifications, leads, and SLA"
```

---

### Task 5: Backend CRM Event Triggers — Opportunities, Visits, Forms, WhatsApp/AI, Projects & Franchise (Triggers #7–#11)

**Files:**
- Modify: `backend/app/services/opportunity_service.py`
- Modify: `backend/app/api/v1/endpoints/site_visits.py`
- Modify: `backend/app/services/callback_service.py`
- Modify: `backend/app/services/problem_service.py`
- Modify: `backend/app/services/intake_service.py`
- Modify: `backend/app/api/v1/endpoints/ai_webhooks.py`
- Modify: `backend/app/services/ai/tools.py`
- Modify: `backend/app/services/ai/agents/sales_assistant_agent.py`
- Modify: `backend/app/api/v1/endpoints/projects.py`
- Modify: `backend/app/api/v1/endpoints/franchise.py`
- Modify: `backend/tests/test_staff_notifications_triggers.py`

**Interfaces:**
- Consumes: `notify_staff` from `app.services.notifications.staff_notification_service`.
- Produces automatic notifications for Triggers #7–#11 matching Section 5.4:
  - `OPPORTUNITY_ASSIGNED` / `OPPORTUNITY_TRANSFERRED` -> `target_screen="OpportunitiesTab"`, `payload={"opportunityId": opp.opportunity_id}`
  - `SITE_VISIT_SCHEDULED` / `SITE_VISIT_UPDATED` -> `target_screen="SiteVisits"`
  - `CALLBACK_RECEIVED` / `CALLBACK_TRANSFERRED`, `PROBLEM_REPORTED`, `WEBSITE_INQUIRY_RECEIVED` -> `target_screen="WebsiteForms"`, `payload={"initialTab": "callbacks" | "problems" | "inquiries"}` (coalesced when auto-converted to `Lead`)
  - `WHATSAPP_INBOUND_MESSAGE` -> `target_screen="WhatsAppInbox"`, `payload={"mobile": normalized_mobile}`, `channel_id="propira_messages"`, `dedup_key=f"wa_in:{normalized_mobile}"`, `dedup_window_seconds=300` (tracked CRM leads/opportunities/callbacks only)
  - `AI_APPROVAL_REQUIRED` -> `target_screen="AIAgents"`, `payload={"initialTab": "approvals"}`, `channel_id="propira_messages"`, `role_codes=["SUPER_ADMIN", "ADMIN", "MD"]`
  - `PROJECT_ENQUIRY_RECEIVED` -> `target_screen="ProjectLeads"`
  - `FRANCHISE_APPLICATION_RECEIVED` -> `target_screen="Franchise"`

- [ ] **Step 1: Append failing trigger tests for Triggers #7–#11 in `backend/tests/test_staff_notifications_triggers.py`**

Add tests verifying:
- `test_opportunity_create_and_transfer_notifies_assignee` (`payload["opportunityId"] == opp.opportunity_id`).
- `test_site_visit_schedule_notifies_agent`.
- `test_website_inquiry_coalescing_skips_duplicate_when_auto_converted_to_lead_and_routes_problem_franchise`.
- `test_whatsapp_inbound_notifies_assigned_rep_and_coalesces_5m_burst_while_ignoring_untracked_mobile`.
- `test_ai_hitl_approval_staging_notifies_admins`.
- `test_project_lead_and_franchise_enquiry_notify_staff`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest backend/tests/test_staff_notifications_triggers.py -v`
Expected: FAIL on the 6 new tests.

- [ ] **Step 3: Wire Triggers #7–#11 with coalescing guards**

Add `notify_staff` calls across Opportunities (`create_opportunity`, `transfer_opportunity`), Site Visits (`create_site_visit`, `update_site_visit_outcome`), Website Forms (`CallbackService.create_callback` when no lead already notified same assignee + `transfer_callback`; `ProblemService` / `PROBLEM_REPORT`; `IntakeService.create_website_inquiry` branching on `FRANCHISEE_REQUEST`, `PROBLEM_REPORT`, or unconverted general inquiry), WhatsApp webhook (`post_whatsapp_message` matching tracked `Lead` / `TblOpportunity` / `TblCallback` by normalized mobile with 300s dedup window), AI HITL queue creation (`tools.py` & `sales_assistant_agent.py`), `projects.py` (`save_project_lead`, `transfer_project_lead`), and `franchise.py` (`create_partner`).

- [ ] **Step 4: Run all backend notification test suites to verify they pass**

Run: `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest discover -s backend/tests -p "test_staff_notifications*.py" -v`
Expected: PASS (all core, API, and trigger tests green).

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/opportunity_service.py backend/app/api/v1/endpoints/site_visits.py backend/app/services/callback_service.py backend/app/services/problem_service.py backend/app/services/intake_service.py backend/app/api/v1/endpoints/ai_webhooks.py backend/app/services/ai/tools.py backend/app/services/ai/agents/sales_assistant_agent.py backend/app/api/v1/endpoints/projects.py backend/app/api/v1/endpoints/franchise.py backend/tests/test_staff_notifications_triggers.py
git commit -m "feat(backend): wire push notification triggers across opportunities, visits, forms, WhatsApp, AI, projects, and franchise"
```

---

### Task 6: Mobile Android Channels, Endpoints, `useNotificationStore` & CRM `NotificationService`

**Files:**
- Modify: `mobile-app/android/app/src/main/java/com/jobprepnova/app/MainApplication.kt`
- Modify: `mobile-app/android/app/src/main/java/com/jobprepnova/app/NotificationHelperModule.kt`
- Modify: `mobile-app/android/app/src/main/AndroidManifest.xml`
- Modify: `mobile-app/src/api/endpoints.ts`
- Modify: `mobile-app/src/navigation/types.ts`
- Create: `mobile-app/src/store/useNotificationStore.ts`
- Modify: `mobile-app/src/services/NotificationService.ts`
- Modify: `mobile-app/src/components/InAppNotificationBanner.tsx`
- Modify: `mobile-app/src/store/useAuthStore.ts`
- Modify: `mobile-app/App.tsx`
- Create: `mobile-app/src/__tests__/notifications.test.ts`

**Interfaces:**
- Produces:
  - `ADMIN_ENDPOINTS.NOTIFICATIONS`: `{ LIST: '/notifications', UNREAD_COUNT: '/notifications/unread-count', REGISTER_TOKEN: '/notifications/register-token', UNREGISTER_TOKEN: '/notifications/unregister-token', MARK_READ: '/notifications/:id/read', MARK_ALL_READ: '/notifications/read-all', TEST: '/notifications/test' }`
  - `MainTabParamList.OpportunitiesTab: { opportunityId?: number | string } | undefined` and `RootStackParamList.Notifications: undefined` in `mobile-app/src/navigation/types.ts`.
  - `StaffNotificationItem` & `useNotificationStore` in `mobile-app/src/store/useNotificationStore.ts` (`items`, `total`, `unreadCount`, `loading`, `fetchUnreadCount()`, `fetchNotifications(opts?)`, `markRead(id)`, `markAllRead()`, `sendTestPush()`, `incrementUnread()`, `reset()`).
  - Pure exported helpers in `NotificationService.ts`:
    - `parseNotificationPayload(data?: Record<string, string | undefined>): NotificationTarget | null`
    - `buildDeepLinkUri(target: NotificationTarget | null): string` (producing `propira://...` URIs matching `App.tsx` `linking.config`)
  - Lifecycle methods on `NotificationService`: `init()`, `syncTokenWithBackend()`, `unregisterTokenFromBackend()`, `navigateToTarget(target)`, `flushPendingNavigation()`.

- [ ] **Step 1: Write failing mobile notification routing & store unit tests in `mobile-app/src/__tests__/notifications.test.ts`**

Write `bun:test` specs verifying:
- `parseNotificationPayload` maps all 12 CRM `target_screen` / `screen` values (`PropertyForm`, `PropertyVerification`, `PropertiesTab`, `LeadDetail`, `LeadsTab`, `OpportunitiesTab` with `opportunityId`, `SiteVisits`, `WebsiteForms` with `initialTab`, `WhatsAppInbox` with `mobile`, `AIAgents` with `approvals`, `ProjectLeads`, `Franchise`) and falls back safely to `{ name: 'Notifications' }` on unknown/system payloads or `null` when empty.
- `buildDeepLinkUri` produces valid `propira://` deep links for foreground tray `PendingIntent`s (`propira://leads/OB-2027-000012`, `propira://property/42`, `propira://verifications/42`, `propira://opportunities/7`, `propira://notifications`, etc.).
- `defers navigation until authenticated and navigation ready` (Review Focus #5): calling `NotificationService.navigateToTarget` while unauthenticated queues the target and flushes only once `isAuthenticated` and `navigationRef.isReady()` are both true.
- `ADMIN_ENDPOINTS.NOTIFICATIONS` exposes all 7 `/notifications...` paths.

- [ ] **Step 2: Run `bun test` to verify it fails**

Run: `cd mobile-app && bun test src/__tests__/notifications.test.ts`
Expected: FAIL (missing `useNotificationStore` / legacy exam `parseNotificationPayload`).

- [ ] **Step 3: Update Android Kotlin modules, manifest, endpoints, navigation types, `useNotificationStore`, `NotificationService`, `InAppNotificationBanner`, `useAuthStore`, and `App.tsx`**

- `MainApplication.kt`: create `propira_assignments`, `propira_alerts`, `propira_messages` channels with `lightColor = 0xFFD7191F.toInt()`.
- `AndroidManifest.xml`: set `com.google.firebase.messaging.default_notification_channel_id` to `propira_assignments`.
- `NotificationHelperModule.kt`: map channel IDs (`alerts` -> `propira_alerts`, `messages`/`whatsapp` -> `propira_messages`, default -> `propira_assignments`), set `.setColor(0xFFD7191F.toInt())`, fallback copy `"Propira CRM"` / `"Tap to view update in Propira CRM."`, and add `@ReactMethod fun showLocalNotificationWithLink(title: String, body: String, channelId: String, deepLinkUri: String?)` (keeping 3-arg `showLocalNotification` calling it with `null`) using `Intent(Intent.ACTION_VIEW, Uri.parse(deepLinkUri), reactContext, MainActivity::class.java)` when `deepLinkUri` is non-blank.
- `endpoints.ts` & `navigation/types.ts`: add `NOTIFICATIONS` endpoints, `Notifications: undefined`, and `OpportunitiesTab: { opportunityId?: number | string } | undefined`.
- `useNotificationStore.ts`: implement Zustand store calling `apiClient` against `ADMIN_ENDPOINTS.NOTIFICATIONS`.
- `NotificationService.ts`: replace exam topics/routes with `propira_staff_all` topic, CRM `parseNotificationPayload` + `buildDeepLinkUri`, `syncTokenWithBackend()` (`POST /notifications/register-token`), `unregisterTokenFromBackend()` (`POST /notifications/unregister-token`), foreground `onMessage` incrementing `useNotificationStore` unread count + triggering banner + `showLocalNotificationWithLink`, and auth-gated `flushPendingNavigation()`.
- `InAppNotificationBanner.tsx`: update border accent from `#1865F2` to `colors.primary` (`#D7191F`).
- `App.tsx` & `useAuthStore.ts`: expand `linking.config.screens` (`Notifications: 'notifications'`, `PropertyForm: 'property/:propertyId'`, `PropertyVerification: 'verifications/:propertyId?'`, `SiteVisits: 'site-visits'`, `WebsiteForms: 'website-forms/:initialTab?'`, `AIAgents: 'ai-agents/:initialTab?'`, `ProjectLeads: 'project-leads'`, `Franchise: 'franchise'`); when `isAuthenticated` becomes `true`, run `NotificationService.syncTokenWithBackend()`, `useNotificationStore.getState().fetchUnreadCount()`, and `NotificationService.flushPendingNavigation()`; refresh `fetchUnreadCount()` on `AppState` `'active'`; in `AdminSideDrawer` / explicit logout flows (or `NotificationService.unregisterTokenFromBackend()` invoked before clearing auth token), unregister token and `useNotificationStore.getState().reset()`.

- [ ] **Step 4: Run TypeScript check and `bun test` to verify they pass**

Run: `cd mobile-app && npx tsc --noEmit && bun test`
Expected: 0 TypeScript errors (aside from `Notifications` screen registration in `RootNavigator.tsx` if typed — register a minimal placeholder or complete in Step 3/Task 7 so `tsc` is 0 errors!) and all unit tests PASS. *(Note: ensure `npx tsc --noEmit` exits 0 at the end of Task 6!)*

- [ ] **Step 5: Commit**

```bash
git add mobile-app/android/app/google-services.json mobile-app/android/app/src/main/AndroidManifest.xml mobile-app/android/app/src/main/java/com/jobprepnova/app/MainApplication.kt mobile-app/android/app/src/main/java/com/jobprepnova/app/NotificationHelperModule.kt mobile-app/src/api/endpoints.ts mobile-app/src/navigation/types.ts mobile-app/src/store/useNotificationStore.ts mobile-app/src/services/NotificationService.ts mobile-app/src/components/InAppNotificationBanner.tsx mobile-app/src/store/useAuthStore.ts mobile-app/App.tsx mobile-app/src/__tests__/notifications.test.ts
git commit -m "feat(mobile): upgrade Android FCM channels, token sync, and CRM notification deep-linking"
```

---

### Task 7: Mobile `<NotificationBellButton />`, `NotificationsScreen` & Opportunity Deep-Link Dossier Open

**Files:**
- Create: `mobile-app/src/components/ui/NotificationBellButton.tsx`
- Modify: `mobile-app/src/components/ui/ScreenHeader.tsx`
- Modify: `mobile-app/src/screens/crm/DashboardScreen.tsx`
- Create: `mobile-app/src/screens/crm/NotificationsScreen.tsx`
- Modify: `mobile-app/src/navigation/RootNavigator.tsx`
- Modify: `mobile-app/src/screens/crm/OpportunitiesScreen.tsx`
- Modify: `mobile-app/src/__tests__/notifications.test.ts`

**Interfaces:**
- Consumes: `useNotificationStore`, `NotificationService.parseNotificationPayload`, `NotificationService.navigateToTarget`, `ScreenHeader`, `FilterChipBar`, `EmptyState`, `BellIcon` (`src/components/CrmIcons.tsx` or `Icons.tsx`).
- Produces:
  - `<NotificationBellButton tintColor?: string />` displaying `BellIcon` + crimson unread badge (`99+` cap) navigating to `'Notifications'`.
  - `ScreenHeaderProps.hideBell?: boolean` (default `false`; renders `<NotificationBellButton />` beside `rightAction` across all authenticated CRM screens, hidden on `NotificationsScreen` or when `hideBell` is true).
  - `NotificationsScreen` registered in `RootNavigator.tsx` as `<Stack.Screen name="Notifications" component={NotificationsScreen} />`.
  - Deep-link auto-open of the 360° Opportunity Detail Dossier in `OpportunitiesScreen.tsx` when `route.params?.opportunityId` is provided.

- [ ] **Step 1: Add unit tests for category chip filtering & badge formatting in `mobile-app/src/__tests__/notifications.test.ts`**

Add tests for exported pure helpers `formatUnreadBadge(count: number): string | null` (`0 -> null`, `9 -> '9'`, `120 -> '99+'`) and `filterNotificationsByChip(items, chipKey)` (`all`, `unread`, `properties`, `leads`, `pipeline`, `visits_forms`, `whatsapp_ai`).

- [ ] **Step 2: Run `bun test` to verify new tests fail**

Run: `cd mobile-app && bun test src/__tests__/notifications.test.ts`
Expected: FAIL (helpers not yet exported).

- [ ] **Step 3: Implement `NotificationBellButton.tsx`, `NotificationsScreen.tsx`, `ScreenHeader.tsx`, `DashboardScreen.tsx`, `RootNavigator.tsx`, and `OpportunitiesScreen.tsx`**

- Build `NotificationBellButton.tsx` (`formatUnreadBadge`, `useNotificationStore(s => s.unreadCount)`, `useNavigation` -> `navigate('Notifications')`).
- Update `ScreenHeader.tsx` (`hideBell?: boolean`) so right slot renders `<View style={styles.rightActionsRow}>{!hideBell ? <NotificationBellButton ... /> : null}{rightAction}</View>`, and add `<NotificationBellButton />` in `DashboardScreen.tsx` `topRightActions` next to Refresh.
- Build `NotificationsScreen.tsx` (`hideBell` on header, `"Mark all read"` header button when `unreadCount > 0`, filter chips `All`, `Unread`, `Properties`, `Leads`, `Pipeline`, `Visits & Forms`, `WhatsApp & AI`, pull-to-refresh, unread `#FEF2F2` card tint + crimson dot, category badge & relative timestamp, card tap calling `markRead(item.id)` + `NotificationService.navigateToTarget(parseNotificationPayload(...))`, and `"Send Test Alert"` button for instant device verification).
- Register `NotificationsScreen` in `RootNavigator.tsx`.
- In `OpportunitiesScreen.tsx`, read `route.params?.opportunityId`: when present, fetch `GET /opportunities/${opportunityId}` (via existing detail opener) to open the 360° Opportunity Detail Dossier modal and clear the param so back/re-focus doesn't re-trigger infinitely.

- [ ] **Step 4: Run full mobile + backend verification suites**

Run:
- `cd mobile-app && npx tsc --noEmit && bun test`
- `DATABASE_URL=postgresql+asyncpg://u:p@localhost:5432/db PYTHONPATH=backend python3 -m unittest discover -s backend/tests -p "test_staff_notifications*.py" -v`
Expected: `npx tsc --noEmit` = 0 errors, all `bun test` suites PASS, all Python backend notification test suites PASS.

- [ ] **Step 5: Commit**

```bash
git add mobile-app/src/components/ui/NotificationBellButton.tsx mobile-app/src/components/ui/ScreenHeader.tsx mobile-app/src/screens/crm/DashboardScreen.tsx mobile-app/src/screens/crm/NotificationsScreen.tsx mobile-app/src/navigation/RootNavigator.tsx mobile-app/src/screens/crm/OpportunitiesScreen.tsx mobile-app/src/__tests__/notifications.test.ts
git commit -m "feat(mobile): add header NotificationBellButton, NotificationsScreen inbox, and opportunity dossier deep-link"
```
