# Propira Admin Mobile App — Push Notifications & In-App Notification Inbox Design

**Date:** 2027-01-02
**Branch:** `feat/propira-admin-mobile-phase1`
**Status:** Draft (Pending User Approval)

---

## 1. Intent & Why

Propira / Om Shiv sales executives, telecallers, field verifiers, franchise coordinators, and managers work across the field and cannot constantly watch the web admin dashboard. Whenever an actionable CRM event occurs—such as a **new property being assigned to a sales user**, an inbound lead landing on their desk, an opportunity being transferred, a site visit getting scheduled, a website callback/problem arriving, an SLA timer escalating, or an inbound WhatsApp message / AI HITL approval waiting—the responsible staff member must receive:

1. **Immediate Android System Push Notification** (via Firebase Cloud Messaging HTTP v1 on project `propira-c11ef`, package `com.propira.app`)—both in background/quit OS tray and as an in-app Propira-crimson banner when foregrounded—with **1-tap deep-link navigation** straight to the relevant CRM screen/record.
2. **Persistent In-App Notification Bell & Inbox** inside the mobile app (header Bell icon with unread badge count + dedicated `NotificationsScreen` with `All` / `Unread` filters, `Mark All Read`, pull-to-refresh, and tap-to-open target record) so missed or dismissed system pushes remain accessible inside the app.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **End-to-end Staff Push Pipeline:** Device FCM token registration on login/startup, token refresh handling, token deactivation on logout, persistent DB notification storage, and async FCM HTTP v1 push dispatch.
- **Comprehensive CRM Trigger Coverage:** Cover all high-value assignment, verification, follow-up, escalation, intake, and customer-reply events across Properties, Leads, Opportunities, Site Visits, Website Forms (Callbacks/Problems/Inquiries), WhatsApp Inbox, AI HITL Approvals, Project Leads, and Franchise Enquiries.
- **Zero-Regression Safety:** Notification persistence or FCM network failures must **never** crash or roll back the primary CRM transaction (property creation, lead intake, status update, webhook receipt).
- **Accurate Employee Scoping:** Bridge the backend's dual employee identifier convention (`Employee.id` integer PK on `TblProperty.assigned_user_id` vs `Employee.employee_id` string code on `Lead.assigned_to`, `TblOpportunity.assigned_to`, `TblCallback.assigned_user_id`, `SiteVisit.agent_id`) cleanly inside one central notification dispatcher.
- **Native Propira Mobile UX:** Replace legacy exam notification channels, blue accent colors, topic subscriptions, and routes in `mobile-app/` with Propira crimson (`#D7191F`) branding, CRM channels, CRM deep-link routing, and a clean Bell + Notification Center screen.

### Non-Goals
- Public buyer/seller website (`website/`) browser web-push notifications (this design targets Admin/Staff CRM mobile users; `frontend/` web admin can consume `/v1/notifications` later without backend rework).
- Modifying `frontend/` web admin UI in this iteration.
- Re-enabling `Settings` or `Blog` links in `mobile-app/src/components/AdminMenuList.tsx` (explicitly hidden on mobile by user decision).

### Anti-Goals (Failure Conditions Even If Technically Working)
- **Committing Firebase private keys to Git:** The `propira-c11ef` service account JSON contains an RSA private key and must **never** be committed to the repository.
- **Noisy self-notifications or duplicate spam:** If an actor assigns a record to *themselves* during a manual edit (optional: except explicit self-test push) or saves unrelated property fields without changing `assigned_user_id`, do not spam redundant "Property Assigned" pushes on every save; similarly, SLA worker runs must not spam the same lead escalation every 5 minutes once already escalated.
- **Blocking FastAPI responses on Google OAuth/FCM latency:** FCM HTTP calls must execute asynchronously without stalling user-facing API responses if Google's endpoint is slow or credentials are unconfigured in dev/test.

---

## 3. Constraints & Environment

- **Firebase Project Alignment (Verified):**
  - Android client config: `mobile-app/android/app/google-services.json` → `project_id: "propira-c11ef"`, `package_name: "com.propira.app"`.
  - Backend service account: `/Users/mac/Downloads/propira-c11ef-firebase-adminsdk-fbsvc-b5e272dda7.json` → `project_id: "propira-c11ef"`, `client_email: "firebase-adminsdk-fbsvc@propira-c11ef.iam.gserviceaccount.com"`.
