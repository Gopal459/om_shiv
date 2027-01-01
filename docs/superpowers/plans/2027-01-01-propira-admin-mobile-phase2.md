# Propira (Om Shiv) Admin Mobile App — Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver all remaining Om Shiv / Propira Admin Panel back-office, partner, AI, and CMS modules inside `mobile-app/` with native mobile UX, connected to `https://api.propira.com/v1`, completing 100% functional parity with `frontend/`.

**Architecture:** Extends the Phase 1 foundation (`apiClient`, `ADMIN_ENDPOINTS`, `useAuthStore`, `permissions.ts`, `src/components/ui/*`, `RootNavigator`, `MoreHubScreen`) with 7 cohesive mobile-first tasks covering Projects, Franchise & CP Self-Service Portal, Staff/Roles/Rules, AI Agents/Approvals/Propira Guide, Registered Users & Blogs, Information/Website Pages CMS, and Dynamic Masters/Documents/Settings.

**Tech Stack:** React Native 0.77.3, TypeScript 5.6, React Navigation 7, Zustand 5, Axios, `react-native-svg`, Bun Test + `tsc --noEmit`.

**Spec:** [2026-12-31-propira-admin-mobile-app-design.md](file:///Applications/XAMPP/xamppfiles/htdocs/om_shiv/docs/superpowers/specs/2026-12-31-propira-admin-mobile-app-design.md)

## Global Constraints
- API base URL MUST remain `https://api.propira.com/v1` (media base `https://api.propira.com`).
- Brand palette MUST match Propira website (`#D7191F`, `#B51419`, `#1E1E1E`, `#F7F7F8`, `#FFFFFF`, `#FEF2F2`).
- Every screen, tab, and mutating action MUST enforce `canAccessNavItem` / `hasPermission` / `hasSubmenuAccess` / `isSuperAdmin`.
- All phone dialing/WhatsApp actions MUST guard against masked (`X`/`*`) or short (`< 10` digits) numbers.
- Stable `useFocusEffect` via refs, monotonic request IDs on async list fetches, `220ms` deferred secondary modals on iOS.
- Zero TypeScript errors (`npx tsc --noEmit`) and all unit tests (`bun test`) passing.

---

### Task 11: Phase 2 Endpoints, Role Routing (`CPPortal`) & `MoreHubScreen` Navigation Wiring

**Files:**
- Modify: `mobile-app/src/api/endpoints.ts`
- Modify: `mobile-app/src/utils/permissions.ts`
- Modify: `mobile-app/src/navigation/types.ts`
- Modify: `mobile-app/src/navigation/RootNavigator.tsx`
- Modify: `mobile-app/src/screens/SplashScreen.tsx`
- Modify: `mobile-app/src/screens/auth/AdminLoginScreen.tsx`
- Modify: `mobile-app/src/screens/MoreHubScreen.tsx`
- Create: `mobile-app/src/screens/crm/{ProjectsScreen,ProjectLeadsScreen,FranchiseScreen,CPPortalScreen,StaffScreen,AIAgentsScreen,UsersScreen,BlogsScreen,InformationCmsScreen,MastersSettingsScreen}.tsx` (typed placeholders)
- Test: `mobile-app/__tests__/permissions.test.ts`, `mobile-app/__tests__/apiClient.test.ts`

- [ ] **Step 1:** Update `permissions.test.ts` (`FRANCHISEE_AGENT` → `'CPPortal'`) and `apiClient.test.ts` (assert Phase 2 `ADMIN_ENDPOINTS` groups).
- [ ] **Step 2:** Add Phase 2 endpoints (`PROJECTS`, `FRANCHISE`, `CP`, `ROLES`, `ASSIGNMENT_RULES`, `AI_AGENTS`, `AI_APPROVALS`, `GUIDE`, `BLOGS`, `USERS`, `INFORMATION`, `PAGES`, `MASTERS`, `DOCUMENTS`, `SETTINGS`) to `ADMIN_ENDPOINTS`.
- [ ] **Step 3:** Update `getHomeRouteForRole` (`FRANCHISEE_AGENT` → `'CPPortal'`), register all 10 Phase 2 routes in `RootStackParamList` & `RootNavigator`, update `SplashScreen` & `AdminLoginScreen` role redirect handling for `CPPortal`, and activate all Phase 2 tiles in `MoreHubScreen` filtered by `canAccessNavItem`.
- [ ] **Step 4:** Verify `npx tsc --noEmit` and `bun test __tests__/permissions.test.ts __tests__/apiClient.test.ts`.

---

### Task 12: Projects & Project Leads CRM (`ProjectsScreen` & `ProjectLeadsScreen`)

**Files:**
- Modify: `mobile-app/src/screens/crm/ProjectsScreen.tsx`
- Modify: `mobile-app/src/screens/crm/ProjectLeadsScreen.tsx`

- [ ] **Step 1:** Implement `ProjectsScreen` (All Projects & Enquiries segmented tabs, search, project cards with builder/RERA/price/status, Add/Edit Project modal via `/v1/projects` & `/v1/projects/:id`, delete gated by `projects.delete`, quick link to `ProjectLeadsScreen`).
- [ ] **Step 2:** Implement `ProjectLeadsScreen` (Project Leads CRM via `/v1/projects/leads`, builder/project filter chips, search, guarded one-tap Call & WhatsApp, lead status/notes update).
- [ ] **Step 3:** Verify `npx tsc --noEmit`.

---

### Task 13: Franchise & Channel Partners + CP Self-Service Portal (`FranchiseScreen` & `CPPortalScreen`)

**Files:**
- Modify: `mobile-app/src/screens/crm/FranchiseScreen.tsx`
- Modify: `mobile-app/src/screens/crm/CPPortalScreen.tsx`

- [ ] **Step 1:** Implement `FranchiseScreen` (Overview KPI strip `/v1/franchise/overview`, segmented tabs: Partners `/v1/franchise/partners`, Outlets `/v1/franchise/outlets`, Requests `/v1/crm/inquiries?inquiry_type=FRANCHISEE_REQUEST`, Meetings `/v1/franchise/meetings`, Payouts `/v1/franchise/payouts`; Add/Approve/Manage actions gated by `franchise.manage`).
- [ ] **Step 2:** Implement `CPPortalScreen` (Channel Partner self-service hub for `FRANCHISEE_AGENT` / `SUPER_ADMIN`: profile & stats `/v1/cp/me`, My Clients `/v1/cp/clients` with Call/WhatsApp & Add Client, My Listings `/v1/cp/listings`).
- [ ] **Step 3:** Verify `npx tsc --noEmit`.

---

### Task 14: Staff Directory, Roles, Permissions Matrix & Lead Assign Rules (`StaffScreen`)

**Files:**
- Modify: `mobile-app/src/screens/crm/StaffScreen.tsx`

- [ ] **Step 1:** Implement `StaffScreen` with 4 permission-gated tabs:
  - Staff Directory (`/v1/admin/staff`, Add/Edit/Toggle active staff, Call/WhatsApp)
  - Roles (`/v1/admin/roles`, Create/Edit role)
  - Permissions Matrix (`/v1/admin/roles/:code/permissions`, interactive mobile accordion/toggle switches per module from `MODULE_PERMISSION_SCHEMA`)
  - Lead Assign Rules (`/v1/admin/assignment-rules`, view/toggle routing rules)
- [ ] **Step 2:** Verify `npx tsc --noEmit`.

---

### Task 15: AI Agents Control, HITL Approvals & Propira Guide (`AIAgentsScreen`)

**Files:**
- Modify: `mobile-app/src/screens/crm/AIAgentsScreen.tsx`

- [ ] **Step 1:** Implement `AIAgentsScreen` with 3 permission-gated tabs:
  - Agents Control (`/v1/ai/agents`, toggle active/mode via `/v1/ai/agents/:name`, WhatsApp status card)
  - HITL Approvals Queue (`/v1/ai/approvals`, filter Pending/Approved/Rejected, one-tap Approve/Reject via `/v1/ai/approvals/:id/:decision`)
  - Propira Guide (`/v1/admin/guide/approvals`, `/v1/admin/guide/sources`, `/v1/admin/guide/unanswered`, trigger crawl/digest, approve/reject/supersede)
- [ ] **Step 2:** Verify `npx tsc --noEmit`.

---

### Task 16: Registered Users Directory & Blogs / Market Insights (`UsersScreen` & `BlogsScreen`)

**Files:**
- Modify: `mobile-app/src/screens/crm/UsersScreen.tsx`
- Modify: `mobile-app/src/screens/crm/BlogsScreen.tsx`

- [ ] **Step 1:** Implement `UsersScreen` (Buyers / Property Owners tabs, search, user cards with guarded Call/WhatsApp & account status toggle gated by `users.manage`).
- [ ] **Step 2:** Implement `BlogsScreen` (All Articles / Market Insights / Comments Moderation tabs, publish toggle `/v1/blogs/:id/toggle`, Create/Edit Article sheet + AI Draft trigger `/v1/blogs/ai-generate`, comment approve/reject/delete `/v1/blogs/comments/:id/status`).
- [ ] **Step 3:** Verify `npx tsc --noEmit`.

---

### Task 17: Information CMS, Website Pages, Dynamic Masters, Documents & Settings + Full Verification

**Files:**
- Modify: `mobile-app/src/screens/crm/InformationCmsScreen.tsx`
- Modify: `mobile-app/src/screens/crm/MastersSettingsScreen.tsx`

- [ ] **Step 1:** Implement `InformationCmsScreen` with 5 permission-gated tabs: Ad Banners (`/v1/admin/ad-banners`), Feedback (`/v1/admin/feedback`), Testimonials (`/v1/admin/testimonials`), Facilities (`/v1/admin/facilities`), Website Pages & FAQs (`/v1/admin/pages`, `/v1/admin/faqs`).
- [ ] **Step 2:** Implement `MastersSettingsScreen` with 4 permission-gated tabs: Dynamic Masters (`/v1/public/property-schema`, `/v1/admin/property-master/options`), Documents (`/v1/documents`, search), System Settings (`/v1/settings`, update `/v1/settings/:key`), Security Audit Logs (`/v1/audit-logs`).
- [ ] **Step 3:** Run full verification: `cd mobile-app && npx tsc --noEmit && bun test __tests__/apiClient.test.ts __tests__/authStore.test.ts __tests__/permissions.test.ts __tests__/formatters.test.ts __tests__/bottomTab.test.ts __tests__/theme.test.ts`.
