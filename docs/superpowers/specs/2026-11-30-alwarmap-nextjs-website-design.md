# Propira.com Real Estate Website (Next.js App Router + FastAPI Integration) — Design Spec

**Date:** 2026-11-30
**Approach:** Approach A — Dedicated Next.js 15 App Router project (`website/`) + Thin Public FastAPI Endpoints (`/v1/public/*`) + 5-Item Rich Fallback Data per Section

---

## 1. Intent & Goals

Build the public-facing **Propira.com** real estate portal in **Next.js (App Router, TypeScript, Tailwind CSS)** matching the visual layout, palette, typography, and section hierarchy of `Propira.com Real Estate Homepage.png`, with full multi-page navigation, live FastAPI CRM integration, **5 realistic Alwar dummy records per section/entity** as seamless fallback, and production-grade SEO.

### Non-Goals

- Public user login/JWT dashboard (the "Login / Sign Up" button opens an inquiry/CRM portal or clean modal; full buyer account auth is out of scope).
- Modifying existing CRM admin routes or breaking any existing `backend/tests` (264 tests must remain green).

---

## 2. Approaches Considered

- **Approach A (Selected):** Dedicated Next.js App Router app in `website/` + thin read-only `backend/app/api/v1/endpoints/public_website.py` (`/v1/public/properties*`) + reuse of existing `/v1/blogs*` and `/v1/intake/*` endpoints + 5-item fallback data layer. Keeps CRM admin endpoints isolated and prevents leaking internal owner PII.
- **Approach B (Rejected):** Calling existing `/v1/properties/hub` directly from Next.js. Rejected because CRM hub endpoints expose internal owner phone numbers and staff assignment metadata.

---

## 3. Architecture & File Structure

### 3.1 Backend (`backend/app/api/v1/endpoints/public_website.py`)

Mounted in `backend/app/main.py` at `/v1/public` (tag `public-website`), unauthenticated read-only:

- `GET /v1/public/properties`
  - Query params: `property_type` (1=Rent, 2=Buy/Sell, 3=PG), `looking_type` (1=Residential, 2=Commercial, 3=Agricultural, 4=Industrial), `looking_subcat_type`, `search` (matches `project_name`, `location`, `sublocality_address`, `nearby_area`, `propertyid_no`), `featured` (`bool`), `limit` (default 12, max 50), `offset` (default 0).
  - Strict live inventory filter: `is_active == 1`, `verified_status == 1`, `sold_status == 0`, `recyclebin_status == 0`, `deleted_at IS NULL`, `(expiarydate IS NULL OR expiarydate >= now_utc)`.
  - Returns `{ total, items }` with sanitized public fields ONLY (`property_id`, `propertyid_no`, `slug`, `title`, `property_type`, `looking_type`, `looking_subcat_type`, `project_name`, `location`, `sublocality_address`, `nearby_area`, `noof_bhk`, `baathroom`, `area`, `area_unit_label`, `expected_price`, `price_negociable`, `possession_status`, `is_exclusive`, `images`, `amenities`, `description`, `created_date`). **Never** returns `source_owner_mobile`, `source_owner_email`, or internal staff IDs.
- `GET /v1/public/properties/{id_or_slug}`
  - Accepts numeric `property_id`, `propertyid_no`, or `slug` under the same live inventory filter. Returns full public property detail or `404`.
- Existing public endpoints reused by Next.js:
  - `GET /v1/blogs?status=1&limit=...` and `GET /v1/blogs/{id_or_slug}`
  - `POST /v1/intake/lead` (Property detail inquiry, Search alert)
  - `POST /v1/intake/callback` (Quick callback request)
  - `POST /v1/intake/inquiry` (List Your Property `OWNER_LISTING`, Services `SERVICE_LOAN`/`SERVICE_LEGAL`/`SERVICE_VALUATION`, Contact `CONTACT_US`, Newsletter `NEWSLETTER`)

### 3.2 Next.js App (`website/`)

- Framework: **Next.js 15 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Lucide React** icons.
- Brand Palette (from screenshot):
  - Primary Royal Indigo: `#291BB0` (hover `#1F148E`)
  - Coral Accent: `#F04B42` (buttons, "Alwar" highlight, "For Rent" badges)
  - Light Surface / Ice Blue tint: `#F5F6FB`, `#FFFFFF`, subtle `#E5E7F3` borders
  - Dark Footer: `#150D5E` / `#100948`
  - Typography: `Plus Jakarta Sans` + `Inter` via `next/font/google`.

### 3.3 Pages & Routes (`website/src/app/`)

