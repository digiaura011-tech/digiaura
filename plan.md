# DG AURA — Implementation Plan

**Based on:** `specs.md` v1.6 (approved) · **Domain:** digiaura.digital
**Version:** 1.6 — checkout errata (migration `0006`)
**Date:** 2026-12-17

*Revision history:* v1.0–v1.1 (2026-10-13 — initial plan + review fixes); **v1.2 (2026-12-15)** — Hostinger hosting-constraint errata (deployment model, scheduled jobs, staging environments, hosting spike, admin uploads, image/sharp safety, env vars, download route); **v1.3 (2026-12-15)** — actual Hostinger resources (1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore), `output: "standalone"` + startup/deployment verification, manual delivery vs. hourly maintenance distinction, strengthened T0.9 checks, AC-13 expanded; **v1.4 (2026-12-17)** — aligned to `specs.md` v1.5 (five-page storefront with independent Home, `/digital-assets` and `/ebooks` listings with search/subcategory/price filters and sorting on one reusable component, `/product/[slug]` shared by both roots, `/about` + `/contact`, 301 redirects; `categories` table + Category Management + migration/backfill; featured Offer on Home via `products.is_featured_offer`; ten-field admin product form; AC-1–AC-21 traceability; M2/M6 estimates adjusted to ~16–22 focused days). **T0.9 deployment spike waived by owner (2026-12-17):** M1 is ungated; Hostinger build/startup/resource checks are verified on the real application at first deploy/M8 before launch; the spike files merged via PRs #1–#3 are removed from `main` before the M1 scaffold. **v1.5 (2026-12-17)** — aligned to `specs.md` v1.5.2: migration `0005_products_public_sort_order.sql` adds `products.sort_order` to the `products_public` view so listing queries use the FR-1.6 stable tiebreakers (`sort_order`, `created_at desc`, `id`); catalog URL parsing, escaping and sort contract live in `lib/catalog.ts` with unit tests; no phase/scope change. **v1.6 (2026-12-17)** — aligned to `specs.md` v1.6 (checkout errata, no requirement change): migration `0006_checkout_precreated_order.sql` relaxes `orders.user_id/full_name/email/phone` to nullable for pre-created `awaiting_payment` orders (enforced back by `orders_submitted_required` on submission), adds `delivery_email_attempts` for the hourly ≤3 E3/E4 retry, and adds service-role helper RPCs `admin_email_blocked`, `auth_user_id_by_email`, `otp_claim_attempt`; M3 implementation follows the approved FR-4 flow unchanged.

---

## 1. Approach & Milestones

Build in 9 phases, ordered so each phase is demoable before the next starts. Single-developer estimate: **~16–22 focused days**, plus a **separate buffer for external dependencies** (DNS propagation, Resend domain verification, legal review of policy pages) — those are outside dev control and should not be counted as build days.

| # | Phase | Delivers | Est. |
|---|---|---|---|
| M0 | Accounts & infrastructure | Supabase, Resend, Turnstile, **existing Hostinger plan + DNS verified**; T0.9 deployment spike **waived** (real-app deployment checks deferred to M8) | 1 d |
| M1 | Foundation | Next.js 16 scaffold (spike code removed), Supabase clients, env validation, auth guards (role + AAL2), **v1.5 DB migration (categories, guards, `products_public`, 5-table RLS) + RLS tests + CI pipeline** | 2–3 d |
| M2 | Storefront | Five primary pages (**Home**, **Digital Assets**, **Ebooks**, **About**, **Contact**), one reusable catalog listing (search / subcategory / min–max price / sort), featured Offer on Home, product detail, 301 legacy redirects, SEO, legal pages, empty states, **headers baseline** | 3 d |
| M3 | Checkout | `startOrder` (post-mount), payment instructions, upload, OTP, Turnstile, submit, **hourly cron (GitHub Actions trigger)** | 3 d |
| M4 | Email system | Resend client, templates E0–E4, Supabase custom SMTP (E5), **quota guards** | 1–2 d |
| M5 | Account & downloads | Login/reset pages, `/account`, hardened `/api/download/[orderId]` | 1–2 d |
| M6 | Admin | Role+AAL2 authz, review queue, race-safe approve/reject, product CRUD (10-field form + dynamic categories), **Category Management**, payment-method CRUD, scripts | 3–4 d |
| M7 | Hardening & tests | Rate-limit audit, header enforcement, sanitization audit, catalog/unit tests, Playwright smoke, AC-1–AC-19 sign-off | 1–2 d |
| M8 | Deployment & launch | First **Hostinger GitHub deploy** (Node 22, builds/serves), CI `.zip` fallback, production Supabase, DNS/SPF/DKIM, **live-host build/resource checks (replaces T0.9)**, runbook | 1 d |

**Dependency notes:**
- **T0.9 waived (owner decision, 2026-12-17):** the Hostinger deployment spike is skipped and no longer gates M1. The spike branch was merged into `main` via PRs #1–#3; those file additions are reverted before the M1 scaffold. All deployment checks (production build, startup, standalone static copy, RAM under 1 GB, simultaneous customer/admin requests, complete 5 MB screenshot upload, no unexpected restarts, 40-process-limit behaviour, disk/inode headroom, runtime env var, real client IP) are verified on the **real application at first deploy and in M8 before launch** (T8.1, T8.6).
- M0 DNS work is on the critical path for M4 (Resend domain verification) — start it immediately; develop emails against Resend's test sender to preserve quota. Resend (T0.4) and Turnstile (T0.5) accounts are requested from the owner in parallel with M1/M2.
- M1's migrations are a hard prerequisite for everything; **RLS tests and the CI pipeline are written in M1, not deferred to M7** — a policy mistake is cheap to fix before anything is built on top of it. CI also runs `next build`, which since the local workstation cannot run SWC (and T0.9 was waived) is the primary build early-warning.
- M2 depends on M1's seed (both roots, all subcategories, seed products + featured offer) and on `products_public`.
- M3 depends on M4 only at the final step (E1/E2); the checkout flow is testable first with the dev email logger.
- M6 can start as soon as M1 exists, in parallel with M3/M5; Category Management and the product form depend on the M1 `categories` constraints/guards.