- **Credential Loading & Secret Hygiene (Builder Call):**
  - Add `secrets/` and `*firebase-adminsdk*.json` to root `.gitignore` and `backend/.dockerignore` (as appropriate, while allowing mounted volume in Docker).
  - Backend `Settings` (`backend/app/core/config.py`) exposes:
    - `FIREBASE_PROJECT_ID: str = "propira-c11ef"`
    - `FIREBASE_SERVICE_ACCOUNT_PATH: str = ""` (path to JSON file on disk, e.g. `backend/secrets/firebase-service-account.json` locally or `/app/secrets/firebase-service-account.json` in Docker)
    - `FIREBASE_SERVICE_ACCOUNT_JSON: str = ""` (optional raw or base64-encoded JSON string env var for cloud/container deployments without file mounts)
  - Document variables in `.env.example`, `backend/.env.example`, `.env.prod.example`, and `docker-compose.prod.yml`.
  - If neither path nor JSON is configured (e.g., unit tests / CI), in-app `staff_notifications` rows are **still created in DB**, while the FCM push gateway logs a debug/info skip and returns `{"sent": 0, "skipped": True, "reason": "fcm_not_configured"}`.
- **Live Server Deployment Note:**
  - `mobile-app` points to `https://api.propira.com/v1`. After local tests pass, the updated `backend/` and the `propira-c11ef` service account configuration must be deployed to `api.propira.com` for live production pushes to fire.
- **Python Dependencies:**
  - Reuse already-installed `pyjwt>=2.8.0`, `cryptography`, and `httpx>=0.27.0` in `backend/requirements.txt`—no `firebase-admin` / `grpcio` bloat.

---

## 4. Approaches Considered

1. **Approach A (Selected) — Central Notification Hub + Async FCM HTTP v1 (`httpx` + `pyjwt`)**
   - Persist every staff alert in `staff_notifications` + manage device tokens in `staff_device_tokens` via a single `staff_notification_service` (`notify_staff`), and dispatch pushes asynchronously via Google OAuth2 JWT bearer exchange + FCM HTTP v1 (`https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`).
   - *Pros:* Zero new Python dependencies, 100% non-blocking async I/O, unified source of truth for both OS push and In-App Notification Inbox, automatic cleanup of `UNREGISTERED` tokens, reusable by `frontend/` later.
2. **Approach B (Rejected) — `firebase-admin` Python SDK + Threadpool Wrapper**
   - Install `firebase-admin` and wrap synchronous `messaging.send()` inside `asyncio.to_thread()`.
   - *Cons:* Pulls ~40 Google gRPC/protobuf packages into Docker builds and adds threadpool contention inside an async FastAPI app.

---

## 5. Architecture & Detailed Design

### 5.1 Database Schema (`backend/app/models/notifications.py` + Migration `0061_staff_push_notifications.py`)

Registered in `backend/app/db/base.py` and `MIGRATION_STEPS` in `backend/app/db/migrations/runner.py`.

#### Table 1: `staff_device_tokens`
| Column | Type | Constraints / Notes |
|--------|------|---------------------|
| `id` | `Integer` | Primary key, autoincrement |
| `employee_id` | `String(32)` | `ForeignKey("employees.employee_id", ondelete="CASCADE")`, indexed, not null |
| `fcm_token` | `String(512)` | Unique, indexed, not null |
| `platform` | `String(20)` | Default `"android"` (`"android"` \| `"ios"` \| `"web"`) |
| `device_name` | `String(120)` | Nullable (optional model/OS label) |
| `app_version` | `String(32)` | Nullable (e.g. `"1.0.0"`) |
| `is_active` | `Boolean` | Default `True`, indexed |
| `last_seen_at` | `DateTime(timezone=True)` | Updated on every login/token sync |
| `created_at` | `DateTime(timezone=True)` | Default UTC now |
| `updated_at` | `DateTime(timezone=True)` | Default UTC now, onupdate UTC now |

