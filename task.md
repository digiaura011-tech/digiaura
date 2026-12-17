# DG AURA — Task Breakdown

**Source:** `specs.md` v1.6 (approved) · `plan.md` v1.6
**Version:** 1.11 — aligned to specs v1.6/plan v1.6 (checkout errata, migration `0006`); T0.9 waived; M1 + M2 complete; **M3 checkout in progress**
**Date:** 2026-12-17 (v1.4: 2026-12-16; v1.5: 2026-12-16; v1.6: 2026-12-17; v1.7: 2026-12-17; v1.8: 2026-12-17; v1.9: 2026-12-17; v1.10: 2026-12-17; v1.11: 2026-12-17)
**Revision history:** v1.0–v1.1 (2026-10-13 — initial breakdown + review fixes); **v1.2 (2026-12-15)** — Hostinger hosting-constraint errata (deployment model, scheduled jobs, staging environments, hosting spike, admin uploads, image/sharp safety, env vars, download route); **v1.3 (2026-12-15)** — actual Hostinger resources (1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore), hosting-already-purchased verification, `output: "standalone"` + startup/deployment verification, expanded T0.9 acceptance checks, AC-13 expanded; **v1.4 (2026-12-16)** — M0 evidence recorded: **T0.1 closed** (Supabase Free plan confirmed by the owner; publishable + secret keys verified against Auth/REST/Storage), T0.2 partially evidenced (plan + DNS verified, Node.js app mapping pending hPanel), T0.9 gains item **(i) disk/inode headroom** (plan confirmed at 200 000 inodes · 1 website, so build artefacts must fit), no scope change; **v1.5 (2026-12-16)** — T0.2 server location confirmed (**Asia/Singapore, `server1099`**) and T0.3 partially evidenced (hPanel offers **Node.js 24.x/22.x/20.x/18.x**, Next.js supported, npm/yarn/pnpm/bun); owner confirmed **no Node.js app exists yet**, so T0.2 stays open on app creation + domain mapping; **v1.6 (2026-12-17)** — aligned to `specs.md` v1.5: M2 rebuilt around the five-page storefront (Home, Digital Assets, Ebooks, About, Contact), reusable searchable/filterable/sortable catalog listing, featured Offer on Home, product detail, 301 redirects; M1 gains v1.5 schema (`categories`, guards, `products_public` view, 5-table RLS + tests) and spike cleanup; M6 gains the ten-field product form, dynamic root → subcategory selection and **Category Management** (`/admin/categories`); T0.6 closed (`.env.example` lists all 15 spec variables); **T0.9 waived by owner** (checks moved to T8.1 on the real app; M1 no longer gated); traceability expanded to **AC-1–AC-21**; **v1.7 (2026-12-17)** — **M1 complete and evidenced**: commits `1444fba`–`0933fe1` on `main`; GitHub Actions CI run `49921716562` green (lint, typecheck, 31 unit tests, `next build` + standalone static copy, migrations 0001–0004 applied via local Supabase CLI, RLS/guard suite **20/20 passed**); T1.1–T1.12 closed, no scope change. Local workstation cannot run `next build`/Docker, so CI is the build + RLS evidence — see `docs/secrets-checklist.md`; **v1.8 (2026-12-17)** — Resend API key + SMTP credentials supplied by the owner and verified: API send to `digiaura011@gmail.com` returned **HTTP 200** (id `01a28138-ef4f-7a1f-a962-cfa598c806f1`) and SMTP login/send via `smtp.resend.com:465` succeeded; **T0.8 closed** (test sender works), T0.4 remains partly open only on custom-domain verification (SPF/DKIM/DMARC for `digiaura.digital`); **v1.9 (2026-12-17)** — Cloudflare Turnstile production keys supplied and stored in `.env.local` (secret verified via siteverify; **T0.5 closed**); Supabase Cloud project `prcyjgfzvwiuskotinyk` migrated: `0001`–`0004` applied via Management API and recorded in `supabase_migrations.schema_migrations`; verified 24 categories (2 roots + 22 subcategories), 6 products, 6 rows in `products_public`, 1 featured offer, 4 storage buckets; RLS/guard suite run remotely with `RLS_TEST_ALLOW_REMOTE=true` → **20/20 passed**, no test leftovers; **v1.10 (2026-12-17)** — **M2 complete and evidenced** (commits `a31a89e`–`5afae96`): views/queries implement FR-1–FR-3 with migration `0005` (`products_public.sort_order`); CI run `49996262796` green — `checks` (lint, typecheck, 46 unit tests, `next build` + standalone static copy), `rls` (migrations `0001`–`0005`, **20/20**), `smoke` (HTTP **107/107** + state-change **14/14** on the standalone build, **Lighthouse ≥ 85** on both product pages mobile + desktop); T2.1–T2.10 closed; specs v1.5.2 end-reference + plan v1.5 migration range aligned to `0005`, no scope change; **v1.11 (2026-12-17)** — **M3 checkout errata (no scope change):** migration `0006_checkout_precreated_order.sql` makes `orders.user_id/full_name/email/phone` nullable for pre-created `awaiting_payment` orders (constraint `orders_submitted_required` restores them on submission), adds `delivery_email_attempts` (≤3 E3/E4 retry counter) and service-role helper RPCs `admin_email_blocked`, `auth_user_id_by_email`, `otp_claim_attempt`; `specs.md` v1.6 + `plan.md` v1.6 aligned; T8.3 migration range updated to `0001`–`0006`.
**Legend:** `[ ]` open · `[x]` done · `[-]` waived by owner · `←` dependency · 📁 file target · Each phase ends with its **DoD** (maps to acceptance criteria AC-x in specs §12).