---

## 2. Repository Structure

```
digiaura/
├─ .github/workflows/ci.yml        # lint, typecheck, Vitest, RLS tests, next build (from M1)
├─ .github/workflows/cron.yml      # hourly /api/cron/hourly (CRON_SECRET) + daily keep-alive ping
├─ next.config.ts                  # output: "standalone"; images.unoptimized; 301 legacy redirects
├─ proxy.ts                        # optimistic redirects for /admin, /account (Next 16)
├─ app/
│  ├─ (store)/                     # public layout: five-item nav + footer
│  │  ├─ layout.tsx                # Home · Digital Assets · Ebooks · About · Contact
│  │  ├─ page.tsx                  # "/" independent Home (200): brand intro + featured offer + newest 8
│  │  ├─ digital-assets/page.tsx   # CatalogListing root = Digital Assets
│  │  ├─ ebooks/page.tsx           # CatalogListing root = Ebooks
│  │  ├─ product/[slug]/page.tsx   # detail + metadata/OG (shared by both roots)
│  │  ├─ about/page.tsx  contact/page.tsx
│  │  └─ terms/  privacy/  refund-policy/
│  ├─ checkout/[slug]/page.tsx     # read-only render + startOrder client call (FR-4)
│  ├─ login/  forgot-password/  reset-password/
│  ├─ account/                     # orders list, download buttons, password change (noindex)
│  ├─ admin/
│  │  ├─ layout.tsx                # requireAdmin (role + aal2) + nav badge
│  │  ├─ page.tsx                  # queue + counters + >20h highlight
│  │  ├─ orders/[id]/page.tsx      # detail: screenshot, approve/reject, resend
│  │  ├─ products/page.tsx         # CRUD (FR-6.5 ten-field form)
│  │  ├─ categories/page.tsx       # Category Management (FR-6.8)
│  │  └─ payment-methods/page.tsx  # CRUD
│  ├─ api/download/[orderId]/route.ts   # FR-9 single download path (hardened)
│  ├─ api/cron/hourly/route.ts          # 48h purge + orphan sweep + failed E3/E4 retry (CRON_SECRET)
│  └─ sitemap.ts  robots.ts
├─ actions/                        # server actions (all zod-validated, guarded)
│  ├─ checkout.ts                  # startOrder, requestOtp, verifyOtp, submitProof
│  ├─ auth.ts                      # login, logout, changePassword, reset
│  └─ admin/                       # review.ts, products.ts, categories.ts, methods.ts
├─ lib/
│  ├─ env.ts                       # zod env validation at boot
│  ├─ headers.ts                   # security headers + report-only CSP
│  ├─ supabase/                    # client.ts (browser), server.ts (cookies), admin.ts (service role)
│  ├─ auth/                        # requireAdmin (app_metadata.role + aal2), session helpers
│  ├─ catalog.ts                   # URL filter/sort parsing + products_public query builder
│  ├─ categories.ts                # category tree helpers (active subcategories by root)
│  ├─ markdown.ts                  # sanitizing renderer (react-markdown + rehype-sanitize)
│  ├─ email/                       # resend.ts + templates/e0..e5.tsx (escaped interpolation)
│  ├─ validation/                  # zod schemas shared by forms/actions (product, category, checkout)
│  ├─ otp.ts  turnstile.ts  rate-limit.ts  download-token.ts
├─ components/                     # CatalogListing, ProductCard, FilterBar, OfferSection, ...
├─ scripts/                        # promote-admin.ts, seed.ts, copy-static.mjs, backup.sh, purge-screenshots.ts
├─ supabase/migrations/
│  ├─ 0001_schema.sql              # tables incl. categories + products v1.5 + rate_limits; indexes; guards; products_public
│  ├─ 0002_rls.sql                 # profiles trigger + RLS on 5 tables (Appendix A §1–2, §8c) + otp_codes (no client policies)
│  ├─ 0003_storage.sql             # buckets + policies + bucket-level file limits
│  └─ 0004_seed.sql                # roots + subcategories + seed catalog (spec §10)
├─ tests/                          # unit + RLS (from M1) + e2e smoke
├─ docs/                           # ops-runbook.md, acceptance-signoff.md, secrets-checklist.md
└─ .env.example                    # every var from spec §2
```

---

## 3. Key Technical Decisions