*Token Upsert Rule:* When `POST /v1/notifications/register-token` is called with an `fcm_token` that previously belonged to another employee on the same shared phone, reassign `employee_id` to the currently authenticated `actor.employee_id`, set `is_active = True`, and refresh `last_seen_at`.

#### Table 2: `staff_notifications`
| Column | Type | Constraints / Notes |
|--------|------|---------------------|
| `id` | `Integer` | Primary key, autoincrement |
| `employee_id` | `String(32)` | `ForeignKey("employees.employee_id", ondelete="CASCADE")`, indexed, not null |
| `category` | `String(32)` | Indexed: `"PROPERTY"` \| `"LEAD"` \| `"OPPORTUNITY"` \| `"SITE_VISIT"` \| `"WEBSITE_FORM"` \| `"WHATSAPP"` \| `"AI_AGENT"` \| `"PROJECT"` \| `"FRANCHISE"` \| `"SYSTEM"` |
| `event_type` | `String(64)` | e.g. `"PROPERTY_ASSIGNED"`, `"LEAD_ASSIGNED"`, `"SLA_ESCALATION"` |
| `title` | `String(200)` | Short actionable heading |
| `body` | `Text` | Human-readable summary |
| `target_screen` | `String(64)` | Mobile route key (e.g. `"PropertyForm"`, `"LeadDetail"`, `"OpportunitiesTab"`, `"SiteVisits"`, `"WebsiteForms"`, `"WhatsAppInbox"`, `"AIAgents"`, `"PropertyVerification"`, `"ProjectLeads"`, `"Franchise"`) |
| `target_id` | `String(64)` | Nullable primary entity ID/code (e.g. `"124"`, `"OB-2027-000012"`, `"OPP-2027-000004"`) |
| `payload_json` | `JSON_TYPE` | Additional navigation params (`propertyId`, `leadId`, `opportunityId`, `initialTab`, `mobile`, `channelId`) |
| `dedup_key` | `String(160)` | Nullable, indexed (used by background workers like SLA/follow-up reminders to avoid duplicate spam) |
| `is_read` | `Boolean` | Default `False`, indexed |
| `read_at` | `DateTime(timezone=True)` | Nullable |
| `push_sent` | `Boolean` | Default `False` |
| `created_at` | `DateTime(timezone=True)` | Default UTC now, indexed |

---

### 5.2 Backend FCM HTTP v1 Gateway (`backend/app/services/notifications/fcm_gateway.py`)

- **Credential Loader:** Loads service account dict once (memoized) from `settings.FIREBASE_SERVICE_ACCOUNT_JSON` (raw JSON or base64) or `settings.FIREBASE_SERVICE_ACCOUNT_PATH`.
- **OAuth2 Access Token Cache:** Generates a short-lived RS256 JWT (`iss = client_email`, `scope = "https://www.googleapis.com/auth/firebase.messaging"`, `aud = token_uri`, `exp = now + 3600`) using `jwt.encode()`, exchanges it via `httpx.AsyncClient` against `https://oauth2.googleapis.com/token`, and caches the bearer token in memory until 5 minutes before expiry.
- **Message Payload (`send_to_tokens`):**
  - Sends to `https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`:
    - `notification`: `{"title": title, "body": body}`
    - `data`: stringified key-value dictionary (`notification_id`, `category`, `event_type`, `screen` / `target_screen`, `target_id`, `channel_id`, plus stringified extra params like `lead_id`, `property_id`, `opportunity_id`, `initial_tab`, `mobile`) — FCM `data` values must all be strings!
    - `android`:
      - `priority`: `"HIGH"`
      - `notification`: `{"channel_id": channel_id, "sound": "default", "color": "#D7191F"}` *(Builder Call: omit custom `click_action` so Android uses the default `MainActivity` launcher intent expected by `@react-native-firebase/messaging` `getInitialNotification` / `onNotificationOpenedApp` without requiring a custom manifest intent-filter).*
- **Invalid Token Cleanup:** If FCM responds with HTTP `404` or `errorCode == "UNREGISTERED"` (or `400 INVALID_ARGUMENT` for malformed token), automatically mark that `staff_device_tokens.is_active = False` in DB so future sends skip dead tokens.

