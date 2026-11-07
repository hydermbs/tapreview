# TapReview Dhoraji — Build & Launch Plan

> Status: Phases 1–2 built and running on the hosted Supabase project; split into a React web app (Vercel) and a JSON API (Render) on 2026-11-07, not yet deployed · Stack: TypeScript · React + Vite · Node.js (Express) + Supabase · UI source of truth: [`ui/`](../ui)

---

## 0. Overview

**Product.** An acrylic counter stand with an NFC tag and a QR code. A customer taps or scans it and lands on a one-screen, five-star page for that shop. 4–5★ customers are sent to the shop's Google review form. 1–3★ customers are offered a private line to the owner's WhatsApp, with a pre-written message, so the owner can fix the problem before it becomes a public review.

**Business model.** PKR 5,000 one-time setup (stand, NFC encoding, QR print) + PKR 2,000/month service. Targets: 10–15 merchants in weeks 5–6, 50 by month 3 (≈ PKR 100k MRR).

```
┌────────────────────────────────────────────────────────┐
│  Phase 1: Foundation & Micro-Pilot (Weeks 1–2)         │
├────────────────────────────────────────────────────────┤
│  Phase 2: Hardware Sourcing & System Build (Weeks 3–4) │
├────────────────────────────────────────────────────────┤
│  Phase 3: Merchant Pitching & Onboarding (Weeks 5–6)   │
├────────────────────────────────────────────────────────┤
│  Phase 4: Field Deployment & Operations (Weeks 7–8)    │
├────────────────────────────────────────────────────────┤
│  Phase 5: Scale, Analytics & Optimization (Month 3+)   │
└────────────────────────────────────────────────────────┘
```

---

## 1. Architecture

The web app and the API are separate deployments in one repo (npm workspaces):

| Part | Folder | Hosting |
|---|---|---|
| Web app (customer pages + agent portal) | `apps/web` | Vercel |
| JSON API | `apps/api` | Render, Singapore |
| Shared types, constants, API contract, formatting | `packages/shared` | built into both |
| Database schema and functions | `supabase/migrations` | Supabase, Singapore |

### Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript 7 (`strict`), ES modules everywhere | One set of types from database rows to React props |
| Web | React 19 + React Router 8 (data router with loaders) + Vite 8, Tailwind CSS 3 with the mocks' tokens | Customer pages are in the main bundle; the agent portal is lazy-loaded, so a tap never downloads it |
| API | Node 22 · Express 5 · zod validation · pino logs; `tsc` to `dist/`, `tsx` in dev | Small, JSON only, strict CSP |
| Contract | `packages/shared/src/api.ts` | Request/response types both sides compile against |
| Data | Supabase Postgres (RLS on every table, no anon/authenticated grants) | Managed DB, Auth and Storage in one |
| Auth | Supabase Auth, email + password, httpOnly cookies set by the API (an in-memory provider in dev/tests) | Agents and admins only; customers never log in |
| Storage (later) | Supabase Storage bucket `merchant-assets` | Logos and owner photos |
| Hosting | Vercel (web, global CDN) + Render paid web service (API, Singapore) + Supabase (Singapore) | No cold start on a tap; API next to the database |
| Domain | `tapreview.pk` (PKNIC) on Vercel | Short URL fits NFC tags and QR codes |

**One origin for the browser.** Vercel rewrites `/api/*` to the Render API (`apps/web/vercel.json`); Vite's dev server does the same (`apps/web/vite.config.ts`). The browser therefore only ever talks to `tapreview.pk`. Session cookies are first-party (Safari blocks third-party ones), no CORS is needed, and the API's Origin check compares against `PUBLIC_BASE_URL`. The service-role key lives only on Render; the browser never talks to Supabase.

### Request flow

```
Tap (NFC) / Scan (QR)
  │  https://tapreview.pk/r/DHRJ-STAND-012?s=n   (s=n NFC, s=q QR)
  ▼
Vercel serves the React app (index.html + main bundle from the CDN)
  │
  ▼  route loader
GET /api/public/stands/DHRJ-STAND-012?s=n&view=rating ──(Vercel rewrite)──► Render API
  │     normalise ID → stand+merchant lookup (60 s cache, bound stands only, cleared by admin changes)
  │     → state: not_found (404) | not_activated | paused | active (with merchant, owner, review URL, WhatsApp, tags)
  │     → new session cookie? log `scan` (fire-and-forget; not for view=feedback or preview=1)
  ▼
Rating page (no stars selected)
  │ tap ★
  ├─ 4–5★ → CTA = direct link to Google review form
  │          on tap: sendBeacon(rating, google_click) then the browser follows the link
  └─ 1–3★ → CTA = /r/:standId/feedback?stars=n (in-app navigation)
             on tap: sendBeacon(rating)
                 ▼  loader: GET /api/public/stands/…?view=feedback
             Private feedback page → CTA = direct wa.me/92… link with prefilled text
                 on tap: sendBeacon(whatsapp_click with tags + details)
                 secondary link: "Back to rating" (no Google link on this page, by decision)
```