| Topic | Decision | Rationale |
|---|---|---|
| Framework | **Next.js 16.x (pinned)** + TypeScript strict, App Router | Spec §2. In Next 16, `middleware.ts` is **replaced by `proxy.ts`** (codemod exists) — use `proxy.ts`. It is only an **optimistic redirect layer**; authorization is **re-checked in every server action and route handler** (S9) |
| **Runtime config** | `next.config.ts`: **`output: "standalone"`** + **`images.unoptimized`** + legacy 301 redirects | Hostinger's Node.js app runner starts the standalone server itself — exact **startup command and deployment directory** are documented in T0.3 and verified on the real app at first deploy/M8 (T0.9 waived). `output: "standalone"` does not copy `.next/static` or `public/`, so the build includes the copy step (`scripts/copy-static.mjs`). There is no runtime image optimizer on a 1 vCPU / 1 GB host |
| **Navigation (v1.5)** | Exactly **five** primary pages in fixed order: **Home · Digital Assets · Ebooks · About · Contact**; labels fixed in code, never read from the database | Spec §3. Subcategories are filters, never nav items and never their own route. `/about` and `/contact` are static (no contact form in v1) |
| **Home (v1.5)** | `/` is an independent page (HTTP 200): brand introduction + **featured Offer** section (when published) + newest 8 published products across both roots, excluding the featured offer | Spec FR-2, §3. Never renders a listing page; never shows the same product twice; friendly empty states |
| **Listings (v1.5)** | One reusable `CatalogListing` component + one server-side query builder (`lib/catalog.ts`) shared by `/digital-assets` and `/ebooks`; URL state `?q=&subcategory=&min=&max=&sort=`. Search = `ilike` on title/tagline/description (trimmed, ≤100 chars, `%`/`_` escaped); filter by **active** subcategory; inclusive min/max USD; sort `newest` (default) / `price-asc` / `price-desc` with tiebreakers `sort_order`, `created_at desc`, `id`; unknown/inactive slug ignored; `min > max` ⇒ empty state; no pagination until >100 products; no FTS | Spec FR-1, §7. One query against `products_public` (no N+1, no client fetching). Stable, shareable filter state |
| **Categories (v1.5)** | `categories` table (self-referencing, max depth 2). Two fixed roots seeded and immutable (DB trigger `categories_guard` + UI); subcategories admin-managed via `/admin/categories` (name, slug, description, `sort_order`, `is_active`). Product → exactly one **subcategory** (`products.category_id`; trigger `products_category_guard` rejects roots). Deletion restricted while products exist | Spec FR-6.8, §5. New categories reach filters and the product form on the next request — no deploy, no cache purge |
| **Visibility (v1.5)** | A product is customer-visible only when `status = 'published'` **and** its subcategory `is_active = true` — enforced in the `products` RLS policy **and** in the `products_public` view (`security_invoker = true`) | Spec FR-1.2, FR-3.4, FR-6.8. Listings, detail and Home cannot disagree; deactivation hides products without deleting or reassigning them; reactivation restores them |
| **Offer (v1.5)** | `products.is_featured_offer boolean` + `compare_at_price_usd`; **partial unique index** where `is_featured_offer and status = 'published'` (≤ 1 published offer). Publishing a new featured offer unpublishes the previous one in the same transaction. Offer is a normal product in a subcategory and uses the same checkout/download path. No `/offer` route (301 → `/`); its product still appears in its root listing | Spec FR-2, §5. One table, one payment flow; no offer category or second entity |
| **Product form (v1.5)** | Ten fields: cover image, title, slug (auto, editable, unique, collision gets numeric suffix), short tagline (≤200), full description (markdown → sanitized), price USD, **main category (root)**, **subcategory (loaded dynamically for that root)**, deliverable file (≤50 MB), draft/published/archived. Plus Feature-as-Offer + compare-at price (must exceed price). Server re-validates that the subcategory belongs to the selected root | Spec FR-6.5, FR-6.8. One product = one primary subcategory (no multi-category in v1) |
| Mutations | Server Actions for all forms; Route Handlers only for `/api/download` and `/api/cron/hourly` | Download needs a 302 redirect; cron needs a secret header |
| Supabase SSR | `@supabase/ssr` cookie sessions; **separate service-role client, server-side only** | M2: all order writes + signed URLs use the service role |
| Order writes | Exactly the conditional `UPDATE … WHERE status='awaiting_payment'` of spec Appendix A §5 | M6 idempotency; price is never client-supplied (M2) |
| **Order creation** | **Never during render.** `/checkout/[slug]` renders read-only; after mount a client call hits the **`startOrder` server action once** — rate-limited per IP and per session cookie — which creates *or reuses* the `awaiting_payment` order (server-side price snapshot) and returns `order_no` | Server Components can't set cookies during render; DB writes from a GET render would let crawlers/prefetch create orders and eat the free DB |
| **New-account passwords** | **Every account gets its password at checkout** — the password field of FR-4.5, used when the email has no account yet. Silent OTP sign-in for existing accounts never requires it. `/login` requires it; forgot-password is the recovery path; change-password requires the current password. **No passwordless accounts exist by construction** (fallback "set password" flow only as defense-in-depth) | Resolves the gap between OTP checkout and password-assuming pages |
| **OTP (FR-4.6)** | Custom OTP table `otp_codes`: **HMAC-SHA256 keyed hash** (server secret) — plain SHA-256 of a 6-digit code is brute-forceable in ms if leaked; code **bound to email + order id**, **single-use** (deleted on success), **constant-time compare**, 10-min TTL, attempt cap enforced **atomically in SQL** (increment-and-check in one statement), 3 resends/10 min, plus a **global daily OTP send cap**. Sent as **E0 via Resend API** | Supabase's built-in email OTP can't verify codes for non-existent users (needed before account creation); uniform for new + existing emails; atomicity blocks parallel attempt-bypass |
| Password reset | Supabase `resetPasswordForEmail` → **custom SMTP (Resend SMTP)** | E5 per spec; separate from Resend API sends but **same daily quota** |
| Turnstile | Verified server-side in checkout + login before any write | FR-4.7; secret never client-side |
| Rate limiting | In-memory sliding window for general throttling; **database-backed** (`rate_limits` table, atomic increment-and-check) for **security-critical paths: OTP request/verify, login** | Hostinger may restart or multi-worker the Node process — counters must survive; resets can't disable security limits |
| Uploads | Signed upload URL per order → direct-to-storage → submit passes only the path → server sniffs magic bytes + strips EXIF (sharp). **Bucket-level `file_size_limit` (5 MB) + `allowed_mime_types` on `payment-proofs`. Failed magic-byte check ⇒ delete object immediately, never link to order. Orphan sweep in hourly cron.** Admin cover images and product files use the same direct-to-storage pattern; cover images are resized to max 1200 px WebP at upload | S2: the server only sees the file after storage, so bucket limits make AC-17(a)'s 6 MB rejection a real server-side guarantee |
| Pricing | Read from `products` server-side at `startOrder`; snapshotted; never updated at submit. Order rows keep their own `product_title` / `amount_usd` snapshots | M2; later product edits never rewrite history |
| Downloads | `/api/download/[orderId]`: session-owner OR hashed `download_token` → **60 s signed URL** (`Content-Disposition: attachment`) → 302. Response sets **`Referrer-Policy: no-referrer`**. Token: **expires 90 days after approval, capped at 50 downloads**, revocable (clear hash); constant-time compare; audit fields | S1 + bearer-token leakage via referrers/logs; expiry/cap bound the blast radius of a shared link |
| Review race | `UPDATE … WHERE status='pending' RETURNING *`, 0 rows ⇒ conflict; email post-commit | S5 |
| Markdown | `react-markdown` + `rehype-sanitize` | S7 |
| Validation | `zod` schemas in `lib/validation`, imported by forms and actions; mirror DB constraints (`categories_guard`, `products_category_guard`, slug regex, compare-at > price) | One source of truth |
| Styling | Tailwind CSS, mobile-first; small hand-rolled component set | Spec; no heavy UI kit |
| **Hourly job** | `GET /api/cron/hourly` (header `CRON_SECRET`): **(a)** purge `awaiting_payment` >48 h + their files, **(b)** sweep orphan uploads, **(c)** retry failed **E3/E4** sends (≤3 attempts, then flag `delivery_email_error`). **Maintenance only — it never initiates delivery** (E3 is approval-triggered; the 24-hour commitment is manual). Processes work in **bounded batches**, **idempotent** and safe to re-run, finishing **well under Hostinger's 120 s request timeout**. **Primary trigger: a scheduled GitHub Actions workflow** calling the endpoint with the `CRON_SECRET` header — the same workflow also sends the **daily Supabase keep-alive ping**; verify GitHub's rules for disabling scheduled workflows after repo inactivity. **Hostinger cron is an optional alternative only if verified** (M0) | Reuses one infrastructure piece for three cleanup duties; no background workers on Hostinger; E3 is the delivery email — transient Resend failure must not strand a paying customer until an admin notices |
| Testing | **RLS tests written in M1** (anon + authenticated JWTs vs. all 5 tables/buckets + category guards + `products_public`), local Supabase CLI + staging Supabase project, run in **CI from M1** on every migration change; Vitest unit tests (incl. catalog query builder + category validation); **Playwright smoke** (Home → listing filters → product → checkout → approve → download) in M7 | Maps to AC-1–AC-19; cheap fixes early |

