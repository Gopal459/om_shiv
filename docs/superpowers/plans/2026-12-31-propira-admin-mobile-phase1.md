# Propira (Om Shiv) Admin Mobile App — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform `mobile-app/` into a dedicated native Propira (Om Shiv) Admin & Staff CRM mobile app connected to `https://api.propira.com/v1`, shipping Phase 1 (Auth/2FA, Role Permissions, Native Navigation Shell, Dashboard, Leads & Lead Detail, Opportunities, Properties + Form + Verification + Recycle Bin, Website Forms, Site Visits, and WhatsApp Team Inbox).

**Architecture:** Clean React Native 0.77.3 + TypeScript architecture using Axios against `https://api.propira.com/v1`, Zustand (`useAuthStore`) with `AsyncStorage` persistence, and React Navigation 7 (Native Stack + 5-tab Custom Bottom Dock + More Hub). Every module enforces the exact role/permission schema from `frontend/src/utils/permissions.ts` and uses reusable mobile-first UI primitives styled with Propira's website palette (`#D7191F`, `#B51419`, `#1E1E1E`, `#F7F7F8`, `#FFFFFF`).

**Tech Stack:** React Native 0.77.3, TypeScript 5.6, React Navigation 7, Zustand 5, Axios, AsyncStorage, `react-native-svg`, `react-native-vector-icons`, Bun Test (`bun test`) + `tsc --noEmit`.

