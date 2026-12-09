# Propira.com Next.js Website & Public API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the SEO-friendly Next.js App Router website for **Propira.com** matching `Propira.com Real Estate Homepage.png` across Homepage and all subpages, integrated with FastAPI `/v1/public/*`, `/v1/blogs*`, and `/v1/intake/*` endpoints plus 5 realistic Alwar fallback items per section.

**Architecture:** Dedicated Next.js 15 App Router app in `website/` with Tailwind CSS v4, server-rendered/ISR data fetching (`src/lib/api.ts`) merging live FastAPI data with 5-item Alwar dummy datasets (`src/data/dummyData.ts`), and a thin read-only FastAPI router (`public_website.py`) enforcing strict live-inventory filtering and zero PII exposure.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide React, FastAPI, SQLAlchemy Async, Pytest.

**Spec:** `docs/superpowers/specs/2026-11-30-Propira-nextjs-website-design.md`

## Global Constraints

- Brand palette: Primary Royal Indigo `#291BB0`, Coral Accent `#F04B42`, Surface `#F5F6FB`, Dark Footer `#150D5E`.
- Public property endpoints MUST filter `is_active == 1`, `verified_status == 1`, `sold_status == 0`, `recyclebin_status == 0`, `deleted_at IS NULL`, `(expiarydate IS NULL OR expiarydate >= now_utc)` and NEVER expose `source_owner_mobile`, `source_owner_email`, or internal staff IDs.
- Minimum 5 realistic Alwar dummy items for each section: Trending Projects, Featured Properties, Latest Properties, Testimonials, and Blogs & Insights.
- Backend tests (`pytest backend/tests -q`) and Next.js build (`npm --prefix website run build`) must both exit 0.

## Review Focus

- Public property endpoint leaking `source_owner_mobile` / `source_owner_email` or returning unverified/sold/deleted properties.
- Backend API offline or returning 0 rows causing empty sections or SSR crashes in Next.js instead of gracefully falling back to the 5 dummy items.
- Next.js `next/image` failing on missing/external URLs or missing `alt` attributes.
- Inquiry / List-Your-Property / Newsletter forms failing silently or not mapping FastAPI 422 validation errors cleanly.
- Missing SEO essentials (`generateMetadata`, canonical URLs, `sitemap.xml`, `robots.txt`, JSON-LD).

---

### Task 1: Backend Public Website API (`/v1/public/properties*`)

**Files:**

- Create: `backend/app/api/v1/endpoints/public_website.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_public_website_api.py`

**Interfaces:**

- Produces:
  - `GET /v1/public/properties` → `{ total: int, items: PublicPropertyItem[] }`
  - `GET /v1/public/properties/{id_or_slug}` → `PublicPropertyDetail`

- [ ] **Step 1: Write failing tests in `backend/tests/test_public_website_api.py`**
  - Verify `GET /v1/public/properties` returns only active, verified, unsold, non-deleted, non-expired properties.
  - Verify `source_owner_mobile` and `source_owner_email` are NOT present in JSON response.
  - Verify filtering by `property_type`, `looking_type`, `search`.
  - Verify `GET /v1/public/properties/{id_or_slug}` works by ID, `propertyid_no`, and `slug`, and returns 404 for unverified/sold/missing items.
- [ ] **Step 2: Run pytest to confirm failure**
  - Run: `c:\xampp\htdocs\om_shiv\.venv\Scripts\pytest.exe c:\xampp\htdocs\om_shiv\backend\tests\test_public_website_api.py -v`
- [ ] **Step 3: Implement `public_website.py` and mount in `backend/app/main.py`**
- [ ] **Step 4: Run full backend test suite**
  - Run: `c:\xampp\htdocs\om_shiv\.venv\Scripts\pytest.exe c:\xampp\htdocs\om_shiv\backend\tests -q`
- [ ] **Step 5: Commit**
  - `feat(api): add public read-only website property endpoints with PII stripping`

---

### Task 2: Next.js 15 Scaffold, SEO Config, Assets, 5-Item Dummy Data & API Client

**Files:**

- Create: `website/package.json`, `website/next.config.ts`, `website/tsconfig.json`, `website/postcss.config.mjs`
- Create: `website/src/app/globals.css`, `website/src/app/layout.tsx`, `website/src/app/sitemap.ts`, `website/src/app/robots.ts`
- Create: `website/src/types/website.ts`, `website/src/data/dummyData.ts`, `website/src/lib/api.ts`
- Create: `website/public/images/*` (local Alwar heritage & property SVG/illustrations so zero broken images)

**Interfaces:**