### Environments (staging definition)

| Environment | What it is | Used for |
|---|---|---|
| **Local dev** | Next.js dev server + **Supabase CLI** (`supabase start`) — local Postgres/Storage/Auth | Day-to-day development, RLS tests |
| **Staging** | A **separate Supabase Free project** (verify the Free-plan project limit per organization) | Migration rehearsal, real email sends to team inboxes, Playwright smoke |
| **Pre-launch staging (Hostinger)** | The **single Hostinger site on its temporary URL, before DNS cutover** | First real deploy + live end-to-end smoke + T0.9-replacement resource checks (T8.1) |
| **After launch** | Production | Regression checks via **PR previews only if they do not count against the one-site limit (verify)**; otherwise test locally |

---

## 4. Phase Detail

### M0 — Accounts & infrastructure
1. Create **Supabase Cloud** project (Free); record URL/publishable/secret keys. **Done** (T0.1 — project `prcyjgfzvwiuskotinyk`, new API keys in `.env.local` only).
2. **Hosting is already purchased — verify, don't re-buy:** confirm resources (**1 GB RAM, 1 vCPU, 10 GB disk, max 40 processes, 100 GB/month bandwidth, Singapore**; PHP workers 20 not used by Node.js) and the `digiaura.digital` **DNS configuration** — both verified and recorded in T0.2/T0.3. Remaining app mapping/startup config (Node.js app creation at Hostinger) happens at **first deployment/M8 (T8.1)**; it does not gate M1. **T0.9 is waived (owner, 2026-12-17).**
3. Create **Resend** account; add + verify `digiaura.digital`; generate API key; prepare SPF/DKIM/DMARC DNS records. Plan dev-mode sending on Resend's **test sender** to preserve quota. *(Needs owner-provided account/key — requested.)*
4. Create **Cloudflare Turnstile** site (free). *(Needs owner-provided site key + secret — requested; Cloudflare test keys may be used locally meanwhile.)*
5. Record everything in `.env.example` + `docs/secrets-checklist.md` (never commit real values). `.env.example` now lists every variable from spec §2.
6. **Client-IP check:** verify `x-forwarded-for` shows the real client IP behind Hostinger's proxy at first deploy (T8.1) and again on the checkout/login routes on the temporary URL (T3.14).
7. **T0.9 waived — no deployment spike:** the spike app merged via PRs #1–#3 is reverted from `main` before M1; its planned checks **(a)–(i)** (production build, startup/serving, standalone deployment, RAM < 1 GB, simultaneous requests, complete 5 MB screenshot upload, no unexpected restarts, 40-process behaviour, disk/inode headroom, plus runtime env var and client IP) become **real-app checks at first deploy (T8.1)** and are recorded in `docs/secrets-checklist.md` before launch.

