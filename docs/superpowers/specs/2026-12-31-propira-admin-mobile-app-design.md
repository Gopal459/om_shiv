# Propira (Om Shiv) Admin Mobile App — Design Spec

**Date:** 2026-12-31  
**Workspace:** `mobile-app/` (React Native 0.77.3, TypeScript, Android)  
**Backend API:** `https://api.propira.com/v1` (Media base: `https://api.propira.com`)  
**Reference Web Admin:** `frontend/`

---

## 1. Intent & Why

Build a dedicated, native mobile CRM & Admin application for Propira (Om Shiv) staff, super admins, verification officers, and channel partners. The app delivers the complete functionality of the existing web Admin Panel (`frontend/`), redesigned from the ground up with native mobile interaction patterns (bottom tabs, filter chips, touch-friendly cards, bottom sheets, one-tap Call/WhatsApp actions, pull-to-refresh) rather than a shrunken web dashboard or horizontal-scrolling tables.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Connect directly to `https://api.propira.com/v1` with full auth parity (Admin login, OTP/2FA, `/v1/auth/admin/me` hydration, 401 auto-logout).
- Enforce the exact role & module permission matrix from `frontend/src/utils/permissions.ts` (`SUPER_ADMIN`, `STAFF`, `VERIFICATION_OFFICER`, `FRANCHISEE_AGENT` / CP).
- Use the Propira website visual design system (`#D7191F` primary red, `#B51419` dark crimson, `#1E1E1E` charcoal, `#F7F7F8` surface, `#FFFFFF` cards, `#FEF2F2` soft red tints).
- Replace all legacy exam-prep/quiz screens and stores cleanly with Propira CRM architecture.
- Deliver via a **Phased Rollout (Option A)**: Phase 1 ships the complete core daily CRM & field operations; Phase 2 adds back-office CMS, AI, Franchise/CP, Projects, and Staff/Settings modules.

### Non-Goals
- Retaining any legacy JobPrepNova / exam-prep / quiz / GK / test-series screens or endpoints.
- Reproducing desktop-only patterns (collapsible left sidebar, multi-column data tables, hover states, Excel desktop layouts).

### Anti-Goals
- Wrapping the web admin panel in a WebView.
- Leaving any permission check unenforced on screens or action buttons.
- Shipping unverified screens that fail TypeScript compilation or break navigation.

---

## 3. Approaches Considered

| Approach | Summary | Trade-off | Decision |
|---|---|---|---|
| **Option A: Phased Rollout** | Replace legacy app with Propira Auth + Permissions + Phase 1 Core Daily CRM (Dashboard, Leads, Opportunities, Website Forms, Properties & Verification, Site Visits, WhatsApp Inbox), then Phase 2 Back-Office/CMS modules. | Fastest time to a testable, high-quality daily CRM app; clean verification per phase. | **Selected** |
| **Option B: All 14 Modules Together** | Build all 30+ admin screens in one massive pass before testing. | High risk of integration drift, slower feedback loop, harder to verify. | Rejected |
| **Option C: WebView Wrapper** | Load the existing React web admin inside a native WebView shell. | Poor mobile UX, desktop tables on small screens, violates native-app requirement. | Rejected |

---

## 4. Native Mobile Information Architecture

### Auth & Role-Based Entry
- **SplashScreen**: Propira logo + crimson/charcoal waves + `"Your Local Property Expert"` → hydrates token via `AsyncStorage` & `/v1/auth/admin/me`.
- **LoginScreen**: Email/Password login (`/v1/auth/admin/login`) + OTP login/2FA (`/v1/auth/request-otp`, `/v1/auth/verify-otp`).
- **Role-based initial screen** (matching `frontend/src/App.tsx`):
  - `VERIFICATION_OFFICER` → Verifications queue
  - `FRANCHISEE_AGENT` → CP Portal (Phase 2; falls back to Dashboard/Assigned view in Phase 1)
  - All other roles → Dashboard