---

### 5.3 Central Notification Dispatcher (`backend/app/services/notifications/staff_notification_service.py`)

Provides clean, fault-tolerant async helpers (catching & logging any internal error so caller transactions never fail):

1. `notify_staff(...)`:
   - Accepts recipient target via any combination of:
     - `employee_ids: Sequence[str]` (`Employee.employee_id` codes)
     - `employee_pks: Sequence[int]` (`Employee.id` integer PKs — resolved to active `Employee.employee_id`s)
     - `role_codes: Sequence[str]` (e.g. `["SUPER_ADMIN", "ADMIN", "SALES_MANAGER"]` for broadcast/unassigned alerts)
   - Optional `exclude_employee_id: Optional[str]` (Builder call: when a logged-in actor assigns/transfers something to *another* user, notify the assignee; if `exclude_employee_id` matches a recipient on self-edit, skip unless `allow_self=True`, while keeping `allow_self=True` on auto-assignment, test pushes, and system/webhook events).
   - Optional `dedup_key: Optional[str]` & `dedup_window_seconds: Optional[int] = None`:
     - If `dedup_key` is provided without a window and a `staff_notifications` row for `(employee_id, dedup_key)` already exists (e.g. SLA escalations `sla:{action_type}:{lead_id}`), skip creating a duplicate.
     - If `dedup_window_seconds` is provided (e.g. `60` seconds for back-to-back property verify + status PATCH, or `300` seconds for inbound WhatsApp chat bursts on the same mobile), skip sending a duplicate push if an unread or recent notification with `(employee_id, dedup_key)` exists within that window (updating the existing unread row's `body` and `created_at` when coalescing chat messages).
   - Inserts `staff_notifications` rows (in an isolated session or after flush) and schedules/dispatches FCM push delivery asynchronously (`asyncio.create_task` in live runtime, direct awaitable option for deterministic tests) while respecting `sla_worker.is_quiet_hours` only for background reminder workers (real-time assignments & inbound customer messages always deliver immediately!).

---

### 5.4 Complete CRM Push Trigger Matrix & Coalescing Rules

**Builder Calls on Canonical Entities & Anti-Spam Coalescing:**
1. **`TblProperty` Canonical IDs & Hook Sites (Triggers #1–#4):**
   - Mobile `PropertyForm` and `PropertyVerification` fetch `GET /v1/properties/tbl/{propertyId}` (integer `TblProperty.property_id`). All property notifications resolve and pass integer `TblProperty.property_id` in `payload_json.propertyId` (if a legacy `Property` record has only `propertyid_no` string code, look up `TblProperty.property_id` by `propertyid_no`; if none exists, route to `PropertyVerification` queue root with `propertyId: undefined`).
   - Hook `PROPERTY_ASSIGNED` across **all actual assignment paths**:
     - `auto_assign_property_to_sales` (or its callers in `public_website.submit_public_property`, `ai/seller_draft_collector.py`, `ai/orchestrator.py`)
     - `create_tbl_property` & `update_tbl_property` (when `assigned_user_id` is set or changed to a new non-zero `Employee.id`)
     - `update_tbl_property_status` (`PATCH /v1/properties/tbl/{id}/status`, which Web `PropertyHub` and Mobile `PropertiesScreen` use for manual staff assignment/reassignment when `assigned_user_id` changes!).
   - Suppress duplicate back-to-back status alerts when `verify_and_approve` and `update_tbl_property_status` run sequentially by using `dedup_key=f"prop_status:{tbl_prop_id}:{new_status}"` with `dedup_window_seconds=60`.
2. **Cascading Public Intake Coalescing (Triggers #1, #4, #5, #9, #11):**
   - When `submit_public_property` creates a `TblProperty` and auto-assigns a sales rep in one request: send `PROPERTY_ASSIGNED` (`PropertyForm`) to the assigned sales rep, and send `WEBSITE_PROPERTY_SUBMITTED` (`PropertyVerification`) only to `SUPER_ADMIN` / `ADMIN` (excluding the already-notified sales rep).
   - When `IntakeService.create_website_inquiry` or `CallbackService.create_callback` immediately auto-creates/assigns a `Lead` (which fires `LEAD_ASSIGNED`), do **not** send a second `WEBSITE_INQUIRY_RECEIVED` / `CALLBACK_RECEIVED` notification to the same assignee. Fire `WEBSITE_INQUIRY_RECEIVED` only for unconverted general inquiries, and route `PROBLEM_REPORT` / `FRANCHISEE_REQUEST` to their dedicated `PROBLEM_REPORTED` / `FRANCHISE_APPLICATION_RECEIVED` triggers.
3. **Inbound WhatsApp Chat Coalescing (Trigger #10):**
   - Notify `lead.assigned_to` only when the inbound message matches a tracked CRM `Lead` / `TblOpportunity` / `TblCallback` (do not spam `SUPER_ADMIN` on every untracked AI bot message before a lead exists, unless an AI agent escalates to HITL via `AI_APPROVAL_REQUIRED`).
   - Coalesce rapid multi-message bursts (e.g. customer sending 5 property photos) using `dedup_key=f"wa_in:{normalized_mobile}"` with `dedup_window_seconds=300` (5 minutes): if an unread notification for that mobile already exists within 5 minutes, update its preview text without buzzing the phone repeatedly.

| # | Module | Event (`event_type`) | Where Hooked | Recipient(s) | Android Channel | Mobile Deep-Link (`target_screen` + params) |
|---|--------|----------------------|--------------|--------------|-----------------|---------------------------------------------|
| 1 | **Properties** | `PROPERTY_ASSIGNED` — New property auto-assigned or manually assigned/reassigned to a sales user | `auto_assign_property_to_sales` callers (`public_website.py`, `seller_draft_collector.py`, `orchestrator.py`) + `create_tbl_property`, `update_tbl_property`, and `update_tbl_property_status` (when `assigned_user_id` changes) in `property_service.py` | Assigned Sales `Employee` (`employee_pks=[prop.assigned_user_id]`) | `propira_assignments` | `PropertyForm` (`{ propertyId: tbl_prop.property_id, mode: 'edit' }`) |
| 2 | **Properties** | `PROPERTY_VERIFICATION_ASSIGNED` — Field/tele-verifier assigned to verify a property | `assign_verifier` in `verification_service.py` | Verifier (`employee_ids=[verifier_emp_id]`) | `propira_assignments` | `PropertyVerification` (`{ propertyId: resolved_tbl_property_id }`) |
| 3 | **Properties** | `PROPERTY_STATUS_CHANGED` — Property approved/live, rejected, or verification completed | `update_tbl_property_status` in `property_service.py` & `verify_and_approve` in `verification_service.py` (60s dedup window) | Assigned Sales `Employee` (`prop.assigned_user_id`, excluding actor if self) | `propira_alerts` | `PropertyForm` (`{ propertyId: tbl_prop.property_id, mode: 'edit' }`) |
| 4 | **Properties** | `WEBSITE_PROPERTY_SUBMITTED` — Public owner/broker posts a new quick/portal property needing review | `submit_public_property` (`public_website.py`), `create_property` & `create_quick_listing` (`property_service.py`) | `SUPER_ADMIN` / `ADMIN` (excluding auto-assigned sales rep who already gets `#1`) | `propira_assignments` | `PropertyVerification` (`{ propertyId: resolved_tbl_property_id }`) |
| 5 | **Leads** | `LEAD_ASSIGNED` / `LEAD_REASSIGNED` — New inbound lead (manual, website, Meta Ads, WhatsApp, voice) assigned or existing lead reassigned | `create_or_dedup_lead` in `intake_service.py` & manual create/reassign endpoints in `leads.py` | Assigned `Employee` (`employee_ids=[lead.assigned_to]`) | `propira_assignments` | `LeadDetail` (`{ leadId: lead.lead_id }`) |
| 6 | **Leads (SLA)** | `SLA_UNTOUCHED_REMINDER` & `SLA_MANAGER_ESCALATION` / `SLA_HOT_LEAD_ESCALATION` | `process_sla_escalations` in `sla_worker.py` (with `dedup_key=f"sla:{action_type}:{lead.lead_id}"`) | Reminder → `lead.assigned_to`; Escalation → rep's `reporting_to` (fallback `SUPER_ADMIN`) | `propira_alerts` | `LeadDetail` (`{ leadId: lead.lead_id }`) |
| 7 | **Opportunities** | `OPPORTUNITY_ASSIGNED` / `OPPORTUNITY_TRANSFERRED` — Opportunity created for or transferred to staff | `OpportunityService.create_opportunity`, `transfer_opportunity`, and lead/callback → opportunity conversion in `opportunity_service.py` / `leads.py` | Assigned `Employee` (`employee_ids=[opp.assigned_to]`) | `propira_assignments` | `OpportunitiesTab` (`{ opportunityId: opp.opportunity_id }`) |
| 8 | **Site Visits** | `SITE_VISIT_SCHEDULED` / `SITE_VISIT_UPDATED` — Site visit booked or rescheduled/completed | `create_site_visit` & `update_site_visit_outcome` in `site_visits.py` | Assigned visit `agent_id` (and `lead.assigned_to` if different) | `propira_assignments` | `SiteVisits` |
| 9 | **Website Forms** | `CALLBACK_RECEIVED` / `CALLBACK_TRANSFERRED`, `PROBLEM_REPORTED`, `WEBSITE_INQUIRY_RECEIVED` | `CallbackService.create_callback` & `transfer_callback`, `ProblemService` / public problem submit, `IntakeService.create_website_inquiry` (only when not already emitting `#5` to same rep) | Assigned `Employee` (if assigned) or `SUPER_ADMIN` / `TELECALLER` / `SALES_MANAGER` | `propira_assignments` | `WebsiteForms` (`{ initialTab: 'callbacks' \| 'problems' \| 'inquiries' }`) |
| 10 | **WhatsApp & AI** | `WHATSAPP_INBOUND_MESSAGE` — Tracked CRM lead/client sends a WhatsApp reply (5m coalesced); `AI_APPROVAL_REQUIRED` — AI agent queues a HITL approval action | Inbound WhatsApp webhook handler in `ai_webhooks.py` & HITL queue creation in `backend/app/services/ai/` | WhatsApp → `lead.assigned_to`; AI Approval → `SUPER_ADMIN` / `ADMIN` | `propira_messages` | `WhatsAppInbox` (`{ mobile }`) / `AIAgents` (`{ initialTab: 'approvals' }`) |
| 11 | **Projects & Franchise** | `PROJECT_ENQUIRY_RECEIVED` & `FRANCHISE_APPLICATION_RECEIVED` | Public project enquiry submit (`projects.py` / `public_website.py`) & franchise enquiry/application submit (`franchise.py` / `public_website.py`) | Assigned rep or `SUPER_ADMIN` / `ADMIN` | `propira_assignments` | `ProjectLeads` / `Franchise` |

---

### 5.5 Backend REST API (`backend/app/api/v1/endpoints/notifications.py`)

Mounted under `/v1/notifications` in `backend/app/main.py` (authenticated via `actor: Employee = Depends(get_current_employee)`):

1. `POST /v1/notifications/register-token`
   - Body: `{ "fcm_token": str, "platform": "android" | "ios" | "web", "device_name"?: str, "app_version"?: str }`
   - Upserts `staff_device_tokens` for `actor.employee_id`. Returns `{ "success": True, "token_id": int, "fcm_configured": bool }`.
2. `POST /v1/notifications/unregister-token`
   - Body: `{ "fcm_token": str }`
   - Marks matching `staff_device_tokens.is_active = False` for `actor.employee_id`. Returns `{ "success": True }`.
3. `GET /v1/notifications`
   - Query: `unread_only: bool = False`, `category: Optional[str] = None`, `limit: int = 30`, `offset: int = 0`
   - Returns `{ "items": [...], "total": int, "unread_count": int }` scoped strictly to `actor.employee_id`, ordered `created_at DESC`.
4. `GET /v1/notifications/unread-count`
   - Lightweight badge endpoint: returns `{ "unread_count": int }` for `actor.employee_id`.
5. `POST /v1/notifications/{notification_id}/read`
   - Marks single notification `is_read = True`, `read_at = now` for `actor.employee_id`. Returns `{ "success": True, "unread_count": int }`.
6. `POST /v1/notifications/read-all`
   - Marks all unread notifications for `actor.employee_id` as read. Returns `{ "success": True, "marked_count": int, "unread_count": 0 }`.
7. `POST /v1/notifications/test`
   - Sends a self-test notification (`allow_self=True`, category `"SYSTEM"`, event `"TEST_PUSH"`) to `actor.employee_id` so staff/admins can verify push delivery on their device in 1 tap from the Notifications screen!

---

### 5.6 Mobile App Architecture (`mobile-app/`)

#### 1. Native Android Channels & Branding
- **[MainApplication.kt](file:///Applications/XAMPP/xamppfiles/htdocs/om_shiv/mobile-app/android/app/src/main/java/com/jobprepnova/app/MainApplication.kt):**
  - Create 3 CRM notification channels (high importance, sound + vibration enabled):
    - `propira_assignments` — *"Assignments & Leads"* (New properties, leads, opportunities, site visits, forms)
    - `propira_alerts` — *"SLA & Status Alerts"* (SLA reminders, escalations, property verification approvals)
    - `propira_messages` — *"WhatsApp & AI Alerts"* (Customer WhatsApp replies & AI approvals)
- **[AndroidManifest.xml](file:///Applications/XAMPP/xamppfiles/htdocs/om_shiv/mobile-app/android/app/src/main/AndroidManifest.xml):**
  - Update `com.google.firebase.messaging.default_notification_channel_id` from `propira_exams_v2` to `propira_assignments`.
- **[NotificationHelperModule.kt](file:///Applications/XAMPP/xamppfiles/htdocs/om_shiv/mobile-app/android/app/src/main/java/com/jobprepnova/app/NotificationHelperModule.kt) & Deep-Link `PendingIntent` (Builder Call):**
  - Route `channelId` to `propira_assignments` / `propira_alerts` / `propira_messages`, update accent color from legacy blue `0xFF1865F2` to Propira crimson `0xFFD7191F`, and update fallback text from `"New study update available."` to `"Tap to view update in Propira CRM."`.
  - Expand `showLocalNotification(title, body, channelId, deepLinkUri)` (keeping a 3-arg overload or nullable 4th arg) so when `deepLinkUri` (e.g. `propira://notifications`, `propira://leads/OB-2027-000012`, `propira://property/124`) is passed from foreground `onMessage`, the Android `PendingIntent` fires `Intent(Intent.ACTION_VIEW, Uri.parse(deepLinkUri), reactContext, MainActivity::class.java)`—ensuring tapping a foreground-posted system-tray notification deep-links into React Navigation (`App.tsx` `linking` config) instead of merely foregrounding the app.

#### 2. `NotificationService.ts` & Auth Lifecycle (`App.tsx` + `useAuthStore.ts` + `useNotificationStore.ts`)
- Remove legacy exam topics (`all_users`, `exams`, `daily_quiz`, `current_affairs`) and legacy routes (`QuizTab`, `ExamDetail`, `WaitingRoom`, `TestResult`, `AdmitCard`).
- Subscribe only to optional CRM broadcast topic `propira_staff_all` (non-sensitive system announcements; all user-specific CRM data travels strictly via per-employee device tokens!).
- **`syncTokenWithBackend()`:** Posts `{ fcm_token, platform: Platform.OS, app_version: '1.0.0' }` to `POST /v1/notifications/register-token` (`ADMIN_ENDPOINTS.NOTIFICATIONS.REGISTER_TOKEN`) whenever `isAuthenticated` becomes `true` and whenever `messaging().onTokenRefresh(...)` fires while authenticated.
- **`unregisterTokenFromBackend()`:** Called right before clearing token on explicit user `logout()` so a logged-out phone stops receiving staff CRM alerts!
- **`useNotificationStore` (Zustand):**
  - Holds `unreadCount`, `items`, `loading`, `fetchUnreadCount()`, `fetchNotifications()`, `markRead(id)`, `markAllRead()`, `incrementUnread()`.
  - Foreground FCM listener (`messaging().onMessage`) automatically increments `unreadCount` (and prepends/refreshes list), triggers the Propira-crimson `InAppNotificationBanner` + Android heads-up tray notification.
- **`parseNotificationPayload(data)` Deep-Link Mapper:**
  - Maps `target_screen` / `screen` + `target_id` / params cleanly to `RootStackParamList`:
    - `PropertyForm` → `navigationRef.navigate('PropertyForm', { propertyId, mode: 'edit' })`
    - `PropertyVerification` → `navigationRef.navigate('PropertyVerification', { propertyId })`
    - `PropertiesTab` → `navigationRef.navigate('MainTabs', { screen: 'PropertiesTab' })`
    - `LeadDetail` → `navigationRef.navigate('LeadDetail', { leadId })`
    - `LeadsTab` → `navigationRef.navigate('MainTabs', { screen: 'LeadsTab' })`
    - `OpportunitiesTab` → `navigationRef.navigate('MainTabs', { screen: 'OpportunitiesTab', params: { opportunityId } })` *(OpportunitiesScreen auto-opens the 360° Opportunity Detail Dossier when `route.params?.opportunityId` is passed!)*
    - `SiteVisits` → `navigationRef.navigate('SiteVisits')`
    - `WebsiteForms` → `navigationRef.navigate('WebsiteForms', { initialTab })`
    - `WhatsAppInbox` → `navigationRef.navigate('WhatsAppInbox', { mobile })`
    - `AIAgents` → `navigationRef.navigate('AIAgents', { initialTab: 'approvals' })`
    - `ProjectLeads` → `navigationRef.navigate('ProjectLeads')`
    - `Franchise` → `navigationRef.navigate('Franchise')`
    - Fallback → `Notifications` screen.

#### 3. In-App Banner, Bell Icon & `NotificationsScreen.tsx`
- **[InAppNotificationBanner.tsx](file:///Applications/XAMPP/xamppfiles/htdocs/om_shiv/mobile-app/src/components/InAppNotificationBanner.tsx):**
  - Update border accent from legacy blue `#1865F2` to `colors.primary` (`#D7191F`) and category icon tint to Propira crimson.
- **Reusable `<NotificationBellButton />` component:**
  - Shows crisp `BellIcon` + crimson pill badge (`99+` cap when `unreadCount > 0`), tapping navigates to `Notifications`.
  - Placed in `DashboardScreen` executive top bar (next to Refresh) **and** inside `ScreenHeader` (automatically shown alongside any `rightAction` unless `hideBell` is passed, e.g. on `NotificationsScreen` itself!) so the Bell icon is accessible across the entire app!
- **`NotificationsScreen.tsx` (`RootStackParamList.Notifications`):**
  - Header: `"Notifications"` with subtitle `"Real-time CRM alerts & assignments"` + `"Mark all read"` action button.
  - Filter chips: `All`, `Unread (N)`, `Properties`, `Leads`, `Pipeline`, `Visits & Forms`, `WhatsApp & AI`.
  - Native card list: Category icon badge (color-coded), bold title, 2-line body summary, relative timestamp (`2m ago`, `Yesterday`), crimson unread indicator dot + soft `#FEF2F2` tint on unread cards.
  - Tapping a card marks it read (`POST /v1/notifications/{id}/read`) and deep-links directly to the target screen/record!
  - Includes a subtle **"Send Test Notification"** action in the empty state / top bar overflow for admins/staff to verify device push permissions & delivery anytime.

---

## 6. What Is Left to the Builder

- Exact SQLite/PostgreSQL DDL column nuances in migration `0061_staff_push_notifications.py` (using `Base.metadata.create_all(..., tables=[...], checkfirst=True)` consistent with `0056_tbl_whatsapp_messages.py`).
- Exact wording/formatting of individual notification titles and bodies (keep crisp, human-readable, include entity code like `OP-2027-00012` or `OB-2027-00008` + locality/client name, and mask phone numbers when appropriate).
- Polling/refresh cadence for `unreadCount` (refresh on login, on `AppState` resume to `active`, on `NotificationsScreen` focus, and on foreground FCM event—no battery-draining tight timer loops).
- Unit & integration test structure across `backend/tests/test_staff_notifications.py` and `mobile-app/src/__tests__/notifications.test.ts`.