**DoD:** existing hosting plan + DNS verified · Supabase project + keys verified · Resend and Turnstile accounts exist (or test keys in use) · `.env.example` complete · **GitHub Actions chosen as the primary hourly trigger** · T0.9 waived and the deployment checks assigned to M8. **No deployment spike gate on M1.**

### M1 — Foundation + Database
1. **Remove T0.9 spike leftovers from `main`** (spike routes, `SPIKE.md`, throwaway package/config/scripts); scaffold **Next.js 16.x** (pinned) + TS strict + Tailwind; **`engines.node = "22.x"`** in `package.json`; **`next.config.ts` with `output: "standalone"`, `images.unoptimized`** and the static-copy post-build step; lint/format; `.env.example` wired.
2. Supabase clients (`client`/`server`/`admin`) + env validation at boot.
3. Migrations verbatim from spec §5 + Appendix A, crafted directly for **v1.5** (no legacy data exists — §5.1 backfill is a no-op today), plus the plan-level additions:
   - `0001_schema.sql`: tables incl. **`categories`** and **`products` v1.5** (`category_id`, `is_featured_offer`, partial unique featured-offer index, new listing indexes), `rate_limits`; triggers **`categories_guard`** (depth ≤ 2, immutable roots) and **`products_category_guard`** (product must point at a subcategory); view **`products_public`** (`security_invoker = true`); grants.
   - `0002_rls.sql`: `handle_new_user()` trigger; RLS enabled on all **five** tables with the policies of Appendix A §1–2/§8c (products visible only published + active subcategory; categories public read; orders select own only); **`otp_codes` in `0002` with no client RLS policies**.
   - `0003_storage.sql`: 4 buckets + policies + **bucket-level `file_size_limit` (5 MB) + `allowed_mime_types`** on `payment-proofs`.
   - `0004_seed.sql`: two roots (Digital Assets, Ebooks) + all subcategories of spec §10 (active, ordered) + seed products mapped to their subcategories (AI Workflows, Courses, Other Educational Ebooks, Other Digital Resources bundle marked `is_featured_offer = true` with compare-at $149 → $79).
4. Rate-limit primitives: in-memory sliding window (general) + **atomic DB counter** helper on `rate_limits` (security-critical paths) — T1.11, dependency of M3/M5.
5. **RLS + guard test suite written alongside the migrations:** anon + authenticated JWTs vs. all **five** tables and four buckets; categories publicly readable / not writable; products readable only when published **and** subcategory active (deactivated category hides rows in both `products` and `products_public`); `products_public` exposes subcategory + root category; `categories_guard` rejects depth > 2, root rename/re-slug/delete; `products_category_guard` rejects root `category_id`; featured-offer partial index allows only one published; runnable via **local Supabase CLI** and against the **staging Supabase project**; **runs on every migration change**.
6. Auth helpers: `requireAdmin()` checks `app_metadata.role` **and session AAL = `aal2`** (an enrolled-but-unverified TOTP session must be **rejected** — test included); session helpers for customer routes.
7. **`proxy.ts`** (Next 16 convention) protecting `/admin`, `/account` — optimistic redirects only; server actions and route handlers re-check authorization.
8. Seed script (`scripts/seed.ts`) → idempotent seed of §10; seed products visible on the listings and featured offer on Home.
9. **CI pipeline** (`.github/workflows/ci.yml`): lint, typecheck, Vitest, **RLS tests**, and **`next build`** — the build check is the primary early warning because the local workstation cannot run SWC and T0.9 was waived.

**DoD:** CI green (incl. production build) · automated proof that the anon key cannot write orders or read private buckets; categories public read only; inactive-subcategory products hidden; guard triggers reject invalid rows · AAL2 test green · seed visible (roots, subcategories, products, featured offer) · AC-13/AC-14 mechanisms covered.

### M2 — Storefront
1. `(store)` layout: nav in fixed order **Home · Digital Assets · Ebooks · About · Contact** (exactly five items), footer with legal links + support email; logo → `/`.
2. Reusable catalog stack: `lib/catalog.ts` (URL parsing for `q/subcategory/min/max/sort`, escaped `ilike`, active-subcategory filter, inclusive price range, stable sorts with tiebreakers, single `products_public` query) + `CatalogListing`, `ProductCard` (cover image pre-resized ≤ 1200 px WebP served `next/image` **unoptimized**, title, tagline, USD price, compare-at struck through), and filter bar (search, active subcategories ordered by `sort_order`, min/max price, sort `newest` / `price-asc` / `price-desc`). All state in the URL; no client-side fetching.
3. `/digital-assets` and `/ebooks` listing pages — same component; root category is the only difference. Empty states: no products yet, no matches with reset-filters link, `min > max` → no matches, unknown/inactive subcategory slug ignored, unknown sort falls back to `newest`.
4. `/` Home: brand introduction + **featured Offer** section (cover, title, description, compare-at struck through, sale price, Buy Now; empty state "A new offer is coming soon" + links to both listings when none published or subcategory inactive) + newest 8 published products across both roots (excluding the featured offer). Independent page, never renders a listing grid.
5. `/product/[slug]`: sanitized markdown (react-markdown + rehype-sanitize), main category + subcategory names, USD price + compare-at price if set, cover, **Buy Now → `/checkout/[slug]`**; **404** for unpublished/archived or inactive-subcategory products; `generateMetadata` + OG tags.
6. `/about` and `/contact` static informational pages (support email + response expectation; **no contact form**).
7. `sitemap.ts` (five primary pages + published products), `robots.ts`, `noindex` on `/admin`, `/account`, `/checkout`, `/login`; canonical listing URLs **without** filter parameters; 301 redirects in `next.config.ts`: `/workflow → /digital-assets`, `/ebook → /ebooks`, `/course → /digital-assets?subcategory=courses`, `/offer → /`.
8. Legal pages (Terms, Privacy — lists processors Supabase, Resend, Cloudflare + 12-month screenshot retention — Refund), draft wording **flagged for counsel (R10)**.
9. **Security-headers baseline + report-only CSP from day one** (enforcement polish lands in T7.2).
10. Responsive pass 360 → 1440 px + Lighthouse ≥ 85 check.