---

## M0 — Accounts & infrastructure (1 d)

- [x] **T0.1** Create Supabase Cloud project (Free plan); record URL / anon / service keys 📁 `docs/secrets-checklist.md` — **done 2026-12-16:** project `prcyjgfzvwiuskotinyk` on the **Free plan** (owner-confirmed); **new API keys** (publishable + secret) in `.env.local`; verified `auth/v1/settings` 200, REST `products` 404 `PGRST205` (pre-migration), Auth admin 200, Storage buckets 200 — evidence in 📁 `docs/secrets-checklist.md`
- [ ] **T0.2** **Hosting is already purchased — verify only:** confirm the existing plan (**1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore**; PHP workers 20 not used by Node.js), the **DNS configuration** for `digiaura.digital`, and that the **Node.js application is mapped** to the domain 📁 `docs/secrets-checklist.md` — **partial 2026-12-16:** plan verified (10 GB · 1024 MB · 1 core · **200 000 inodes** · **1 website** · 40 processes · 20 PHP workers · 100 GB) and DNS verified (NS `*.dns-parking.com`, A `145.79.29.77`/`145.79.24.206`, `www` CNAME → `cdn.hstgr.net`, MX `mx1/mx2.hostinger.com`, SPF `_spf.mail.hostinger.com`, DMARC `p=none`), site serves Hostinger "Coming Soon" (200, `hcdn`), **location Asia (Singapore), `server1099`**; **remaining (deferred to T8.1 — does not gate M1): create the Node.js app at Hostinger and map `digiaura.digital`**
- [ ] **T0.3** Verify current **Hostinger Node.js app configuration**: Node version (**pin 22 LTS**), **GitHub deploy** (Hostinger builds + serves the app), **documented startup command + deployment directory**, whether prebuilt `.zip` output is accepted (**fallback only**), **optional cron availability** → confirm **GitHub Actions** as the primary hourly trigger 📁 `docs/secrets-checklist.md` — **partial 2026-12-16:** hPanel offers **Node.js 24.x / 22.x / 20.x / 18.x** (22 LTS available ✔), **Next.js** listed as a supported framework (frontend + backend), package managers **npm (default)** / yarn / pnpm / bun; **remaining (verified on the real app at T8.1 — does not gate M1): startup command, deployment directory, GitHub deploy wiring, `.zip` acceptance, cron** (needs the app created)
- [ ] **T0.4** Create Resend account; add + verify `digiaura.digital`; generate API key; prepare SPF/DKIM/DMARC DNS records — **partial 2026-12-17:** Resend account exists; **send-only API key + SMTP credentials received and verified** (API `POST /emails` → 200; SMTP `smtp.resend.com:465`, user `resend` → login/send OK); keys live in `.env.local` only. **Remaining:** verify `digiaura.digital` in Resend and add its SPF/DKIM/DMARC records (currently sending from the test domain `onboarding@resend.dev`)
- [x] **T0.5** Create Cloudflare Turnstile site → site key + secret — **done 2026-12-17:** production site key + secret key supplied by the owner and stored in `.env.local` only (replacing the always-pass test keys); `siteverify` with the secret returns `invalid-input-response` for a dummy token (a bad secret returns `invalid-input-secret`), confirming the secret is accepted; `api.js` loads with the site key (200). Production hPanel values still to be set at T8.1
- [x] **T0.6** Complete 📁 `.env.example` (all vars incl. `CRON_SECRET`, `OTP_HMAC_SECRET`, `COOKIE_SECRET`, `EMAIL_DEV_MODE` — specs §2) + 📁 `docs/secrets-checklist.md` (never commit real values) — **done 2026-12-17:** `.env.example` verified to list all 15 spec §2 variables (Supabase URL/publishable/secret, Resend API/from/SMTP, `ADMIN_EMAILS`, site URL, Turnstile site key + secret, `CRON_SECRET`, `OTP_HMAC_SECRET`, `COOKIE_SECRET`, `EMAIL_DEV_MODE`); checklist has no secret values
- [-] **T0.7** *(absorbed by the deployment spike in v1.4; spike now waived — the client-IP check moves to **T8.1** on the real Hostinger app)*
- [x] **T0.8** Configure dev-mode email sending on Resend's **test sender** (preserve the 100/day quota) ← T0.4 — **done 2026-12-17:** test sender `onboarding@resend.dev` accepted an API send to `digiaura011@gmail.com` (**HTTP 200**, id `01a28138-ef4f-7a1f-a962-cfa598c806f1`) and an SMTP send (`smtp.resend.com:465`, login OK, no refused recipients); credentials stored in `.env.local` only, no production domain DNS changed yet
- [-] **T0.9** **Deployment spike — WAIVED by owner (2026-12-17).** The Hostinger deployment spike is skipped and M1 is **not gated**. Its checks **(a)** production build, **(b)** startup/serving, **(c)** standalone deployment (startup command + deployment directory), **(d)** RAM < 1 GB, **(e)** simultaneous customer/admin requests, **(f)** complete 5 MB screenshot upload + sharp, **(g)** no unexpected restarts, **(h)** 40-process-limit behaviour, **(i)** disk/inode headroom (10 GB / 200 000 inodes), plus runtime env var and real client IP are recorded on the **real application at first deploy — T8.1**. Spike files merged via PRs #1–#3 are removed from `main` by **T1.1**; the throwaway `spike-test` Storage bucket must be deleted.