The final hand-off to the Google review form or `wa.me/92…?text=…` is always a **direct link the user taps**. Universal links (opening the Maps/WhatsApp apps instead of a browser tab) work reliably only on a user gesture, so we never redirect through our servers at that point; analytics go out with `navigator.sendBeacon` instead.

Trade-off of the split: the customer page now loads the app (≈ 108 KB gzipped of React + router, cached after the first visit) and then fetches the stand, instead of arriving fully rendered. The admin portal is in separate chunks of 1–5 KB each that customers never load.

### Repo layout

```
.
├── docs/plan.md
├── ui/                          # Stitch mocks (reference only, never served)
├── supabase/migrations/         # 0001_init.sql, 0002_admin.sql; supabase/seed.sql (demo data)
├── render.yaml                  # Render Blueprint for the API
├── packages/shared/src/
│   ├── domain.ts                # event types, statuses, categories, tags, money and limits
│   ├── api.ts                   # JSON contract: every request and response shape
│   └── format.ts                # PKR, Pakistan dates, WhatsApp number, initials
├── apps/api/
│   ├── src/
│   │   ├── server.ts            # process entry: config → backend → cache → app → listen
│   │   ├── app.ts               # createApp(deps): routes, JSON error handler, security headers
│   │   ├── config.ts            # env parsing + validation (zod)
│   │   ├── dto.ts               # domain objects → JSON contract
│   │   ├── routes/              # public, events, auth, admin, agent-session (cookies, CSRF), context
│   │   ├── services/            # stands, events, session, merchant-input, stand-import, print, cache
│   │   ├── repositories/        # types, supabase, supabase-admin, memory (dev/tests), cached
│   │   └── auth/                # supabase, password (memory provider only)
│   ├── scripts/                 # migrate, verify-db, add-agent
│   ├── data/seed.json           # demo data for DATA_SOURCE=memory
│   └── tests/                   # Vitest + supertest
└── apps/web/
    ├── index.html               # fonts, icon subset (alphabetical icon_names)
    ├── vercel.json              # /api rewrite to Render, SPA fallback, headers
    ├── vite.config.ts           # dev proxy /api → :4100, `source` condition for shared
    └── src/
        ├── router.tsx           # routes; admin pages lazy-loaded
        ├── pages/public/        # RatingPage, FeedbackPage, StatePage, loaders
        ├── pages/admin/         # AdminLayout, LoginPage, DashboardPage, MerchantPage, StandsPage
        ├── components/          # Icon, Avatar, brand icons, customer shell, admin widgets
        ├── lib/                 # api client, events (beacon), paths, whatsapp, badges
        └── __tests__/           # Vitest + Testing Library
```

`@tapreview/shared` exports a custom `source` condition that points at its TypeScript sources. Vite, Vitest, `tsx` and `tsc` (via `customConditions`) use it in dev and tests, so nothing needs pre-building. The production API build resolves the compiled `dist/` instead, and the root `npm run build` builds shared → api → web in that order.

Scripts (root): `npm run dev` (demo data; web on :5180, API on :4100), `npm run dev:supabase` (reads `apps/api/.env`), `npm run build`, `npm run typecheck`, `npm test`. API-only: `npm run db:migrate|db:verify|agent:add -w @tapreview/api`.

---

## 2. Data model (Supabase)

All IDs are `uuid` unless noted. Money is integer PKR (no paisa). Timestamps are `timestamptz` (UTC); the UI shows Asia/Karachi.