**DoD:** AC-1–AC-8 and AC-15/AC-16 (Home)/AC-18 render with seed data · search/filter/sort/combined filters verified against real DB data · empty states verified · 301 redirects verified · headers present · Lighthouse ≥ 85 on product pages.

### M3 — Checkout (largest phase)
1. **Stage 1 (no DB writes during render):** `/checkout/[slug]` renders read-only — product, price display, payment methods, form shell; **404 for unpublished/inactive-subcategory products**. **After mount, one client call to the `startOrder` server action** — rate-limited per IP and per session cookie — creates *or reuses* the `awaiting_payment` order (server-side price snapshot from `products`) and returns `order_no`. Display: bank-reference `order_no`, exact-USD notice, 24-hour wording.
2. **Password story (explicit):** new accounts set their password via the checkout password field at submit (FR-4.5); existing accounts sign in silently via verified OTP; `/login` requires the password; forgot-password is recovery; no passwordless accounts exist.
3. Section B: payment methods from DB (radio cards, copy-to-clipboard IBAN).
4. Section C: form + zod; **signed upload URL** minting (path bound to order id) → direct-to-storage → preview; 5 MB client check (bucket enforces server-side).
5. OTP: request action (DB-backed rate limits per email + IP, **global daily cap**, 3 resends/10 min) → E0 (dev logger until M4) → verify (atomic attempt counter, HMAC keyed hash, single-use).
6. Turnstile verification in the submit action.
7. Submit action: verify Turnstile+OTP → **magic-byte check + EXIF strip** (sharp with `limitInputPixels`, `concurrency(1)`, `cache(false)`); **failed check ⇒ delete object, never link** → conditional UPDATE → compensation delete on failure → post-commit E1/E2 hooks (stubbed) → account create (password) or silent sign-in → redirect `/account`.
8. Admin-email checkout block (M1 defense-in-depth).
9. **`/api/cron/hourly`** (purge 48 h awaiting orders + files, **orphan-upload sweep**, **failed E3/E4 retry ≤3 then flag**) — **bounded batches, idempotent, well under 120 s** — + register the trigger (**scheduled GitHub Actions workflow** per M0; Hostinger cron optional if verified).
10. Verify `x-forwarded-for` on the first Hostinger deployment (T3.14/T8.1).

**DoD:** spec flow 6.1 works end-to-end with stubbed emails; double-submit test passes (AC-17d); 6 MB rejected / 5 MB accepted **by bucket limits** (AC-17a); crawler/prefetch does **not** create orders; purge works.

### M4 — Email system
1. `lib/email/resend.ts` with post-commit semantics + error capture to the order row; dev-mode logger (`EMAIL_DEV_MODE`).
2. Templates **E0–E4**: branded, plain-text fallback, all values escaped (S7); E2 carries the deep link `/admin/orders/[id]`.
3. Supabase **custom SMTP → Resend SMTP** (`smtp.resend.com`) for E5; built-in service unused (M5).
4. **Quota guards:** global daily OTP cap (from M3), daily sent-email counter logged, **runbook alert at 70–80 % of Resend quota → upgrade decision**.
5. Documented quota math: **≥4 emails per successful order (E0+E1+E2+E3)** + OTP resends + E5 resets through the same Resend account ⇒ **~20 orders/day ceiling** on Free; Supabase auth SMTP adds its own **30 messages/hour** limit (recorded).

**DoD:** real sends from the **staging Supabase project** to team inboxes; SPF/DKIM pass; E2 deep link lands on the order; failure path sets `delivery_email_error` without failing checkout (AC-17e); quota math + alert in runbook.

### M5 — Account & downloads
1. `/login` (Turnstile + **DB-backed** rate limit), `/forgot-password`, `/reset-password` (Supabase recovery via E5).
2. `/account`: orders table (all four statuses + awaiting-payment "Complete payment"), badges, rejection reason.
3. `/api/download/[orderId]`: authorize (session or hashed token, constant-time) → **60 s signed URL with `Content-Disposition: attachment`** → 302; response sets **`Referrer-Policy: no-referrer`**; token **expires 90 days**, **50-download cap**, revocable; audit fields. **Redirect-only: the route never streams file bytes through the Node process** (stays clear of the 120 s timeout and memory limits).
4. Download button and E3 link both hit this route (one code path).
5. Change password (current password required; fallback set-password flow only if an account somehow lacks one) + logout.

**DoD:** AC-17h passes; E3-style link works logged-out; token revocation kills the link; expired/capped tokens fail gracefully.