### Bottom Navigation (5 Native Tabs, Permission-Aware)
1. **Home (`DashboardScreen`)**: KPI summary cards (Leads, Properties, Opportunities, Site Visits), governance/activity overview, quick action tiles, pull-to-refresh (`/v1/admin/dashboard/stats`, `/v1/admin/dashboard/reports`, `/v1/auth/admin/governance-tracking`).
2. **Leads (`LeadsScreen` → `LeadDetailScreen`)**: Segmented Buy/Rent/PG tabs, horizontal stage filter chips, search bar, lead cards with one-tap `tel:` Call, WhatsApp deep-link, stage badge, and quick stage update (`/v1/leads/kanban`, `/v1/leads/:id`, `/v1/leads/:id/stage`, `/v1/leads/:id/log-action`, `/v1/leads/:id/assign`, `/v1/leads/assignees`).
3. **Pipeline (`OpportunitiesScreen` → `OpportunityDetailModal`)**: Filter chips (`New`, `Today`, `Open`, `Missing`, `In-Progress`, `Closed`, `All`), KPI strip, opportunity cards with Call, Reschedule Follow-up, Transfer, Status/Deal update, and Create Opportunity bottom sheet (`/v1/opportunities/dashboard`, `/v1/opportunities`, `/v1/opportunities/:id`).
4. **Inventory (`PropertiesScreen` → `PropertyFormScreen`, `PropertyVerificationScreen`, `RecycleBinScreen`)**: Status filter chips (`New & Assign`, `Verify & Live`, `Verification Done`, `Expired`, `Sold`, `Request Live`, `Recycle Bin`), property cards with photo, price, locality, status pill, quick approve/offline/verify actions, FAB for Add Property (`/v1/properties/hub`, `/v1/properties/tbl/:id/status`, `/v1/properties/create`, `/v1/properties/:id/verify-and-approve`, `/v1/admin/recycle-bin`).
5. **More (`MoreHubScreen`)**: Clean native grouped list filtered by `canAccessNavItem`:
   - **Phase 1 Live Modules**:
     - Website Forms (`WebsiteFormsScreen`: Callbacks / Problems / Inquiries tabs, call log, reschedule, transfer, convert to lead — `/v1/callbacks`, `/v1/callbacks/dashboard`)
     - Site Visits (`SiteVisitsScreen`: upcoming/completed visits, record outcome, send reminder — `/v1/site-visits`, `/v1/site-visits/:id/outcome`, `/v1/site-visits/:id/remind`)
     - WhatsApp Inbox (`WhatsAppInboxScreen`: conversation list, chat thread view, send message, retry failed, opt-in/out consent — `/v1/ai/whatsapp/*`, `/v1/ai/consent/*`)
     - Property Verification Queue (`PropertyVerificationScreen`) & Recycle Bin (`RecycleBinScreen`)
     - My Account & Sign Out
   - **Phase 2 Modules** (planned immediately after Phase 1 sign-off):
     - Projects & Project Leads CRM, Franchise & Channel Partners + CP Self-Service Portal, Registered Users, AI Agents & HITL Approvals + Propira Guide, Staff/Roles/Permissions/Lead Assign Rules, Blogs & Market Insights, Information (Ad Banners, Feedback, Testimonials, Facilities), Website Pages, Dynamic Masters & Pincodes, Documents & Settings.

---

## 5. Technical Architecture & Conventions

- **API Layer (`src/api/client.ts` & `src/api/endpoints.ts`)**:
  - `baseURL = 'https://api.propira.com/v1'`
  - Bearer token injected from `useAuthStore` / `AsyncStorage` (`access_token`).
  - Global `401` interceptor clears session and navigates to `Login`.
- **Permissions (`src/utils/permissions.ts`)**:
  - Ported from `frontend/src/utils/permissions.ts`, taking `user` from `useAuthStore` instead of `localStorage`.
- **Shared Native UI Primitives (`src/components/ui/`)**:
  - `ScreenHeader`, `StatCard`, `FilterChipBar`, `SearchBar`, `StatusBadge`, `ActionSheetModal`, `EmptyState`, `PrimaryButton`, `CardContainer` — all styled with Propira's red/charcoal/white tokens.
- **Native Actions**:
  - `Linking.openURL('tel:...')` for instant staff calling, `Linking.openURL('https://wa.me/...')` for WhatsApp, `RefreshControl` on all lists, `KeyboardAvoidingView` on all forms/modals.
- **Verification**:
  - `npx tsc --noEmit` must pass with 0 errors.
  - Unit tests (`bun test`) for API client, permissions matrix, auth store, and module helpers.