| Table | Columns | Notes |
|---|---|---|
| `agents` | `id` → `auth.users.id`, `name`, `role` (`admin`\|`agent`), `created_at` | A Supabase user without a row here cannot sign in to `/admin` |
| `merchants` | `id`, `name`, `category` (`cafe`\|`sweets`\|`salon`\|`clinic`\|`restaurant`\|`retail`\|`other`), `branch_note`, `owner_display_name`, `owner_photo_url`, `logo_url`, `whatsapp_e164` (`^92\d{10}$`), `google_place_id`, `google_review_url`, `status` (`draft`\|`active`\|`paused`\|`churned`), `paused_at`, `monthly_fee_pkr` (default 2000), `billing_day` (1–28), `created_by` → agents, `created_at`, `updated_at` | Either `google_place_id` or `google_review_url` is required when active |
| `stands` | `id` text PK (`DHRJ-STAND-012`, upper case, `^[A-Z]{2,6}-STAND-\d{3,5}$`), `merchant_id` (nullable), `status` (`in_vault`\|`assigned`\|`deployed`\|`retired`), `nfc_encoded` bool, `location_note` (shown as "Register 01 • Counter"), `assigned_at` (0002), `deployed_at`, `created_at` | The mocks' ID format replaces `dhoraji-001` |
| `events` | `id` bigint identity, `event_id` uuid **unique** (idempotency), `type` (`scan`\|`rating`\|`google_click`\|`whatsapp_click`), `session_id` uuid, `stand_id`, `merchant_id` (snapshot at event time), `source` (`nfc`\|`qr`\|`unknown`), `stars` 1–5, `tags` text[], `details` text ≤ 240, `ua_hash`, `created_at` | Append-only. `merchant_id` is resolved on the server, never trusted from the client |
| `invoices` | `id`, `merchant_id`, `kind` (`setup`\|`monthly`), `period` date (first of month; null for setup), `amount_pkr`, `status` (`due`\|`paid`\|`overdue`\|`waived`), `method` (`cash`\|`easypaisa`\|`jazzcash`\|`bank`), `due_date`, `paid_at`, `reminder_sent_at`, unique (`merchant_id`, `kind`, `period`) | Phase 2–4 |

**Views**

- `stand_daily_stats(stand_id, merchant_id, day, scans, ratings, stars_1 … stars_5, google_clicks, whatsapp_clicks)` with `day` in Asia/Karachi.
- `merchant_weekly_stats(merchant_id, week_start, scans, ratings, positive_ratings, google_clicks, whatsapp_clicks, google_click_rate)`.

**Stand state rules** (`resolveStandState`, pure function):

| Condition | State | Page |
|---|---|---|
| No stand, or stand `retired` | `not_found` | "We couldn't find this stand" (404) |
| Stand has no merchant, stand `in_vault`, or merchant `draft` | `not_activated` | "This stand is being set up" |
| Merchant `paused` or `churned` | `paused` | Neutral "Thank you for visiting" — no routing, effective on the next tap (admin changes clear the stand cache) |
| Otherwise | `active` | Rating page |