### M6 — Admin
1. `scripts/promote-admin.ts` (allowlist check → `app_metadata.role='admin'`); **MFA enrollment with `aal2` enforcement** on first admin login.
2. Admin layout: guard (role + aal2), nav with **pending badge** + **Categories** link.
3. Queue: counters, filters by status and by **root category** (derived from the ordered product's category), **>20h red highlight**; order detail with full-size screenshot (signed URL), duplicate-txn warning.
4. Approve/Reject: conditional UPDATE (S5), reason modal, post-commit E3/E4, **Resend delivery email** button.
5. **Products CRUD (FR-6.5):** the ten-field form — cover image, title, slug (auto-generated, editable, unique; collision → numeric suffix), short tagline, full description (sanitized markdown), USD price, **main category (root select)**, **subcategory (options loaded dynamically from the chosen root; changes when the root changes; server rejects mismatched/root/inactive assignments)**, deliverable file (≤ 50 MB enforced), **Save as draft / Publish** (`draft | published | archived`). Plus **Feature as Offer** checkbox and optional compare-at price (must exceed price); publishing a featured offer unpublishes the previous one **in the same transaction**. **Cover images and product files upload direct-to-storage via service-role signed upload URLs (path-only server actions); cover images resized to max 1200 px WebP with sharp safety limits**; **archive-not-delete when orders exist**; order snapshots untouched.
6. **Category Management (`/admin/categories`, FR-6.8):** list the two fixed roots with their subcategories ordered by `sort_order`; create/edit subcategory (name, slug auto/editable/unique, description, `sort_order`, `is_active`); roots immutable (DB trigger + UI shows read-only); delete blocked while products reference the subcategory (`on delete restrict` + UI guard); **activate/deactivate** toggle with confirmation showing how many published products will be hidden (hidden from listings + `/product/[slug]` 404; products keep `category_id`; reactivation restores); per-category **View products** link → `/admin/products?category=<id>`; validation mirrors DB (parent must be a root, depth 2, unique slug, unique name within root); changes take effect on the next request — no deploy, no cache purge.
7. Payment methods CRUD + **zero-active banner**.
8. Tests: simultaneous approvals → one outcome (AC-17f); duplicate txn blocked (AC-17g); product/category admin flows (AC-10, AC-11, AC-12, AC-13); featured offer uniqueness + same-transaction unpublish (AC-16).

**DoD:** AC-10–AC-13, AC-16 and AC-17(b)(f)(g) pass; category deactivation/reactivation hides and restores products without losing `category_id`.

### M7 — Hardening & tests
1. Rate-limit audit: security-critical paths (OTP request/verify, login) confirmed **DB-backed**; general throttling in-memory.
2. Header enforcement (CSP out of report-only), `noindex` audit.
3. Sanitization audit (markdown + emails).
4. Unit/integration tests: OTP lifecycle, tokens, zod schemas, conditional-update semantics, **catalog query builder** (search escaping, subcategory filter, min/max, all three sorts + tiebreakers, combined filters), category/product validation — plus automated coverage for AC-5/AC-6.
5. **Playwright smoke** on the staging environment (staging Supabase project + Hostinger temporary URL from the first deploy): Home → listing filters → product detail → checkout → admin approve → download.
6. Manual/automated pass over **AC-1–AC-19** (spec §12; AC-20/AC-21 are verified in M8) → `docs/acceptance-signoff.md`.

**DoD:** AC-1–AC-19 green (automated where practical, documented manual where not).

### M8 — Deployment & launch
1. **First Hostinger GitHub deploy (replaces T0.9):** create the Node.js Web App in hPanel and connect the repo; Hostinger installs dependencies, runs the build script, and starts the standalone server itself. Pin **Node 22 LTS** (`engines` + Hostinger setting) and **Next 16.x**; `next.config.ts` sets **`output: "standalone"`** + **`images.unoptimized`**; the build runs the **static-copy step** (`.next/static` + `public/` into the standalone output — `output: "standalone"` does not copy them). If the Turbopack build fails on Hostinger, document and use **`next build --webpack`**. Set **all env vars in hPanel before the first build** (`NEXT_PUBLIC_*` are inlined at build time). Verify the **actual startup command and deployment directory** in hPanel point at the standalone server, and record on the real app in `docs/secrets-checklist.md`: **(a)** production build succeeds, **(b)** app starts and serves pages, **(c)** standalone deployment serves CSS/JS correctly, **(d)** RAM stays under 1 GB, **(e)** simultaneous customer/admin requests succeed, **(f)** a complete 5 MB screenshot uploads direct-to-storage and sharp processes it, **(g)** no unexpected restarts, **(h)** 40-process-limit behaviour, **(i)** disk/inode headroom after the build (10 GB / 200 000 inodes), plus runtime env var and `x-forwarded-for` real client IP.
2. **Fallback path (only if T0.3 confirms prebuilt output is accepted):** build the standalone `.zip` on Linux CI (GitHub Actions `ubuntu` runner) and upload it; then copy `.next/static` and `public/` alongside the standalone server.
3. Production Supabase: apply migrations `0001`–`0005` (schema incl. categories/guards/view, RLS, storage buckets/limits, seed, `products_public.sort_order` errata), promote admin, MFA enrollment.
4. Finish Resend DNS (SPF/DKIM/DMARC) → switch Supabase SMTP to production → verify E0–E5 on `digiaura.digital`.
5. Point domain, HTTPS, live smoke test (internal test purchase end-to-end).
6. **Ops automation + handoff:** implement `scripts/backup.sh` (weekly `pg_dump` + Storage file mirror), the monthly screenshot-purge script, and the daily keep-alive ping — then write `docs/ops-runbook.md`:
   - weekly `pg_dump` export — **note: `pg_dump` does not cover Storage; product files and payment proofs need their own archive step (owner retains source originals; scripts/backup.sh mirrors them locally)**;
   - screenshot purge script (12 months, spec §8.2) + deletion-request process;
   - Resend quota monitoring with **70–80 % upgrade alert** (~20 orders/day ceiling);
   - **Supabase Free keep-alive ping (daily)** + documented **project-pause risk** (a paused project takes down storefront, checkout, and login) → **"project paused" is an upgrade trigger**;
   - admin provisioning, email Resend-button ops;
   - **Category Management procedure:** roots are fixed; adding/editing subcategories needs no deploy; deactivating a subcategory hides its published products until reactivated (products keep their assignment).

**DoD:** AC-20 and AC-21 green; live checkout works; deployment checks (a)–(i) recorded from the real host; ops artifacts (backup / screenshot-purge / keep-alive) in place; runbook reviewed.

---

## 5. Acceptance-Criteria Traceability

| AC (spec §12) | Phase |
|---|---|
| AC-1 five nav items (Home · Digital Assets · Ebooks · About · Contact) | M2 |
| AC-2 independent Home (brand intro, offer, newest 8, HTTP 200) | M2 |
| AC-3 Digital Assets listing (published + active subcategory only) | M1 (RLS/view) + M2 |
| AC-4 Ebooks listing (published + active subcategory only) | M1 (RLS/view) + M2 |
| AC-5 search / subcategory / price filters / sort | M2 + M7 tests |
| AC-6 combined filters + URL state | M2 + M7 tests |
| AC-7 product cards (cover, title, tagline, USD price) | M2 |
| AC-8 card → `/product/[slug]` (both roots) | M2 |
| AC-9 Buy Now → `/checkout/[slug]` + existing checkout | M2 + M3 |
| AC-10 admin product create/edit (10 fields) | M6 |
| AC-11 admin Category Management (no code change) | M6 |
| AC-12 dependent subcategory options + server validation | M6 |
| AC-13 inactive categories hide products; no lost category_id | M1 (RLS/view) + M6 |
| AC-14 migration integrity (category_id, snapshots, legacy objects gone) | M1 |
| AC-15 Courses under Digital Assets, single file, no LMS | M1 seed + M2 |
| AC-16 featured offer on Home, single published, `/offer` 301, empty state | M1 index + M2 + M6 |
| AC-17(a) checkout, OTP, Turnstile, 6 MB rejected / 5 MB accepted | M3 |
| AC-17(b) M1 admin security (role + AAL2, 403s, MFA) | M1 + M6 |
| AC-17(c) M2 RLS (customer JWT cannot write orders; private buckets) | M1 (tests) + M6 |
| AC-17(d) double-submit → exactly one `pending` order | M3 |
| AC-17(e) Resend failure → order still pending, admin Resend works | M4 |
| AC-17(f) review approve/reject + simultaneous race | M6 |
| AC-17(g) duplicate transaction blocked + admin warning | M3 + M6 |
| AC-17(h) `/account` statuses, purge, download, password change | M3 + M5 |
| AC-18 legacy routes 301 (`/workflow`, `/ebook`, `/course`, `/offer`) | M2 |
| AC-19 responsive 360–1440 + host limits (single process, RAM < 1 GB, redirect-only downloads, no workers) | M2 + M7 + M8 |
| AC-20 emails E0–E5 verified on `digiaura.digital` (SPF/DKIM/DMARC, SMTP reset) | M4 + M8 |
| AC-21 SEO + live deployment checks (formerly T0.9) passed on real host | M2 + M8 |

---

## 6. Build-Time Risk Watchlist

1. **Next 16 conventions** — `proxy.ts` replaces `middleware.ts`; pin 16.x and use the codemod if migrating (S9). Proxy stays optimistic; server-side re-checks are the real gate.
2. **Supabase Free project pause (one week of inactivity)** — a quiet store can go dark: storefront, checkout, and login all die with it. Mitigation within the "Free now" decision: **daily keep-alive ping** + **pause → upgrade trigger** in the runbook; **no automatic backups on Free** ⇒ weekly `pg_dump` **plus a Storage archive step** (see M8.6).
3. **Resend Free quota is tight** — 100/day counts every message (E0–E5, OTP resends, resets); **≥4 emails per order ⇒ ~20 orders/day**, fewer with abuse. Mitigations: strict DB-backed OTP limits + **global daily OTP cap**, dev sends on the test sender, **70–80 % alert → upgrade**.
4. **Hostinger managed Node.js resources** — **1 GB RAM · 1 vCPU · 10 GB disk · max 40 processes · 100 GB/month bandwidth · Singapore** (PHP workers 20 — not used by Node.js), one long-running Node process per site, 120 s request timeout, no inbound WebSockets, no always-running background workers; Hostinger builds and starts the app itself (GitHub deploy primary). Since **T0.9 was waived**, verify on the real app at first deploy/M8: plan/resources mapping, **startup command + deployment directory**, `.zip` fallback acceptance, Turbopack behaviour (`--webpack` fallback), optional cron, real client IP, RAM under 1 GB, concurrent customer/admin requests, a complete 5 MB screenshot, unexpected restarts, 40-process-limit behaviour, and disk/inode headroom (200 000 inodes). The 10 GB disk is for the app — customer files live in Supabase Storage.
5. **`sharp` + image pipeline** — sharp is installed on Hostinger's Linux when Hostinger builds (CI build matters for the fallback path and as early warning). Guard sharp with `limitInputPixels`/`concurrency(1)`/`cache(false)`, pre-resize cover images to 1200 px WebP, and serve unoptimized (no runtime image optimizer on this host). **Standalone output does not copy `.next/static` or `public/`** — the build's static-copy step is mandatory on the primary path and the fallback.
6. **Local Windows build block** — the workstation's Application Control policy blocks `@next/swc-win32-x64-msvc`, so `next build` cannot run locally. CI (`next build` from M1) is the primary build check; budget an extra iteration on the first Hostinger deploy since the first real production build is remote.
7. **Catalog correctness** — category deactivation must hide products consistently (RLS + view), `products_public` must return the root + subcategory, and the admin form must reject root/mismatched subcategories on the server (not only in the UI). Covered by M1 RLS/guard tests and M6 tests; migration is a no-op on the current empty Supabase project (no legacy `category` data exists).
8. **External dependencies buffer** — DNS propagation, Resend domain verification, and legal review are not dev days; schedule them as parallel slack.

---

*Next artifact: `task.md` (granular task breakdown with checkboxes, file targets, and per-phase DoD).*