**Spec:** [2026-12-31-propira-admin-mobile-app-design.md](file:///Applications/XAMPP/xamppfiles/htdocs/om_shiv/docs/superpowers/specs/2026-12-31-propira-admin-mobile-app-design.md)

## Global Constraints
- API base URL MUST be `https://api.propira.com/v1` (media base `https://api.propira.com`), never `/api/v1` or `127.0.0.1`.
- Brand colors MUST match the Propira website (`primary: #D7191F`, `primaryDark: #B51419`, `accent: #1E1E1E`, `background: #F7F7F8`, `card: #FFFFFF`, soft red tint `#FEF2F2`).
- Every screen and mutating action MUST respect `canAccessNavItem` / `hasPermission` / `isSuperAdmin` from `src/utils/permissions.ts`.
- Mobile-first native UI only: no WebViews, no cramped multi-column web tables, no desktop hover interactions.
- Zero TypeScript errors (`npx tsc --noEmit`) and all unit tests (`bun test`) passing before completing any task.

## Review Focus
1. **Expired/401 session mid-action:** When any API call returns `401` (except login/OTP endpoints), token and user state MUST clear immediately and navigate cleanly to `Login` without looping or crashing (pinned in Task 1).
2. **Restricted role attempting gated screen/action:** A non-`SUPER_ADMIN` user without permission for a module/action MUST not see that nav tile/action button, and `canAccessRoute`/`hasPermission` MUST return `false` safely even when `user.permissions` is `null` or `{}` (pinned in Task 2).
3. **Malformed/empty API payloads:** Backend endpoints returning `{ items: [] }`, `{ data: [] }`, or missing optional fields (`mobile: null`, `budget: null`) MUST render safe fallbacks (`—`, `EmptyState`) instead of throwing `TypeError` (pinned in Tasks 5–10).
4. **Invalid/blank phone numbers on Call & WhatsApp actions:** Tapping Call or WhatsApp when a lead/callback has a blank or formatted phone string (`+91 98765-43210`) MUST sanitize digits cleanly and gracefully alert if empty instead of opening a broken `tel:`/`wa.me` URL (pinned in Task 6).
5. **Role-based initial landing route:** `VERIFICATION_OFFICER` MUST land on Verifications and `FRANCHISEE_AGENT` on its portal/fallback, while `SUPER_ADMIN` and standard staff land on Dashboard (pinned in Task 4).

---

### Task 1: Propira API Client, Endpoints Registry & Admin Auth Store

**Files:**
- Modify: `mobile-app/src/api/client.ts`
- Modify: `mobile-app/src/api/endpoints.ts`
- Modify: `mobile-app/src/types/auth.ts`
- Modify: `mobile-app/src/store/useAuthStore.ts`
- Test: `mobile-app/__tests__/apiClient.test.ts`
- Test: `mobile-app/__tests__/authStore.test.ts`

**Interfaces:**
- Produces:
  - `apiClient: AxiosInstance`, `getBaseUrl(): string`, `getMediaBaseUrl(): string`, `resolveMediaUrl(path?: string | null): string | null`, `setAuthToken(token: string | null): void`, `clearAuthToken(): void`
  - `ADMIN_ENDPOINTS` constant map for all Phase 1 `/v1/...` routes
  - `AdminUser` interface (`id`, `name`, `email`, `mobile`, `role`, `employee_id`, `permissions?: Record<string, string[]> | null`, `is_active?: boolean`)
  - `useAuthStore` with `{ token, user, isAuthenticated, isHydrated, setAuth, updateUser, hydrateAuth, logout }`

- [ ] **Step 1: Write failing tests for Propira `/v1` API client & Admin auth store**
  - Update `mobile-app/__tests__/apiClient.test.ts` to assert `getBaseUrl() === 'https://api.propira.com/v1'`, `getMediaBaseUrl() === 'https://api.propira.com'`, `ADMIN_ENDPOINTS.AUTH.LOGIN === '/auth/admin/login'`, `ADMIN_ENDPOINTS.AUTH.ME === '/auth/admin/me'`, and 401 session clearing behavior.
  - Update `mobile-app/__tests__/authStore.test.ts` to test `setAuth`, `updateUser`, `logout`, and `permissions` storage.
- [ ] **Step 2: Run tests to verify they fail**
  - Run: `cd mobile-app && bun test __tests__/apiClient.test.ts __tests__/authStore.test.ts`
  - Expected: FAIL on old `/api/v1` base URL and missing `ADMIN_ENDPOINTS`.
- [ ] **Step 3: Implement `client.ts`, `endpoints.ts`, `types/auth.ts`, and `useAuthStore.ts`**
  - Set `currentBaseUrl = 'https://api.propira.com/v1'` in `client.ts`, strip `/v1` in `getMediaBaseUrl()`, skip auto-logout on 401 for `/auth/admin/login` and `/auth/verify-otp`.
  - Define `ADMIN_ENDPOINTS` for Auth, Dashboard, Leads, Opportunities, Callbacks/Website Forms, Properties, Verification, Recycle Bin, Site Visits, WhatsApp Inbox, AI Consent, Staff/Assignees.
  - Implement `AdminUser` type and `useAuthStore` persisting `access_token` and `admin_user` in `AsyncStorage`.
- [ ] **Step 4: Run tests and TypeScript check**
  - Run: `cd mobile-app && bun test __tests__/apiClient.test.ts __tests__/authStore.test.ts`
  - Expected: PASS.

---

### Task 2: Role & Module Permission Engine

**Files:**
- Create: `mobile-app/src/utils/permissions.ts`
- Test: `mobile-app/__tests__/permissions.test.ts`

**Interfaces:**
- Consumes: `AdminUser` from `src/types/auth.ts`
- Produces: `isSuperAdmin(user)`, `hasPermission(user, moduleKey, permKey?)`, `hasAnyPermission(user, checks)`, `canAccessNavItem(user, navId)`, `canAccessSubItem(user, navId, subPath)`, `getHomeRouteForRole(user)`

- [ ] **Step 1: Write failing tests in `mobile-app/__tests__/permissions.test.ts`**
  - Test `SUPER_ADMIN` bypass, `null`/`{}` permissions safely returning `false`, granular action permissions (`leads: ['view_assigned', 'call_log']`), `canAccessNavItem`, and `getHomeRouteForRole` for `VERIFICATION_OFFICER`, `FRANCHISEE_AGENT`, and `SUPER_ADMIN`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd mobile-app && bun test __tests__/permissions.test.ts`
  - Expected: FAIL (module not found).
- [ ] **Step 3: Implement `mobile-app/src/utils/permissions.ts`**
  - Port the exact permission rules from `frontend/src/utils/permissions.ts` without `localStorage` dependency, plus `getHomeRouteForRole(user)`.
- [ ] **Step 4: Run test to verify it passes**
  - Run: `cd mobile-app && bun test __tests__/permissions.test.ts`
  - Expected: PASS.

---

### Task 3: Shared Native UI Kit & Formatting Helpers

**Files:**
- Create: `mobile-app/src/utils/formatters.ts`
- Create: `mobile-app/src/components/ui/ScreenHeader.tsx`
- Create: `mobile-app/src/components/ui/StatCard.tsx`
- Create: `mobile-app/src/components/ui/FilterChipBar.tsx`
- Create: `mobile-app/src/components/ui/SearchBar.tsx`
- Create: `mobile-app/src/components/ui/StatusBadge.tsx`
- Create: `mobile-app/src/components/ui/EmptyState.tsx`
- Create: `mobile-app/src/components/ui/ActionSheetModal.tsx`
- Create: `mobile-app/src/components/ui/index.ts`
- Test: `mobile-app/__tests__/formatters.test.ts`

**Interfaces:**
- Produces:
  - `sanitizePhone(raw?: string | null): string`, `buildTelUrl(raw?: string | null): string | null`, `buildWhatsAppUrl(raw?: string | null, text?: string): string | null`, `formatInrPrice(price?: number | null): string`, `formatRelativeDate(iso?: string | null): string`, `safeList<T>(res: any, keys?: string[]): T[]`
  - Native UI components (`ScreenHeader`, `StatCard`, `FilterChipBar`, `SearchBar`, `StatusBadge`, `EmptyState`, `ActionSheetModal`) using Propira theme tokens.

- [ ] **Step 1: Write failing tests in `mobile-app/__tests__/formatters.test.ts`**
  - Test `sanitizePhone('+91 98765-43210') === '919876543210'`, `buildTelUrl('') === null`, `buildWhatsAppUrl('9876543210', 'Hi')`, `formatInrPrice(12500000) === '₹1.25 Cr'`, `safeList({ items: [1, 2] })` and `safeList(null) === []`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd mobile-app && bun test __tests__/formatters.test.ts`
  - Expected: FAIL.
- [ ] **Step 3: Implement `formatters.ts` and `src/components/ui/*`**
  - Implement all formatters + clean, touch-friendly React Native UI primitives with Propira red/charcoal/white styling.
- [ ] **Step 4: Run test to verify it passes**
  - Run: `cd mobile-app && bun test __tests__/formatters.test.ts`
  - Expected: PASS.

---

### Task 4: Admin Auth Flow (Splash + Login/OTP) & Native Navigation Shell

**Files:**
- Modify: `mobile-app/src/screens/SplashScreen.tsx`
- Create: `mobile-app/src/screens/auth/AdminLoginScreen.tsx`
- Create: `mobile-app/src/screens/MoreHubScreen.tsx`
- Modify: `mobile-app/src/navigation/types.ts`
- Modify: `mobile-app/src/navigation/tabBarHelpers.ts`
- Modify: `mobile-app/src/navigation/CustomTabBar.tsx`
- Modify: `mobile-app/src/navigation/BottomTabNavigator.tsx`
- Modify: `mobile-app/src/navigation/RootNavigator.tsx`
- Modify: `mobile-app/App.tsx`
- Test: `mobile-app/__tests__/bottomTab.test.ts`

**Interfaces:**
- Consumes: `useAuthStore`, `ADMIN_ENDPOINTS`, `canAccessNavItem`, `getHomeRouteForRole`, `ScreenHeader`
- Produces:
  - `RootStackParamList` (`Splash`, `Login`, `MainTabs`, `LeadDetail`, `PropertyForm`, `PropertyVerification`, `RecycleBin`, `WebsiteForms`, `SiteVisits`, `WhatsAppInbox`)
  - `MainTabParamList` (`DashboardTab`, `LeadsTab`, `OpportunitiesTab`, `PropertiesTab`, `MoreTab`)
  - `AdminLoginScreen` supporting Email/Password (`/v1/auth/admin/login`) and Mobile OTP (`/v1/auth/request-otp` + `/v1/auth/verify-otp`)

- [ ] **Step 1: Update `mobile-app/__tests__/bottomTab.test.ts` for the 5 Propira CRM tabs**
  - Assert routes: `DashboardTab`, `LeadsTab`, `OpportunitiesTab`, `PropertiesTab`, `MoreTab`, with Propira crimson gradient `['#D7191F', '#B51419']`.
- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd mobile-app && bun test __tests__/bottomTab.test.ts`
  - Expected: FAIL on old exam tab names.
- [ ] **Step 3: Implement `AdminLoginScreen`, `MoreHubScreen`, updated `SplashScreen`, and Navigation Shell**
  - Update `SplashScreen` to hydrate `useAuthStore` + `/v1/auth/admin/me` and route to `Login` if unauthenticated or `MainTabs` (with role-based initial tab/screen) if authenticated.
  - Build `AdminLoginScreen` with Propira logo, Password / OTP segmented mode switcher, error banners, loading states, and `KeyboardAvoidingView`.
  - Build `MoreHubScreen` with user profile header card (name, role badge, employee ID), permission-filtered Phase 1 module tiles (Website Forms, Site Visits, WhatsApp Inbox, Property Verifications, Recycle Bin), Phase 2 upcoming roadmap section, and Sign Out button.
  - Wire `BottomTabNavigator`, `CustomTabBar`, `RootNavigator`, and `App.tsx` (removing legacy exam-screen dependencies from navigation).
- [ ] **Step 4: Run tests**
  - Run: `cd mobile-app && bun test __tests__/bottomTab.test.ts`
  - Expected: PASS.

---

### Task 5: Native Admin Dashboard Screen

**Files:**
- Create: `mobile-app/src/screens/crm/DashboardScreen.tsx`

**Interfaces:**
- Consumes: `apiClient`, `ADMIN_ENDPOINTS.DASHBOARD`, `useAuthStore`, `canAccessNavItem`, `StatCard`, `ScreenHeader`
- Produces: `DashboardScreen` showing live KPI metrics (`/v1/admin/dashboard/stats`, `/v1/admin/dashboard/reports`, `/v1/auth/admin/governance-tracking`), quick-access module cards filtered by permissions, pull-to-refresh, and graceful empty/error handling.

- [ ] **Step 1: Implement `DashboardScreen.tsx`**
  - Fetch stats/reports in parallel with safe fallback parsing (`Promise.allSettled`).
  - Render greeting header with Propira logo + role pill, 2×2 KPI metric grid (Total Leads, Active Properties, Open Opportunities, Site Visits / Callbacks), quick action shortcuts to Leads, Properties, Website Forms, Site Visits, WhatsApp Inbox, and recent activity/governance summary cards.
- [ ] **Step 2: Verify TypeScript compilation**
  - Run: `cd mobile-app && npx tsc --noEmit`
  - Expected: 0 errors in `DashboardScreen.tsx`.

---

### Task 6: Leads CRM (`LeadsScreen` & `LeadDetailScreen`)

**Files:**
- Create: `mobile-app/src/screens/crm/LeadsScreen.tsx`
- Create: `mobile-app/src/screens/crm/LeadDetailScreen.tsx`

**Interfaces:**
- Consumes: `apiClient`, `ADMIN_ENDPOINTS.LEADS`, `hasPermission`, `sanitizePhone`, `buildTelUrl`, `buildWhatsAppUrl`, `FilterChipBar`, `SearchBar`, `ActionSheetModal`, `StatusBadge`
- Produces:
  - `LeadsScreen`: Segmented Buy/Rent/PG filter, stage filter chips (`NEW`, `CONTACTED`, `SITE_VISIT`, `NEGOTIATION`, `CLOSED`, `LOST`), search bar, pull-to-refresh, lead cards with one-tap Call (`tel:`), WhatsApp (`wa.me`), and tap-to-open `LeadDetailScreen`.
  - `LeadDetailScreen`: Full lead profile, requirement/budget/locality summary, stage update sheet (`/v1/leads/:id/stage`), call/note log sheet (`/v1/leads/:id/log-action`), reassign staff sheet (`/v1/leads/:id/assign`, `/v1/leads/assignees`), WhatsApp consent toggle (`/v1/ai/consent/opt-in` & `opt-out`), and activity timeline.

- [ ] **Step 1: Implement `LeadsScreen.tsx` and `LeadDetailScreen.tsx`**
  - Enforce `leads` permissions (`call_log`, `whatsapp`, `edit_stage`, `reassign`, `create`) on every action button.
- [ ] **Step 2: Verify TypeScript compilation**
  - Run: `cd mobile-app && npx tsc --noEmit`
  - Expected: 0 errors.

---

### Task 7: Opportunities Pipeline (`OpportunitiesScreen`)

**Files:**
- Create: `mobile-app/src/screens/crm/OpportunitiesScreen.tsx`

**Interfaces:**
- Consumes: `apiClient`, `ADMIN_ENDPOINTS.OPPORTUNITIES`, `hasPermission`, `FilterChipBar`, `SearchBar`, `ActionSheetModal`, `StatCard`
- Produces: `OpportunitiesScreen` with 7 tab chips (`new`, `today`, `open`, `missing`, `in_progress`, `closed`, `all`), dashboard KPI strip (`/v1/opportunities/dashboard`), opportunity cards with one-tap Call, Reschedule Follow-up sheet, Transfer/Reassign sheet, Status/Deal update sheet, and Create Opportunity modal.

- [ ] **Step 1: Implement `OpportunitiesScreen.tsx`**
  - Wire `/v1/opportunities/dashboard`, `/v1/opportunities`, `/v1/opportunities/:id`, and `/v1/leads/assignees` with permission-gated actions.
- [ ] **Step 2: Verify TypeScript compilation**
  - Run: `cd mobile-app && npx tsc --noEmit`
  - Expected: 0 errors.

---

### Task 8: Properties Inventory, Add/Edit Form, 7-Step Verification & Recycle Bin

**Files:**
- Create: `mobile-app/src/screens/crm/PropertiesScreen.tsx`
- Create: `mobile-app/src/screens/crm/PropertyFormScreen.tsx`
- Create: `mobile-app/src/screens/crm/PropertyVerificationScreen.tsx`
- Create: `mobile-app/src/screens/crm/RecycleBinScreen.tsx`

**Interfaces:**
- Consumes: `apiClient`, `ADMIN_ENDPOINTS.PROPERTIES`, `resolveMediaUrl`, `formatInrPrice`, `hasPermission`, `FilterChipBar`, `ActionSheetModal`
- Produces:
  - `PropertiesScreen`: 7 status chips (`new_assign`, `verify_live`, `verification_done`, `expired`, `sold`, `request_live`, `deleted`), property cards with thumbnail, INR price, locality, status badge, quick Live/Offline/Sold/Delete actions (`/v1/properties/tbl/:id/status`), FAB to `PropertyFormScreen`.
  - `PropertyFormScreen`: Mobile-friendly Add/Edit property form (`/v1/properties/create`, `/v1/properties/tbl/:id`).
  - `PropertyVerificationScreen`: Pending verification queue with 7-step checklist modal and Approve/Reject action (`/v1/properties/:id/verify-and-approve`).
  - `RecycleBinScreen`: Deleted properties list with Restore action (`/v1/admin/recycle-bin`, `/v1/admin/properties/:id/recycle-bin-restore`).

- [ ] **Step 1: Implement `PropertiesScreen.tsx`, `PropertyFormScreen.tsx`, `PropertyVerificationScreen.tsx`, and `RecycleBinScreen.tsx`**
- [ ] **Step 2: Verify TypeScript compilation**
  - Run: `cd mobile-app && npx tsc --noEmit`
  - Expected: 0 errors.

---

### Task 9: Website Forms Hub (`WebsiteFormsScreen`)

**Files:**
- Create: `mobile-app/src/screens/crm/WebsiteFormsScreen.tsx`

**Interfaces:**
- Consumes: `apiClient`, `ADMIN_ENDPOINTS.CALLBACKS`, `hasPermission`, `FilterChipBar`, `SearchBar`, `ActionSheetModal`
- Produces: `WebsiteFormsScreen` with segmented tabs (`Callbacks`, `Problems`, `Inquiries`), dashboard counters (`/v1/callbacks/dashboard`), cards with one-tap Call, Log Connection, Reschedule Follow-up, Transfer to Employee, Status Lock/Reopen, and Convert to Lead (`/v1/callbacks`, `/v1/callbacks/:id`, `/v1/callbacks/assignees`).

- [ ] **Step 1: Implement `WebsiteFormsScreen.tsx`**
- [ ] **Step 2: Verify TypeScript compilation**
  - Run: `cd mobile-app && npx tsc --noEmit`
  - Expected: 0 errors.

---

### Task 10: Site Visits & WhatsApp Team Inbox + Full Verification

**Files:**
- Create: `mobile-app/src/screens/crm/SiteVisitsScreen.tsx`
- Create: `mobile-app/src/screens/crm/WhatsAppInboxScreen.tsx`

**Interfaces:**
- Consumes: `apiClient`, `ADMIN_ENDPOINTS.SITE_VISITS`, `ADMIN_ENDPOINTS.WHATSAPP`, `hasPermission`, `ActionSheetModal`, `SearchBar`
- Produces:
  - `SiteVisitsScreen`: Upcoming / Completed / Cancelled filter chips, visit cards with lead & property info, Call buyer, Send Reminder (`/v1/site-visits/:id/remind`), and Record Outcome sheet (`/v1/site-visits/:id/outcome`).
  - `WhatsAppInboxScreen`: Summary KPI strip, conversation list with unread/needs-reply badges, native chat thread view, message composer (`/v1/ai/whatsapp/send`), failed-message retry (`/v1/ai/whatsapp/messages/:id/retry`), and opt-in/opt-out consent toggle (`/v1/ai/consent/*`).

- [ ] **Step 1: Implement `SiteVisitsScreen.tsx` and `WhatsAppInboxScreen.tsx`**
- [ ] **Step 2: Run full verification suite**
  - Run: `cd mobile-app && npx tsc --noEmit && bun test __tests__/apiClient.test.ts __tests__/authStore.test.ts __tests__/permissions.test.ts __tests__/formatters.test.ts __tests__/bottomTab.test.ts __tests__/theme.test.ts`
  - Expected: 0 TypeScript errors and all test suites PASS.