**Security.** RLS is enabled on every table with no policies at all, and `anon`/`authenticated` have no grants on tables, views or functions (`0002_admin.sql` also revokes the default `EXECUTE` from `PUBLIC` and grants the server's needs to `service_role` explicitly). Only the Express server talks to Supabase, with the service role; agent permissions are enforced there (`requireAgent`).

**Admin functions** (`supabase/migrations/0002_admin.sql`), each one transaction:
- `provision_merchant(...)`: insert merchant → bind stand with `UPDATE … WHERE status = 'in_vault'` (a second agent finds no row and gets SQLSTATE `TR409`, rolling back the merchant) → insert the setup invoice. The setup fee amount is passed from `SETUP_FEE_PKR` in `src/domain.ts`.
- `set_merchant_status(id, status, at)`: active ⇄ paused; pausing twice keeps the first `paused_at`.
- `mark_stand_deployed(id, at)`: assigned → deployed; already deployed is a no-op; anything else raises `TR409`.
- `admin_dashboard_stats()` and the `admin_stand_overview` view (stand + merchant + setup status + tap count).

---

## 3. Screens (built from `ui/`)

Design system: [`ui/counter_point/DESIGN.md`](../ui/counter_point/DESIGN.md). The token set is the inline `tailwind.config` in the mocks, moved to `tailwind.config.ts`, plus two brand tokens the mocks hardcode: `google: #4285F4`, `whatsapp: #25D366`. Where DESIGN.md and the mocks disagree (border radius `lg/xl`), **the mocks win**, because they are what the screenshots show.

Rules for every customer screen:
- Remove the mock's demo header (logo, "Counter Tap / Live Review / Manager Chat" nav, avatar) and the "Artisan Touch" footer. The merchant brand sits inside the card.
- Drop claims we can't back ("Encrypted NFC & POS Tap").
- Touch targets ≥ 56 px tall, single column, max width 540–560 px.
- Material Symbols loaded with `&icon_names=` (only the icons used) to keep the font small.
- Budget: < 100 KB transferred, LCP < 1.5 s on slow 3G emulation.

### 3.1 Rating page — `GET /r/:standId` ← [`ui/customer_feedback_kiosk`](../ui/customer_feedback_kiosk/code.html)

| Element | Source | Change vs mock |
|---|---|---|
| Badge "NFC Tap Verified" | `?s=n` | Shows "QR Scan" for `?s=q`, hidden otherwise |
| "Register 01 • Counter" | `stands.location_note` | Hidden when empty |
| Logo / initials, merchant name | `merchants.logo_url`, `name` | Initials circle when no logo |
| Stars | — | **Start with none selected** (the mock pre-selects 5). CTA is disabled until a star is tapped. Arrow keys move and select (one tab stop) |
| Quick highlights | `domain.ts` positive tags by `category` | Shown for 4–5★ only; 1–3★ chooses issues on the next page instead |
| CTA | — | 4–5★: Google blue, direct link to the review form. 1–3★: amber "Tell the owner privately", links to the feedback page |

Known trade-off: Google's review form opens with empty stars (it has no supported way to pre-fill them), so a 4–5★ customer picks their stars again on Google. Kept deliberately: the star row is the experience the shop owners want.

### 3.2 Private feedback — `GET /r/:standId/feedback?stars=1..3` ← [`ui/private_feedback_whatsapp_resolution`](../ui/private_feedback_whatsapp_resolution/code.html)

| Element | Source | Change vs mock |
|---|---|---|
| Owner card | `owner_display_name`, `owner_photo_url` | Initials when no photo. "Replies within ~3 mins" removed (not a promise we control) |
| "Logged: 2★ Visit" | `stars` query param | Invalid or ≥ 4 → redirect to the rating page |
| Issue chips | `domain.ts` issue tags by `category` | Same grid, toggle with check icon |
| Details textarea | — | 240 chars, live counter |
| Draft preview + CTA | `whatsapp_e164`, merchant name | `wa.me/92…` — **the mock uses an Indian `91` prefix; fixed**. Message built in `client/feedback.ts` |
| Secondary links | — | "Back to rating" only. No Google link on this page (owner decision, 2026-11-07; see §8) |
| Privacy note | — | "Your message is sent from your WhatsApp to the owner." |

### 3.3 System states — `apps/web/src/pages/public/StatePage.tsx`

`not_found` (404), `not_activated`, `paused`, `error` (503, "Please try again"). They reuse the rating card shell. `?preview=1` renders the active page with a "Preview — not recorded" ribbon and logs nothing (used by the admin "Customer Kiosk View" button).

### 3.4 Admin › Merchants & Onboarding — `/admin` ← [`ui/tapreview_dhoraji_admin_stand_provisioning`](../ui/tapreview_dhoraji_admin_stand_provisioning/code.html) (Phase 2)

**Built.** Two screens follow the mock's split: the dashboard (step 1, the form) and a merchant page (step 2, the mock's right-hand "Assigned Stand Preview" column).

Dashboard `/admin`
- KPI cards: active stands (deployed), active merchants, MRR (sum of `monthly_fee_pkr` for active merchants), provisioning queue (stands `assigned`), stands left in the vault.
- Onboarding form (React, controlled fields) posts JSON to `POST /api/admin/merchants` → `provision_merchant`. A 422 shows each field's message with `aria-invalid`, keeping the values; a 409 bind conflict reloads the vault and selects another free stand.
- Input rules: WhatsApp accepts `0300 1234567`, `300-1234567`, `+92 …`, `92…` and stores `92XXXXXXXXXX`; the Google field takes a review link (only `g.page/r/…`, `search.google.com/local/writereview…`, `maps.app.goo.gl`, `goo.gl/maps`, `google.com/maps`) or a bare Place ID; an emptied fee falls back to PKR 2,000 instead of 0; the setup fee defaults to "Not paid yet".
- The mock's "Cycle Stand ID" became a select of vault stands (up to 500, sorted by ID). `/admin?stand=ID` preselects a vault stand. The QR preview always shows the stand that will be submitted.
- "Recent Deployments": the last 3 stands bound to a merchant, with tap counts.

Merchant page `/admin/merchants/:id`
- Per stand: QR image, the NFC and QR URLs with copy buttons, "I wrote and locked the tag" (`nfc_encoded`), "Customer view" (`/r/:id?preview=1`), "Stand insert (PDF)" (A6, `pdfkit`, one page), "Mark deployed".
- Setup fee: mark paid (method) or mark not paid. Recording a payment twice keeps the first one.
- Subscription: pause / resume. Pausing stops routing immediately; resuming restores it.