**DoD:** existing hosting plan + DNS verified · Supabase project + keys verified · `.env.example` complete · **GitHub Actions chosen as the primary hourly trigger** · **T0.9 waived** and its checks assigned to T8.1 · Resend custom-domain verification pending (API/SMTP credentials + Turnstile keys verified); not a blocker for M1/M2. **M1 is not gated on T0.9.**

---

## M1 — Foundation + Database (2–3 d)

- [x] **T1.1** **Remove T0.9 spike leftovers from `main`** (spike routes under `app/api/*`, `app/page.tsx`, `SPIKE.md`, throwaway package/config/scripts; revert PRs #1–#3 file additions) and scaffold the real app: **Next.js 16.x** + TypeScript strict + Tailwind; **`engines.node = "22.x"`** in `package.json`; **`next.config.ts` with `output: "standalone"` + `images.unoptimized`** + static-copy build step (`scripts/copy-static.mjs`); lint/format config; app boots 📁 `app/`, `next.config.ts`, `package.json`, `scripts/copy-static.mjs` — **done 2026-12-17:** spike reverted in `2078f8e`; scaffold `1444fba` (Next 16.5.2, React 19.3.1, Tailwind v4, TS strict, `engines.node = "22.x"`, standalone + unoptimized + 301 redirects, `scripts/copy-static.mjs`, ESLint flat config, placeholder Home booting in CI build)
- [x] **T1.2** Env validation at boot (zod) — all 15 variables of specs §2 📁 `lib/env.ts` — **done 2026-12-17:** `d3d6b79`; zod schema covers all 15 vars, `instrumentation.ts` validates at Node boot, 19 unit tests (`tests/unit/env.test.ts`) pass in CI
- [x] **T1.3** Supabase clients: browser (publishable key), server (`@supabase/ssr` cookies), **admin (secret/service-role key, server-only)** 📁 `lib/supabase/{client,server,admin}.ts` — **done 2026-12-17:** `d3d6b79`; browser uses only `NEXT_PUBLIC_*`, server uses request cookies, admin marked `server-only`
- [x] **T1.4** Migration: tables, `order_no_seq`, CHECKs, indexes incl. **`categories`** (self-referencing, root name-unique partial index, `categories_roots_stay_active`), **`products` v1.5** (`category_id` → `categories` `on delete restrict`, `is_featured_offer`, partial unique `products_one_featured_offer`, listing indexes on `(category_id, status, created_at desc, id)` and `(status, created_at desc)`), **`rate_limits` table**; triggers **`categories_guard`** (max depth 2, immutable roots, no root delete) and **`products_category_guard`** (products may only reference a subcategory); view **`products_public`** (`security_invoker = true`) with grant to anon/authenticated 📁 `supabase/migrations/0001_schema.sql` (specs §5, Appendix A §8a–c) — **done 2026-12-17:** `58cc393`; migration applied on fresh local Supabase in CI (run `49921716562`), guards/view/featured-offer index asserted by RLS suite
- [x] **T1.5** Migration: profiles signup trigger (`handle_new_user`), RLS enabled on all **five** tables + policies (specs Appendix A §1–2/§8c: profiles own row, orders select own only, products published **and** active subcategory, categories public read, payment_methods active only), **`otp_codes` with no client policies** 📁 `supabase/migrations/0002_rls.sql` — **done 2026-12-17:** `58cc393`; also enables RLS on `rate_limits`, least-privilege grants, `otp_codes` + `rate_limit_hit` service-role only; verified in CI (run `49921716562`)
- [x] **T1.6** Migration: 4 buckets + policies + **bucket-level `file_size_limit` (5 MB) + `allowed_mime_types` on `payment-proofs`** 📁 `supabase/migrations/0003_storage.sql` — **done 2026-12-17:** `58cc393`; bucket limits/MIME and private/public access asserted in CI (run `49921716562`)
- [x] **T1.7** Seed migration + seed script: two roots (**Digital Assets**, **Ebooks**), all §10 subcategories active with `sort_order`, seed products mapped to their subcategories (AI Workflows, Courses, Other Educational Ebooks, Other Digital Resources bundle as the **featured offer** with compare-at $149 → $79) 📁 `supabase/migrations/0004_seed.sql`, `scripts/seed.ts` (specs §10) — **done 2026-12-17:** `58cc393`; seed migration asserted in CI (2 roots, 15 + 7 subcategories active, 6 products, bundle $149 → $79 featured); script shares data and is idempotent; applied to Cloud project `prcyjgfzvwiuskotinyk` 2026-12-17 (24 categories, 6 products, 6 `products_public` rows) and asserted remotely by the RLS suite
- [x] **T1.8** **RLS + guard test suite written with the migrations:** anon + authenticated JWTs vs. **5 tables + 4 buckets**; categories public read / not writable; products readable only when **published AND subcategory active** (deactivated category hides rows in `products` and `products_public`); `products_public` returns subcategory + root category; `categories_guard` rejects depth > 2, root rename/re-slug/delete; `products_category_guard` rejects root `category_id`; partial unique index enforces one published featured offer; runnable locally (Supabase CLI) + staging Supabase project; run on every migration change 📁 `tests/rls/` ← T1.4–T1.6 — **done 2026-12-17:** `58cc393`/`0933fe1`; `tests/rls/run.ts` passes **20/20** in CI against local Supabase CLI (run `49921716562`); staging mode via `SUPABASE_TEST_*` + `RLS_TEST_ALLOW_REMOTE=true` (no staging project yet)
- [x] **T1.9** `requireAdmin()` = `app_metadata.role` **+ session AAL `aal2`**; session helpers; **test: enrolled-but-unverified session rejected** 📁 `lib/auth/` — **done 2026-12-17:** `420fbb8`; `lib/auth/authorization.ts` + `lib/auth/index.ts`; unit tests cover role check, aal2 required, enrolled-but-unverified (`aal1`) rejected — pass in CI (run `49921716562`)
- [x] **T1.10** **`proxy.ts`** (Next 16) protecting `/admin`, `/account` — optimistic redirect only; server actions re-check 📁 `proxy.ts` — **done 2026-12-17:** `420fbb8`; matcher `/admin`, `/admin/:path*`, `/account`, `/account/:path*`; unauthenticated → `/login?next=…`, non-admin or non-aal2 → 403; server guards remain authoritative
- [x] **T1.11** Rate-limit primitives: in-memory sliding window + **atomic DB counter** helper 📁 `lib/rate-limit.ts` ← T1.4 — **done 2026-12-17:** `420fbb8`; `checkMemoryRateLimit` + `hitDbRateLimit` (calls `rate_limit_hit` RPC); unit tests + DB atomic counter service-role-only test pass in CI (run `49921716562`)
- [x] **T1.12** **CI pipeline:** lint, typecheck, Vitest, RLS tests, and **`next build`** on every push (build is the early-warning check since the local workstation cannot run SWC and T0.9 was waived) 📁 `.github/workflows/ci.yml` ← T1.8 — **done 2026-12-17:** `5435b05`; CI run `49921716562` on `0933fe1` green — `checks` job (lint, typecheck, 31 unit tests, `next build` + static copy) and `rls` job (local Supabase CLI, migrations 0001–0004, 20/20 RLS/guard tests)

**DoD:** CI green (incl. production build) · anon key provably cannot write orders / read private buckets (automated) · inactive-subcategory products hidden · guards reject root assignments, depth > 2 and root edits/deletes · AAL2 test green · seed visible (roots, subcategories, products, featured offer) · AC-13/AC-14 mechanisms covered. **MET 2026-12-17 — CI run `49921716562` green (`checks` + `rls` jobs; 31 unit tests + 20/20 RLS tests).**

---

## M2 — Storefront (3 d)

- [x] **T2.1** `(store)` layout: nav **Home · Digital Assets · Ebooks · About · Contact** (exactly five items, labels fixed in code), footer (legal links + support email); logo links to `/` 📁 `app/(store)/layout.tsx` — **done 2026-12-17:** `a31a89e`; `PRIMARY_NAV`/`LEGAL_LINKS` fixed in `lib/site.ts`; `SiteHeader`/`NavLinks`/`SiteFooter`; smoke asserts primary nav has **exactly 5 links** with fixed labels and no Offer/Workflow/Course, footer email + legal links (run `49996262796`)
- [x] **T2.2** Catalog core: `lib/catalog.ts` — parse/normalise URL state `?q=&subcategory=&min=&max=&sort=`, escaped `ilike` search over title/tagline/description (≤100 chars), active-subcategory filter, inclusive min/max price, sorts `newest` (default) / `price-asc` / `price-desc` with tiebreakers (`sort_order`, `created_at desc`, `id`), one `products_public` query; reusable `CatalogListing` + `ProductCard` (cover image pre-resized ≤ 1200 px WebP, `next/image` **unoptimized**, title, tagline, USD price, compare-at struck through) + filter bar (search, active subcategories ordered by `sort_order`, min/max price, sort) 📁 `lib/catalog.ts`, `components/` — **done 2026-12-17:** `a31a89e`; `lib/catalog.ts` + `lib/catalog-data.ts` + `components/catalog/{catalog-listing,filter-bar}.tsx`, `product-card.tsx`, `product-cover.tsx` (`next/image` `unoptimized`), migration `0005` exposes `sort_order`; 9 catalog unit tests (escaping, PostgREST OR quoting, parsing, sort tiebreakers); real Cloud DB queries verified for `%`, `_`, commas, quotes, backslash, combined filters; **46/46** unit tests in CI (`49996262796`)
- [x] **T2.3** `/digital-assets` and `/ebooks` listings using `CatalogListing` (root category is the only difference); published + active subcategory only; empty states (no products; no matches + reset link; `min > max` ⇒ no matches); unknown/inactive `subcategory` slug ignored; unknown `sort` falls back to `newest`; no pagination in v1 📁 `app/(store)/digital-assets/page.tsx`, `app/(store)/ebooks/page.tsx` — **done 2026-12-17:** `a31a89e`; smoke verifies root isolation (DA 4 / Ebooks 2, no cross-leak), search/subcategory/min-max/sort/combined, `min>max`, unknown slug + unknown sort fallback, no-match + Reset link; state-change smoke verifies draft product hidden/restored (run `49996262796`: HTTP 107/107, states 14/14)
- [x] **T2.4** `/` **Home** (independent page, HTTP 200): brand introduction + **featured Offer** section (cover, title, description, compare-at struck through, sale price, Buy Now; empty state "A new offer is coming soon" + listings links when none published or category inactive) + **newest 8 published products** across both roots excluding the featured offer; never renders a listing page 📁 `app/(store)/page.tsx`, `components/offer-section.tsx` — **done 2026-12-17:** `a31a89e`; `app/(store)/page.tsx` + `components/offer-section.tsx`; smoke checks `/` 200, Featured Offer $149→$79 + Buy Now, newest excludes the featured bundle; state-change smoke toggles `is_featured_offer` off → empty state + catalog links → restores (run `49996262796`)
- [x] **T2.5** `/product/[slug]`: sanitized markdown (`react-markdown` + `rehype-sanitize`), main category + subcategory names, price + compare-at price, cover, **Buy Now → `/checkout/[slug]`**; **404** if unpublished/archived or subcategory inactive; `generateMetadata` + OG 📁 `app/(store)/product/[slug]/page.tsx`, `lib/markdown.ts` ← T1.1 — **done 2026-12-17:** `a31a89e`; `lib/markdown.ts` with `rehype-sanitize` default schema; breadcrumbs, category/subcategory, price/compare-at, Buy Now → `/checkout/<slug>`, canonical + OG/Twitter metadata; smoke checks detail page content + 404 for missing slug/draft/inactive-subcategory product (run `49996262796`)
- [x] **T2.6** `/about` and `/contact` static informational pages (support email + response expectation; **no contact form**) 📁 `app/(store)/about/page.tsx`, `app/(store)/contact/page.tsx` — **done 2026-12-17:** `a31a89e`; support `digiaura011@gmail.com` + 1-business-day expectation; smoke asserts `/contact` has the email and no `<form` (run `49996262796`)
- [x] **T2.7** `sitemap.ts` (five primary pages + published products), `robots.ts`, `noindex` on admin/account/checkout/login; canonical listing URLs without filter params; **301 redirects** in `next.config.ts`: `/workflow → /digital-assets`, `/ebook → /ebooks`, `/course → /digital-assets?subcategory=courses`, `/offer → /` 📁 `app/sitemap.ts`, `app/robots.ts`, `next.config.ts` — **done 2026-12-17:** `a31a89e` + `4cb2f29`; `sitemap.ts` (5 primary + published products), `robots.ts` disallows `/admin`, `/account`, `/checkout`, `/login` + sitemap URL; canonical listings without filter params; redirects emit **HTTP 301** (`statusCode: 301`, not Next's default 308) — all 5 sitemap entries and 4 redirects verified in smoke (run `49996262796`). Page-level `noindex` metadata (`NOINDEX_ROBOTS`) is applied when `/admin`, `/account`, `/checkout`, `/login` pages are created in M3/M5/M6; their crawl disallow is already live (audit at T7.2)
- [x] **T2.8** Legal pages: Terms, Privacy (**lists processors: Supabase, Resend, Cloudflare + 12-month screenshot retention**), Refund — draft, **flagged for counsel (R10)** 📁 `app/(store)/{terms,privacy,refund-policy}/` — **done 2026-12-17:** `a31a89e`; shared `components/legal-page.tsx` with "Draft policy — pending legal review" notice; smoke asserts Terms/Privacy/Refund render, Privacy names Supabase + Resend + Cloudflare + 12-month retention, draft notice present (run `49996262796`). Counsel review before launch remains external dependency R10
- [x] **T2.9** **Security-headers baseline + report-only CSP** (enforcement → T7.2) 📁 `lib/headers.ts` — **done 2026-12-17:** `a31a89e`; `next.config.ts` `headers()` on `/:path*`: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS, `Content-Security-Policy-Report-Only` (Supabase + Turnstile allowlists); 2 unit tests + smoke header checks on `/` and product page (run `49996262796`)
- [x] **T2.10** Responsive pass 360 → 1440 px + Lighthouse ≥ 85 check on product pages — **done 2026-12-17:** `a31a89e` + `47c4ec8` + `5afae96`; mobile-first Tailwind layout (base single column → `sm:`/`lg:` grids; wrap nav; max-width 1152 px so 360≈412 and 1350≈1440 render identically); CI `smoke` runs Lighthouse 13.9.0 against the standalone build on both product pages, mobile + desktop, gating **every category ≥ 85** (`scripts/check-lighthouse.mjs`). Run `49996262796` (all passed attempt 1): bundle mobile **P 93 / A 100 / BP 96 / SEO 100**, lead mobile **100/100/96/100**, bundle desktop **100/100/96/100**, lead desktop **100/100/96/100**

**DoD:** AC-1–AC-8, AC-15, AC-16 (Home), AC-18 render with seed data · search/filter/sort/combined filters verified against real DB data · empty states verified · 301 redirects verified · headers present · Lighthouse ≥ 85 on product pages. **MET 2026-12-17 — CI run `49996262796` green on `5afae96`:** `checks` (lint, typecheck, 46 unit tests, `next build` + static copy), `rls` (local Supabase CLI, migrations `0001`–`0005`, **20/20**), `smoke` (HTTP **107/107**, state-change **14/14**, Lighthouse **4/4 reports ≥ 85**).

---

## M3 — Checkout (3 d) — critical path

- [ ] **T3.1** Checkout page **read-only render** (product, price display, payment methods, form shell); **404 for unpublished/inactive-subcategory products** 📁 `app/checkout/[slug]/page.tsx`
- [ ] **T3.2** **`startOrder` server action**: create/reuse `awaiting_payment` (session-cookie binding, server-side price snapshot from `products`), **rate-limited per IP + cookie**, called **once after mount**; returns `order_no` 📁 `actions/checkout.ts` ← T1.11
- [ ] **T3.3** Section B: payment-method radio cards, copy-IBAN, **exact-USD notice**, 24-hour wording, `order_no` as bank reference 📁 `components/checkout/`
- [ ] **T3.4** Section C form + zod schema (name, email, phone, password, txn ID, terms checkbox) 📁 `lib/validation/checkout.ts`
- [ ] **T3.5** Signed upload URL minting (path bound to order id) → **direct-to-storage** upload + preview; 5 MB client check 📁 `actions/checkout.ts`, `components/checkout/`
- [ ] **T3.6** OTP **request** action: **DB-backed rate limits (per email + IP)**, **global daily cap**, 3 resends/10 min → E0 (dev logger until M4) 📁 `lib/otp.ts` ← T1.11
- [ ] **T3.7** OTP **verify**: HMAC keyed hash, bound to email + order, **single-use**, constant-time compare, 10-min TTL, **atomic increment-and-check** attempts 📁 `lib/otp.ts`
- [ ] **T3.8** Turnstile verification helper in submit path 📁 `lib/turnstile.ts` ← T0.5
- [ ] **T3.9** **Submit action:** verify Turnstile + OTP → **magic-byte check + EXIF strip (sharp with `limitInputPixels`, `concurrency(1)`, `cache(false)`); failed check ⇒ delete object, never link** → conditional `UPDATE … WHERE status='awaiting_payment'` → compensation delete on failure → post-commit E1/E2 hooks (stub) → account create (password field) **or** silent OTP sign-in → redirect `/account` 📁 `actions/checkout.ts` ← T3.2, T3.6, T3.7
- [ ] **T3.10** Admin-email checkout block (generic message) 📁 `actions/checkout.ts`
- [ ] **T3.11** Tests: **double-submit → one order (AC-17d)**; **6 MB rejected by bucket limits / 5 MB accepted (AC-17a)** 📁 `tests/`
- [ ] **T3.12** `/api/cron/hourly` (`CRON_SECRET`): purge `awaiting_payment` >48 h + files, **orphan-upload sweep**, **failed E3/E4 retry ≤3 then flag** 📁 `app/api/cron/hourly/route.ts`
- [ ] **T3.13** **Register the hourly trigger: scheduled GitHub Actions workflow** calling `/api/cron/hourly` with the `CRON_SECRET` header — **bounded batches, well under 120 s, idempotent**; the same workflow sends the **daily Supabase keep-alive ping**; verify GitHub's rule for disabling scheduled workflows after repo inactivity (Hostinger cron = optional alternative only if T0.3 verifies it) ← T0.3, T3.12
- [ ] **T3.14** Verify `x-forwarded-for` on the **first Hostinger deployment** checkout/login routes (follow-up to T0.7/T8.1) ← T8.1

**DoD:** flow 6.1 end-to-end with stubbed emails · AC-17a, AC-17d green · crawler/prefetch creates no orders · purge works.

---

## M4 — Email system (1–2 d)

- [ ] **T4.1** Resend client: post-commit sends, error capture to order row, dev logger `EMAIL_DEV_MODE` 📁 `lib/email/resend.ts`
- [ ] **T4.2** Templates **E0, E1, E2** (branded, plain-text fallback, **escaped**, E2 deep link `/admin/orders/[id]`) 📁 `lib/email/templates/` ← T3.9
- [ ] **T4.3** Templates **E3** (download link with token) **E4** (reason) 📁 `lib/email/templates/`
- [ ] **T4.4** Supabase **custom SMTP → Resend SMTP** for E5; verify a real password reset arrives 📁 Supabase dashboard + `docs/` ← T0.4
- [ ] **T4.5** **Quota guards:** daily sent-email counter logged + runbook **70–80 % upgrade alert** 📁 `docs/ops-runbook.md`
- [ ] **T4.6** Document quota math: ≥4 emails/order ⇒ **~20 orders/day** ceiling; Supabase auth SMTP **30 msg/hour** 📁 `docs/ops-runbook.md`
- [ ] **T4.7** Failure test: Resend error → order still `pending`, `delivery_email_error` set (AC-17e)

**DoD:** real sends pass SPF/DKIM · E2 deep link works · AC-17e green · quota math + alert in runbook.

---

## M5 — Account & downloads (1–2 d)

- [ ] **T5.1** `/login`: Turnstile + **DB-backed** rate limit 📁 `app/login/` ← T1.11, T3.8
- [ ] **T5.2** `/forgot-password` + `/reset-password` (Supabase recovery via E5) 📁 `app/`
- [ ] **T5.3** `/account`: orders table (4 statuses + awaiting "Complete payment"), badges, rejection reason 📁 `app/account/`
- [ ] **T5.4** **`/api/download/[orderId]`:** session-or-token auth (constant-time) → **60 s signed URL, `Content-Disposition: attachment`** → 302; **`Referrer-Policy: no-referrer`**; token **90-day expiry + 50-download cap**, revocable; audit fields 📁 `app/api/download/[orderId]/route.ts`
- [ ] **T5.5** Download button + E3 link both hit T5.4; **revocation test** (cleared token dies) 📁 `app/account/`
- [ ] **T5.6** Change password (current required; fallback set-password) + logout 📁 `actions/auth.ts`

**DoD:** AC-17h green · logged-out E3 link works · token revoke/expiry/cap fail gracefully.

---

## M6 — Admin (3–4 d)

- [ ] **T6.1** `scripts/promote-admin.ts`: allowlist check → `app_metadata.role='admin'` 📁 `scripts/`
- [ ] **T6.2** MFA enrollment flow + **`aal2` enforcement** in `requireAdmin` ← T1.9
- [ ] **T6.3** Admin layout: guard (role + aal2), nav incl. **Categories** link, **pending-count badge** 📁 `app/admin/layout.tsx`
- [ ] **T6.4** Queue: counters, filters by status + **root category** (derived from the ordered product), **>20h red highlight** 📁 `app/admin/page.tsx`
- [ ] **T6.5** Order detail: full-size screenshot (signed URL), **duplicate-txn warning**, admin notes 📁 `app/admin/orders/[id]/`
- [ ] **T6.6** **Approve/Reject:** conditional `UPDATE … WHERE status='pending' RETURNING` + conflict handling, reason modal, post-commit E3/E4, **Resend delivery email** button 📁 `actions/admin/review.ts` ← T4.3
- [ ] **T6.7** **Products CRUD (FR-6.5):** ten-field form — cover image (one, upload direct-to-storage, resized ≤ 1200 px WebP via sharp with `limitInputPixels`, `concurrency(1)`, `cache(false)`), title (≤ 120), **slug** (auto from title, editable, `^[a-z0-9]+(?:-[a-z0-9]+)*$`, unique; collision → numeric suffix), short tagline (≤ 200), full markdown description, USD price (2 decimals), **main category select (two fixed roots)**, **subcategory select loaded dynamically from the chosen root** (active only; current subcategory shown even if deactivated; root change clears the list), deliverable file (one, ≤ 50 MB, direct-to-storage; required before publishing), **Save as draft / Publish** (`draft | published | archived`). Plus **Feature as Offer** checkbox + optional compare-at price (> price) — publishing unpublishes the previous featured offer **in the same transaction**; server validates subcategory belongs to root; **archive-not-delete when orders exist**; order snapshots untouched; uploads via service-role signed upload URLs (path-only server actions) 📁 `actions/admin/products.ts`, `app/admin/products/page.tsx`, `lib/validation/product.ts`
- [ ] **T6.8** **Category Management (FR-6.8):** `/admin/categories` — list the two fixed roots with subcategories ordered by `sort_order`; **create/edit subcategory** (name, slug auto/editable/unique, description, `sort_order`, `is_active`); roots immutable (DB trigger + read-only UI); **delete blocked while products reference the subcategory** (`on delete restrict` + UI guard); **activate/deactivate** toggle with confirmation showing the count of published products that will be hidden (hidden from listings + `/product/[slug]` 404; products keep `category_id`; reactivation restores); **View products** link → `/admin/products?category=<id>`; validation mirrors DB (parent is a root, depth 2, unique slug, unique name within root); changes live on next request — no deploy, no cache purge 📁 `actions/admin/categories.ts`, `app/admin/categories/page.tsx`, `lib/validation/category.ts`
- [ ] **T6.9** Payment methods CRUD + **zero-active banner** 📁 `actions/admin/methods.ts`
- [ ] **T6.10** Tests: **simultaneous approvals → one outcome (AC-17f)**; **duplicate txn blocked (AC-17g)**; product form root → subcategory dependency + server rejection of mismatch (AC-12); category CRUD + deactivation hides/restores products (AC-11, AC-13); featured offer uniqueness + same-transaction auto-unpublish (AC-16) 📁 `tests/`

**DoD:** AC-10, AC-11, AC-12, AC-13, AC-16 and AC-17(b)(f)(g) green.

---

## M7 — Hardening & tests (1–2 d)

- [ ] **T7.1** Rate-limit audit: OTP request/verify + login confirmed **DB-backed**; general paths in-memory
- [ ] **T7.2** Header enforcement (CSP exits report-only), `noindex` audit ← T2.9
- [ ] **T7.3** Sanitization audit (markdown + email interpolations)
- [ ] **T7.4** Unit/integration: OTP lifecycle, download tokens, zod schemas, conditional-update semantics, **catalog query builder** (search wildcard escaping, active-subcategory filter, min/max, three sorts + tiebreakers, combined filters), category/product validation 📁 `tests/`
- [ ] **T7.5** **Playwright smoke** on the **staging environment (staging Supabase project + Hostinger temporary URL)**: Home → listing filters → product detail → checkout → admin approve → download 📁 `tests/e2e/`
- [ ] **T7.6** Manual/automated pass over **AC-1–AC-19** → 📁 `docs/acceptance-signoff.md`

**DoD:** AC-1–AC-19 signed off (AC-20/AC-21 in M8).

---

## M8 — Deployment & launch (1 d + external buffer)

- [ ] **T8.1** **First Hostinger GitHub deploy (replaces T0.9):** create the Node.js Web App in hPanel and connect the repo; Hostinger installs deps, runs the build, and starts the Next.js standalone server. Pin **Node 22 LTS** (`engines` + Hostinger setting) and **Next 16.x**; `next.config.ts` has **`output: "standalone"`** + `images.unoptimized`; the build includes the **static-copy step** (`.next/static` + `public/` — `output: "standalone"` does not copy them); use **`next build --webpack`** if Turbopack fails; set **all env vars in hPanel before the first build** (`NEXT_PUBLIC_*` are inlined at build time). Verify and record in `docs/secrets-checklist.md` on the real app: **(a)** production build succeeds, **(b)** app starts and serves pages, **(c)** standalone deployment serves CSS/JS, **(d)** RAM stays under 1 GB, **(e)** simultaneous customer/admin requests succeed, **(f)** complete 5 MB screenshot upload + sharp, **(g)** no unexpected restarts, **(h)** 40-process-limit behaviour, **(i)** disk/inode headroom after build (10 GB / 200 000 inodes), plus runtime env var + `x-forwarded-for` real client IP ← T1.12, T0.2, T0.3
- [ ] **T8.2** **Fallback path only (if T0.3 confirms prebuilt output is accepted):** build the standalone `.zip` on Linux CI (ubuntu runner — `sharp` native binaries) and upload it; **then copy `.next/static` + `public/`** alongside the standalone server ← T0.3, T8.1
- [ ] **T8.3** Production Supabase: migrations `0001`–`0006` (schema incl. categories/guards/view, RLS, buckets + limits, seed, `products_public.sort_order` errata, checkout errata), **promote admin + MFA** ← T1.4–T1.7, T6.1 — **partial 2026-12-17:** migrations `0001`–`0005` applied to the Cloud project `prcyjgfzvwiuskotinyk` (0005 = view exposes `products.sort_order`, recorded in migration history) and RLS suite **20/20** passed remotely against `0001`–`0005`; **remaining:** apply `0006`, promote the admin account (`app_metadata.role = 'admin'`) + enroll MFA, and re-verify before launch
- [ ] **T8.4** Finish Resend DNS (SPF/DKIM/DMARC) → switch Supabase SMTP to production → **verify E0–E5 on `digiaura.digital`** ← T0.4, T4.4
- [ ] **T8.5** Enable the **scheduled GitHub Actions workflow** on production (hourly `/api/cron/hourly` with `CRON_SECRET` + daily Supabase keep-alive ping) ← T3.13
- [ ] **T8.6** Domain + HTTPS + **live end-to-end smoke** (internal test purchase); re-check RAM/restarts/**40-process behaviour** under real traffic — T8.1 evidence still holds
- [ ] **T8.7** 📁 `docs/ops-runbook.md`: weekly `pg_dump` **+ Storage archive note (pg_dump does NOT cover Storage — product files/proofs mirrored locally, owner retains originals)** · screenshot purge (12 mo) + deletion requests · Resend **70–80 % alert** · **Supabase keep-alive ping + pause→upgrade trigger** · admin provisioning · email Resend-button ops · **Category Management note (fixed roots; deactivating a subcategory hides its products until reactivated)**
- [ ] **T8.8** Implement ops artifacts: `scripts/backup.sh` (weekly `pg_dump` + Storage file mirror), monthly screenshot-purge script, daily keep-alive ping ← T8.7
- [ ] **T8.9** Launch checklist: **AC-20, AC-21** signed off → 📁 `docs/acceptance-signoff.md`

**DoD:** live checkout works · E0–E5 verified on `digiaura.digital` · deployment checks (a)–(i) recorded from the real host · ops artifacts in place · runbook reviewed · plan limits re-verified in production · AC-20 + AC-21 green.

---

## External dependencies (parallel slack, NOT dev days)

- [ ] DNS propagation (T0.2 — Hostinger DNS ✅ verified; Resend records T0.4/T8.4)
- [ ] Resend account + domain verification + SPF/DKIM/DMARC (T0.4 → T8.4)
- [x] Cloudflare Turnstile site keys (T0.5) — production site key + secret in `.env.local`; secret verified via `siteverify` 2026-12-17
- [ ] Legal counsel review of Terms/Privacy/Refund (T2.8 → before launch, R10)

## Traceability quick-reference

| AC | Task(s) |
|---|---|
| AC-1 five nav items | T2.1 |
| AC-2 independent Home | T2.4 |
| AC-3 Digital Assets listing | T1.7, T2.3 |
| AC-4 Ebooks listing | T1.7, T2.3 |
| AC-5 search / filters / sort | T2.2, T2.3, T7.4 |
| AC-6 combined filters + URL state | T2.2, T2.3, T7.4 |
| AC-7 product cards | T2.2, T2.3 |
| AC-8 card → detail | T2.5 |
| AC-9 Buy Now → checkout | T2.5, T3.1, T3.2 |
| AC-10 admin products | T6.7 |
| AC-11 admin categories | T6.8 |
| AC-12 dependent subcategories | T6.7, T6.8, T6.10 |
| AC-13 inactive categories | T1.4, T1.5, T1.8, T6.8, T6.10 |
| AC-14 migration integrity | T1.4, T1.5, T1.7, T1.8 |
| AC-15 courses under Digital Assets | T1.7, T2.3 |
| AC-16 featured offer | T1.4, T1.8, T2.4, T6.7, T6.10 |
| AC-17a checkout / OTP / 6 MB / 5 MB | T3.5, T3.11 |
| AC-17b admin security (role + AAL2, MFA) | T1.9, T1.10, T6.1, T6.2 |
| AC-17c RLS orders/private buckets | T1.4, T1.5, T1.8 |
| AC-17d double-submit | T3.9, T3.11 |
| AC-17e Resend failure | T4.1, T4.7 |
| AC-17f approve/reject race | T6.6, T6.10 |
| AC-17g duplicate txn | T3.9, T6.5, T6.10 |
| AC-17h account/purge/password | T3.12, T5.3, T5.6 |
| AC-18 legacy routes 301 | T2.7 |
| AC-19 responsive + host limits | T2.10, T7.5, T8.1, T8.6 |
| AC-20 emails E0–E5 | T4.2–T4.4, T8.4 |
| AC-21 SEO + deployment | T2.7, T2.8, T8.1–T8.9 |