- Produces:
  - `PublicProperty`, `PublicProject`, `PublicBlog`, `PublicTestimonial` types in `website/src/types/website.ts`
  - 5 items each in `DUMMY_PROJECTS`, `DUMMY_FEATURED_PROPERTIES`, `DUMMY_LATEST_PROPERTIES`, `DUMMY_TESTIMONIALS`, `DUMMY_BLOGS`
  - `fetchPublicProperties()`, `fetchPublicPropertyBySlug()`, `fetchPublicBlogs()`, `fetchPublicBlogBySlug()`, `submitLeadIntake()`, `submitCallback()`, `submitWebsiteInquiry()` in `website/src/lib/api.ts`

- [ ] **Step 1: Scaffold `website/` Next.js 15 project & install dependencies (`next`, `react`, `react-dom`, `lucide-react`, `tailwindcss`, `@tailwindcss/postcss`, `typescript`)**
- [ ] **Step 2: Create local crisp architectural/property visual assets in `website/public/images/`**
- [ ] **Step 3: Write `website/src/types/website.ts`, `website/src/data/dummyData.ts` (5 items each), and `website/src/lib/api.ts`**
- [ ] **Step 4: Write `layout.tsx`, `globals.css`, `sitemap.ts`, `robots.ts`**
- [ ] **Step 5: Verify `npm --prefix c:\xampp\htdocs\om_shiv\website run build` exits 0**
- [ ] **Step 6: Commit**
  - `feat(website): scaffold Next.js 15 App Router with SEO, dummy data (5 each), and API client`

---

### Task 3: Homepage UI (Exact Match to `Propira.com Real Estate Homepage.png`)

**Files:**

- Create: `website/src/components/Navbar.tsx`
- Create: `website/src/components/Footer.tsx`
- Create: `website/src/components/HeroSearch.tsx`
- Create: `website/src/components/CategoryGrid.tsx`
- Create: `website/src/components/TrendingProjectsCarousel.tsx`
- Create: `website/src/components/PropertyCard.tsx`
- Create: `website/src/components/PropertyCarouselSection.tsx`
- Create: `website/src/components/WhyChooseSection.tsx`
- Create: `website/src/components/TestimonialsSection.tsx`
- Create: `website/src/components/BlogsSection.tsx`
- Create: `website/src/components/CtaBanner.tsx`
- Create: `website/src/context/WishlistContext.tsx`
- Create: `website/src/app/page.tsx`

- [ ] **Step 1: Build shared `Navbar.tsx`, `Footer.tsx` (with live newsletter form), `WishlistContext.tsx`**
- [ ] **Step 2: Build all Homepage sections matching screenshot layout, colors (`#291BB0`, `#F04B42`), badges, spacing, and carousels**
- [ ] **Step 3: Wire `src/app/page.tsx` with SSR/ISR data from `api.ts` + `RealEstateAgent` JSON-LD**
- [ ] **Step 4: Verify `npm --prefix c:\xampp\htdocs\om_shiv\website run build` exits 0**
- [ ] **Step 5: Commit**
  - `feat(website): implement Propira.com Homepage matching UI design with SEO JSON-LD`

---

### Task 4: All Subpages & Live CRM Form Integrations

**Files:**

- Create: `website/src/components/InquiryForm.tsx`
- Create: `website/src/app/properties/page.tsx`
- Create: `website/src/app/properties/[slug]/page.tsx`
- Create: `website/src/app/projects/page.tsx`
- Create: `website/src/app/blogs/page.tsx`
- Create: `website/src/app/blogs/[slug]/page.tsx`
- Create: `website/src/app/list-property/page.tsx`
- Create: `website/src/app/services/page.tsx`
- Create: `website/src/app/contact/page.tsx`

- [ ] **Step 1: Build reusable `InquiryForm.tsx` wired to `/v1/intake/lead`, `/v1/intake/callback`, and `/v1/intake/inquiry`**
- [ ] **Step 2: Build `/properties` & `/properties/[slug]` with filters, gallery, specs, and `RealEstateListing` JSON-LD**
- [ ] **Step 3: Build `/projects`, `/blogs`, `/blogs/[slug]` (`Article` JSON-LD), `/list-property`, `/services`, and `/contact`**
- [ ] **Step 4: Run `npm --prefix c:\xampp\htdocs\om_shiv\website run build` AND `c:\xampp\htdocs\om_shiv\.venv\Scripts\pytest.exe c:\xampp\htdocs\om_shiv\backend\tests -q`**
- [ ] **Step 5: Commit**
  - `feat(website): add properties, projects, blogs, list-property, services, and contact pages`