### 3.5 Admin › Stands & Hardware, Subscription Billing, Reports (Phase 2–4, no mock)

Built from the provisioning page's KPI cards and "Recent Deployments" list rows.
- **Stands & Hardware** (built): vault table (ID, status, merchant, taps, last tap, print insert), "Generate a batch" (prefix + range, e.g. DHRJ 1–50), "Import a list" (`ID` or `ID,counter position` per line; nothing is imported if any line is invalid; existing IDs are skipped and reported). Retiring a stand is not built yet.
- **Subscription Billing**: due / overdue list, "Mark paid" (method + date), "Send reminder" (opens a prefilled `wa.me` link to the merchant from the operator's phone, sets `reminder_sent_at`).
- **Reports**: per-merchant funnel (scans → ratings → Google clicks), star distribution, WhatsApp intercepts, 30-day trend (Chart.js), stand health ("0 scans in 3 days").

### 3.6 Agent login — `/login` (Phase 2)

**Built.** One card in the same style. Supabase email + password, rate-limited to 10 attempts per 15 minutes per IP.
- Access and refresh tokens live in httpOnly, `SameSite=Lax` cookies, `Secure` when `PUBLIC_BASE_URL` is https.
- `requireAgent` (API) verifies the access token (`auth.getUser`), refreshes it with the refresh token when it has expired, then requires an `agents` row. A failed check answers 401 without clearing cookies, so a parallel request's fresh tokens survive; the web app's admin loaders turn the 401 into a redirect to `/login?next=…`.
- After sign-in the agent returns to the page they were on (`next` is limited to `/admin…` paths).
- Logout revokes the Supabase session (refreshing first if the access token has expired) and clears the cookies.
- Writes to `/api/auth/*` and `/api/admin/*` must have a JSON body (415 otherwise; an HTML form on another site can't send one without a CORS preflight) and, when an `Origin` header is present, it must be the web app's (403 otherwise).

---

## 4. Routes & API

**Web app (Vercel).** `/r/:standId` (rating), `/r/:standId/feedback?stars=1..3` (private page; other values go back to the rating page), `/login`, `/admin`, `/admin/merchants/:id`, `/admin/stands`; anything else shows "We couldn't find this stand". Every path that isn't a built asset is served `index.html`.

**API (Render, reached as `/api/*` through Vercel).** All JSON; shapes are defined in `packages/shared/src/api.ts`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/healthz` | public | Liveness (Render health check) |
| GET | `/api/public/stands/:standId` | public, 120/min/IP | Stand page data. Query `s=n\|q`, `preview=1`, `view=rating\|feedback`. 404 `{state:'not_found'}`; 200 `{state:'not_activated'\|'paused'}` or the active stand |
| POST | `/api/events` | public, 60/min/IP | Body `{ eventId, type, standId, source, stars?, tags?, details? }`, client types `rating\|google_click\|whatsapp_click`. 204 on success or duplicate, 400 invalid, 404 unknown/inactive stand, 503 DB down |
| POST | `/api/auth/login` | — (10 per 15 min/IP) | `{email, password}` → 200 `{agent}` + cookies · 401 wrong · 403 not an agent |
| GET | `/api/auth/me` | agent | `{agent}` or 401 |
| POST | `/api/auth/logout` | — | Revokes the session, clears cookies → 204 |
| GET | `/api/admin/dashboard` (`?stand=ID`) | agent | KPIs, vault stand IDs, recent deployments, form defaults |
| POST | `/api/admin/merchants` | agent | Provision → 201 `{merchantId}` · 422/409 `{error, fields}` |
| GET | `/api/admin/merchants/:id` | agent | Merchant, setup invoice, stands with NFC/QR URLs (non-UUID → 404) |
| POST | `/api/admin/merchants/:id/setup-payment` · `/setup-payment/reopen` · `/status` | agent | `{method}` / `{}` / `{status: active\|paused}` → 204 |
| POST | `/api/admin/stands/:id/deploy` · `/nfc-encoded` | agent | → 204 (deploy is idempotent; 409 if not assigned) |
| GET | `/api/admin/stands` | agent | Every stand with tap counts |
| POST | `/api/admin/stands/generate` · `/import` | agent | `{prefix, from, to}` / `{csv}` → 200 or 422 `{added, skipped, errors}` |
| GET | `/api/admin/stands/:id/qr.png` (`?s=n` for the NFC URL) · `/insert.pdf` | agent | Print assets |

**Event rules.** `scan` is server-only, logged once per stand per session (`tr_sid` cookie with a 30-minute sliding expiry; `tr_scan` remembers the last 10 stands scanned). Client events carry a client-generated `eventId`, **one per user choice** (a star selection, the WhatsApp tap, the public-review tap), and inserts use `ON CONFLICT (event_id) DO NOTHING`, so double taps and retried beacons are recorded once. Changing the star rating is a new choice and records a new `rating`. Highlight tags are only accepted on 4–5★ events; control characters are rejected. Storage errors are classified: SQLSTATE classes 22/23 → 400 (permanent, logged as a warning), everything else → 503 (transient). Events are never logged in preview mode. Raw IPs are never stored: `ua_hash = sha256(secret ‖ date ‖ ip ‖ user-agent)`, so it cannot be joined across days.

**Environment — API (`apps/api/.env` locally, Render dashboard in production)**

| Var | Required | Purpose |
|---|---|---|
| `PORT` | no | Render sets it; dev scripts pin 4100 |
| `PUBLIC_BASE_URL` | with `supabase` | The **web app's** address (`https://tapreview.pk`), baked into QR codes and NFC links. An `https://` URL turns on `Secure` cookies |
| `DATA_SOURCE` | no (`supabase`) | `memory` runs on `apps/api/data/seed.json` with no database |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | when `DATA_SOURCE=supabase` | Server-only data access |
| `SUPABASE_ANON_KEY` | when `DATA_SOURCE=supabase` | Agent sign-in and token refresh only; never sent to the browser |
| `EVENT_HASH_SECRET` | with `supabase` | Salt for `ua_hash` (≥ 16 chars). `render.yaml` generates it once |
| `TRUST_PROXY` | no (`0`); **`2` in production** | Browser → Vercel → Render is two proxies; the wrong value makes every visitor share one rate-limit bucket. Verify after the first deploy: the "agent signed in" log line records `ip` and the forwarded chain `ips`; `ip` must be the agent's real address |
| `ALLOWED_ORIGINS` | no | Extra web origins whose writes are accepted, comma-separated (e.g. `https://www.tapreview.pk`). `PUBLIC_BASE_URL`'s origin is always allowed |
| `DATABASE_URL` | scripts only | Session-pooler connection for `db:migrate` / `db:verify` |

The web app has no environment variables: it only calls `/api` on its own origin. The Render address it forwards to is in `apps/web/vercel.json`.

---

## 5. Phases

### Phase 1: Foundation & Micro-Pilot (Weeks 1–2)
**Goal:** Validate the technical workflow, build the customer UI, and test Google/WhatsApp routing on real phones.

Tech tasks
- [x] Scaffold the TypeScript Express app (strict `tsc`, `tsx` dev), Tailwind build, config validation, logging (pino).
- [x] Supabase project (Singapore) created and migrated (demo `seed.sql` not loaded into the hosted project).
- [x] Router `/r/:standId` with state resolution and the 60 s cache.
- [x] Screens 3.1–3.3 converted from the mocks.
- [x] `POST /api/events` with validation, idempotency and rate limiting.
- [x] Tests: unit (services), route (supertest) — see §6.
- [ ] Deploy to Render; point a staging subdomain at it.
- [ ] Configure deep links: `https://search.google.com/local/writereview?placeid=<PLACE_ID>` and `https://wa.me/92XXXXXXXXXX?text=…`.

Validation test (device matrix — record pass/fail and time-to-page)

| Device | NFC tap | QR scan | Google hand-off (signed in / out) | WhatsApp hand-off (installed / not) |
|---|---|---|---|---|
| Android 12+ Chrome | | | | |
| Android low-end (Go edition) | | | | |
| iPhone XS+ (background NFC) | | | | |
| iPhone 7/8 (NFC needs Control Centre reader) | | | | |

Exit criteria: tap-to-rendered-page < 2 s on 4G; both hand-offs open the native app when installed; events visible in Supabase.

### Phase 2: Hardware Sourcing & System Build (Weeks 3–4)
**Goal:** Source physical materials, finalize branding templates, and build the admin portal.

Hardware
- [ ] Procure 50 custom acrylic A6/A7 counter stands.
- [ ] Source NTAG213 (144 bytes; enough) or NTAG216 tags and high-grade QR print stickers.
- [ ] Write URLs with NFC Tools / a batch encoder: NFC `https://tapreview.pk/r/DHRJ-STAND-0NN?s=n`, QR `…?s=q`. **Lock each tag after writing** so it can't be overwritten.
- [ ] Every stand carries both NFC and QR (older iPhones can't read NFC in the background).

System
- [x] Supabase Auth, `agents` table, login screen (3.6).
- [x] Admin › Merchants & Onboarding (3.4) with the `provision_merchant` function.
- [x] Stands & Hardware page with batch generate and list import; QR PNG and A6 insert PDF.
- [x] Hosted Supabase project (Singapore, `aws-0` session pooler): both migrations applied with `npm run db:migrate`, `npm run db:verify` passes 14/14, first admin agent linked with `npm run agent:add`.
- [x] Generate all 50 stands (`DHRJ-STAND-001` … `050`) as `in_vault` in the hosted project.
- [ ] Print the 50 inserts and write + lock the NFC tags.
- [ ] Not built yet: retiring a stand, editing a merchant after onboarding, uploading logos/owner photos (Supabase Storage).

Exit criteria: 50 stands `in_vault`, each with a printed insert that resolves to the "being set up" page.

### Phase 3: Merchant Pitching & Onboarding (Weeks 5–6)
**Goal:** Onboard the first cohort of 10–15 Dhoraji merchants using the Merchant Pitch Kit.

Sales collateral
- [ ] Physical pitch kits with a sample stand bound to a demo merchant (live 5★ and 2★ demo).
- [ ] Target high foot-traffic categories: salons, boutique cafés, sweet shops, clinics.
- [ ] Pitch wording: "turn happy customers into Google reviews and hear complaints privately first" — **not** "block bad reviews" (see §8).

Onboarding checklist (per merchant, done in `/admin`)
- [ ] Google Business Profile exists and is verified; copy the review link (GBP → "Ask for reviews") or find the Place ID with Google's Place ID Finder.
- [ ] WhatsApp number that the owner actually reads (+92, validated).
- [ ] Owner display name and optional photo/logo.
- [ ] Collect the PKR 5,000 setup fee; mark the setup invoice paid (method recorded).
- [ ] Test the live link on the owner's own phone with them.

Exit criteria: 10+ merchants `active` with paid setup invoices.

### Phase 4: Field Deployment & Continuous Operations (Weeks 7–8)
**Goal:** Install stands at cash counters, train staff, and track initial review volume.

Field operations
- [ ] Mount stands at the point-of-sale counter at eye level next to where customers pay.
- [ ] Brief cashier/staff: "*Tap your phone here to leave us quick feedback!*"
- [ ] Mark each stand `deployed` in the admin after a test tap on site.

Monitoring
- [ ] Reports page (3.5): daily scans, star distribution (4–5★ vs 1–3★), Google clicks, WhatsApp intercepts.
- [ ] Stand health: flag any deployed stand with 0 scans in 3 days → field visit.
- [ ] First monthly invoices generated on each merchant's `billing_day`; reminders sent manually via `wa.me` from Billing.

Exit criteria: every deployed stand logs scans; ≥ 30 % of scans end in a rating.

### Phase 5: Scale & Monetization Expansion (Month 3 Onward)
**Goal:** Expand to 50 locations and collect PKR 2,000/month recurring fees.

Financial cycle
- [ ] WhatsApp Cloud API (Meta Business verification, approved *utility* templates) for invoice reminders on day 0, +3 and +7 overdue.
- [ ] Render Cron Job: daily invoice generation and overdue marking, weekly digest.

Optimization
- [ ] Weekly digest per merchant, e.g. *"This week your stand sent 42 customers to Google and caught 4 private complaints."* Wording must say "sent to Google", not "generated reviews": we see clicks, not posted reviews.
- [ ] Stretch: Google Business Profile API (owner grants access) to count real reviews and the rating trend.
- [ ] Stretch: English / اردو toggle on customer pages.
- [ ] Expand to more neighbourhoods with a new stand prefix (e.g. `KHI-STAND-001`).

---

## 6. Testing & QA

- **Typecheck:** `npm run typecheck` (every workspace) runs before tests.
- **API unit + route tests (`apps/api/tests`, Vitest + supertest on the memory backend):** stand ID normalisation, `resolveStandState`, review-URL building, WhatsApp and Google-link validation, event validation, UA hashing, TTL cache; every public state and status code, preview and feedback views log nothing, one scan per session per stand, `/api/events` 204/400/404 and duplicate `eventId` stored once; sign-in, refresh, logout revocation, cookie flags, JSON-only and Origin checks; onboarding 201/422/409; payment, pause, deploy and NFC actions; stand import; QR/PDF.
- **Web tests (`apps/web/src/__tests__`, Vitest + Testing Library):** stars start empty, 4–5★ link to Google, 1–3★ link to the private page, arrow keys, one event ID per choice, preview sends nothing; the WhatsApp message and link, no Google link on that page; loaders for every stand state, API outage, the `stars` redirect and the sign-in redirect.
- **E2E (Playwright, Phase 2):** iPhone 13 and Pixel 7 viewports — 5★ → Google href; 2★ → feedback → `wa.me/92…` href with the selected issues in the text.
- **Field checklist per stand:** NFC tap (Android + iPhone), QR scan, correct merchant name, Google link opens the right business, WhatsApp opens the owner's chat.

---

## 7. Security & privacy

- RLS on every table; service-role key only on the server; Supabase keys only in Render env vars.
- Rate limit on `/api/events`; strict validation (types, stars 1–5, ≤ 6 tags of ≤ 40 chars, details ≤ 240).
- No raw IP addresses stored; `ua_hash` rotates daily.
- Customer feedback text kept for 12 months, then deleted by a scheduled job (Phase 5).
- The feedback page says the message goes to the owner from the customer's own WhatsApp.
- Web (`apps/web/vercel.json`): CSP limited to self + Google Fonts, HSTS, `X-Frame-Options: DENY`, `noindex`, no public source maps. API: helmet with `default-src 'none'` (JSON only).
- Writes need a JSON body and an allowed `Origin`; sign-in is limited per IP **and per email address** (10 per 15 minutes each).
- Vercel builds production only (`ignoreCommand`), so preview deployments can't send real scans or events to the production API.

---

## 8. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Google review gating.** Google's policy forbids selectively soliciting positive reviews or discouraging negative ones; violations can get reviews removed or the listing penalised. | High | **Accepted risk (decision 2026-11-07):** the low-star page has no Google link. Mitigations kept: no wording that promises to block bad reviews, private feedback is framed as "tell the owner first", and customers can still go back and pick 4–5★. Revisit if Google flags a listing. |
| Posting a Google review needs a signed-in Google account | Lower conversion on iPhones without a Google account | Measured in the Phase 1 matrix; reassurance copy kept short; not fixable on our side. |
| We see clicks, not outcomes | Over-claiming results to merchants | Report "sent to Google" and "WhatsApp opened"; GBP API as a stretch goal. |
| NFC support varies (older iPhones, cases, metal counters) | Missed taps | QR on every stand; test placement on site; NTAG on the top face of the acrylic. |
| Wrong Place ID or WhatsApp number at onboarding | Customers sent to the wrong place | "Test Place ID Link" + live test on the owner's phone in the onboarding checklist. |
| Render or Supabase outage | Stands show an error | 503 state page; uptime monitor alerting the operator's WhatsApp/email. |
| Calls made straight to the Render address skip Vercel and can fake `X-Forwarded-For` | IP-based limits on `/api/public` and `/api/events` can be bypassed (analytics spam); sign-in guessing is still capped per email | Accepted for launch. Fix when it matters: a Vercel Routing Middleware that adds a secret header, and the API rejecting `/api` requests without it |
| Non-payment | MRR leakage | Reminders from Billing; pause the merchant to switch the stand to the neutral thank-you page. |

---

## 9. Launch checklist & KPIs

Launch checklist
- [ ] `tapreview.pk` registered, pointed at Vercel, TLS active.
- [ ] API deployed from `render.yaml`; secrets set in Render (§4), `PUBLIC_BASE_URL=https://tapreview.pk`, `TRUST_PROXY=2`.
- [ ] Web deployed on Vercel with Root Directory `apps/web`; the `/api` rewrite in `apps/web/vercel.json` points at the real Render URL.
- [ ] Supabase point-in-time recovery or daily backups on.
- [ ] Uptime monitor on `/healthz` and one real `/r/<demo-stand>`.
- [ ] Seed/demo merchant hidden from reports.

KPIs

| KPI | Target (month 3) |
|---|---|
| Scans per deployed stand per day | ≥ 5 |
| Rating rate (ratings ÷ scans) | ≥ 40 % |
| Share of 4–5★ | tracked, no target (must not be engineered) |
| Google click-through (google_clicks ÷ 4–5★ ratings) | ≥ 70 % |
| Private intercepts per merchant per week | tracked |
| Active merchants / MRR | 50 / PKR 100k |
| Overdue invoices > 7 days | < 10 % |