1. `/` (`page.tsx`) — **Homepage** (pixel-faithful match to `Propira.com Real Estate Homepage.png`):
   - Sticky Navbar: `Propira.com` brand mark + `Buy`, `Rent`, `PG/Co-Living`, `Projects`, `Services`, `More` links/dropdowns + Wishlist heart badge + `List Your Property` + `Login / Sign Up` modal trigger
   - Hero Section: Alwar City Palace / heritage architectural backdrop + `"Alwar's Trusted Property Platform"` badge + `"Find, Buy, Rent & Invest Properties in Alwar"` + 4-tab Search Bar (`Buy`, `Rent`, `PG / Co-Living`, `Projects`) + Popular Searches chips (`Tapukara`, `RIICO`, `Neemrana`, `Matsya Industrial Area`, `Bhiwadi`) + `"Alwar, Rajasthan"` location badge
   - 7 Category Icon Cards (`Residential Properties`, `Commercial Properties`, `Plots & Land`, `New Projects`, `PG / Co-Living`, `Shops & Showrooms`, `Industrial & Warehouses`) linking to filtered `/properties`
   - **Trending Projects** carousel (3-card desktop slider with Featured/New Launch/Coming Soon badges, prev/next arrows, dots, `View All Projects ->`)
   - **Featured Properties in Alwar** 4-card carousel/grid (`For Sale`, `For Rent`, `Project` badges, heart wishlist toggle, formatted ₹ price, beds/baths/area)
   - **Latest Properties in Alwar** 4-card grid
   - **Why Choose Propira.com?** (Alwar heritage chhatri visual + 4 trust pillars + 4 stat counters: `5,000+ Property Listings`, `2,500+ Happy Customers`, `100+ Projects Listed`, `20+ Prime Localities`)
   - **Testimonials** 3-card slider with 5-star ratings
   - **Blogs & Insights** 4-card grid (`Property Guide`, `Investment`, `Tips & Advice`, `Local Insights` pills)
   - **List Your Property CTA Banner** (indigo gradient + coral CTA button)
   - **Dark Indigo Footer** (Quick Links, Services, Resources, Company, Newsletter subscribe wired to `POST /v1/intake/inquiry`)
2. `/properties` (`properties/page.tsx`) — Full Search & Filter Directory (`type`, `category`, `search`, `locality`, `bhk`, `budget`) with live API + fallback merge.
3. `/properties/[slug]` (`properties/[slug]/page.tsx`) — Property Detail page with gallery, specs, amenities, locality, and live **Request Callback / Book Site Visit** form (`POST /v1/intake/lead` + `POST /v1/intake/callback`) + `RealEstateListing` JSON-LD.
4. `/projects` (`projects/page.tsx`) — Trending & New Launch Projects directory in Alwar / Bhiwadi / Neemrana / Tapukara.
5. `/blogs` (`blogs/page.tsx`) & `/blogs/[slug]` (`blogs/[slug]/page.tsx`) — Alwar Real Estate Guides & Insights with live `/v1/blogs` integration + `Article` JSON-LD.
6. `/list-property` (`list-property/page.tsx`) — Property Owner Listing submission form (`POST /v1/intake/inquiry`).
7. `/services` (`services/page.tsx`) & `/contact` (`contact/page.tsx`) — Home Loan, Legal Assistance, Property Valuation & Contact forms (`POST /v1/intake/inquiry`).

### 3.4 Data Layer & 5-Item Dummy Fallback (`website/src/data/dummyData.ts` & `website/src/lib/api.ts`)

- **5 items each** in `dummyData.ts` with realistic Alwar locations & pricing:
  - 5 Trending Projects (Alwar Greens Residency, Mannaka Heights, Tapukara Enclave, Neemrana Royal Greens, Bhiwadi Business Square)
  - 5 Featured Properties (3 BHK Villa Scheme No 3, 2 BHK Apartment Mannaka, Residential Plot Tapukara, Alwar Greens 2&3 BHK, Commercial Shop Road No 2)
  - 5 Latest Properties (4 BHK Villa Neemrana, 3 BHK Apartment RIICO, Residential Plot Matsya Industrial Area, 2 BHK Apartment Tapukara, Warehouse Shed MIA Alwar)
  - 5 Testimonials (Rohit Sharma, Priya Meena, Amit Yadav, Sunita Gupta, Vikram Singh)
  - 5 Blogs & Insights (Top 5 Localities in Alwar 2025, Why Alwar is a Growing Hub, Plot vs Apartment, Alwar Market Update, Home Loan & RERA Checklist)
- `api.ts` fetches from `NEXT_PUBLIC_API_URL` (default `http://127.0.0.1:8000`) with `{ next: { revalidate: 60 } }` for SSR/ISR freshness. When the backend returns live records, live items lead and/or supplement seamlessly; when offline or empty, all 5 dummy items per section render cleanly without errors.

### 3.5 SEO & Assets

- Root `layout.tsx` metadata (`metadataBase`, title template `%s | Propira.com`, OpenGraph, Twitter, canonical, keywords for Alwar real estate).
- Per-page `generateMetadata` on `/properties/[slug]`, `/blogs/[slug]`, `/properties`, `/projects`, `/blogs`, `/list-property`, `/services`, `/contact`.
- `sitemap.ts` & `robots.ts` in `src/app/`.
- JSON-LD structured data (`RealEstateAgent` on homepage, `RealEstateListing` on property detail, `Article` on blog detail).
- Real local SVG/high-res imagery stored in `website/public/images/` (using Unsplash/high-res local or SVG-safe fallback + downloaded/generated Alwar hero & property visuals so zero broken images ever occur).

---

## 4. Verification Plan

1. `pytest backend/tests -q` — Existing 264+ tests + new `test_public_website_api.py` tests pass with 0 failures.
2. `npm --prefix website run build` — `next build` (TypeScript + ESLint + SSG/SSR routes + `sitemap.xml` + `robots.txt`) exits 0 with zero errors.
3. Live visual/functional verification in browser or curl of `/` and key subpages.
