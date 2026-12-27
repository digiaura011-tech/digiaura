# DG AURA — Secrets & Accounts Checklist

> **Never put real keys, passwords or tokens in this file.** Record only what exists,
> where the value is stored, and what was actually verified.
> Local values live in `.env.local` (gitignored). Production values go into Hostinger
> hPanel **before the first build** (`NEXT_PUBLIC_*` are inlined at build time).

Last updated: 2026-12-19

## Supabase Cloud (T0.1)

| Item | Value / status |
|---|---|
| Project URL | `https://prcyjgfzvwiuskotinyk.supabase.co` (ref `prcyjgfzvwiuskotinyk`) |
| API keys | **New API keys.** `NEXT_PUBLIC_SUPABASE_ANON_KEY` holds the **publishable key** (`sb_publishable_…`); `SUPABASE_SERVICE_ROLE_KEY` holds the **secret key** (`sb_secret_…`). Set in `.env.local` only and used from day one; the legacy JWT `anon`/`service_role` keys are **not used** by this project. |
| Plan tier | **Free** — confirmed by the account owner (2026-12-16) |
| Schema | **Migrated 2026-12-17** — migrations `0001`–`0006` applied and recorded in `supabase_migrations.schema_migrations`; 24 categories (2 roots + 22 subcategories), 6 products (1 featured Offer), 6 rows in `products_public` (incl. `sort_order` from `0005`), 4 storage buckets (`payment-proofs` 5 MB private + MIME allow-list, `products` 50 MB private, `product-images` + `payment-logos` public); `0006` makes pre-created `awaiting_payment` orders nullable on customer fields, adds `orders_submitted_required`, `delivery_email_attempts` and service-role helper RPCs; RLS/guard suite **21/21** passed remotely |

**Connectivity checks run 2026-12-16 (new keys, server-side `User-Agent`):**

- `auth/v1/settings` with publishable key → 200
- `rest/v1/products?select=id&limit=1` with publishable key → 404 `PGRST205` (auth accepted, table not migrated yet)
- `auth/v1/admin/users` with secret key → 200
- `storage/v1/bucket` with secret key → 200
- The same secret-key call with a browser-like `User-Agent` → 401 (expected Supabase protection, not a bad key)

**Key migration note:** Supabase retires legacy `anon`/`service_role` keys in early 2027. The app has no code yet, so it will be built directly against the publishable + secret keys — nothing to migrate later. The legacy keys were only used for an earlier probe and are no longer in `.env.local`; once you've confirmed nothing else uses them, deactivate them in Dashboard → Settings → API Keys (migration guide steps 5–6).

**T0.1 status: DONE (2026-12-16).** Project exists on the **Free plan** (owner-confirmed), and the new publishable + secret keys are verified working against Auth, REST and Storage.

**Cloud migrations (2026-12-17, T8.3 partial):** the owner supplied a Supabase
personal access token (used for the Management API only, not stored in the repo or
`.env.local`). `0001_schema.sql`, `0002_rls.sql`, `0003_storage.sql` and
`0004_seed.sql` were applied in order to project `prcyjgfzvwiuskotinyk` through
`POST /v1/projects/{ref}/database/query` (HTTP 201 each) and recorded in
`supabase_migrations.schema_migrations` (`0001`–`0004`) so the CLI sees them as
applied. Verified counts: `categories` 24 (2 roots, 22 subcategories), `products` 6
(1 published featured Offer, $149 → $79 bundle), `products_public` 6, `storage.buckets`
4 with the configured limits, `rls-test-*` leftovers 0.

**M2 errata migration `0005_products_public_sort_order.sql` (2026-12-17):** exposes
`products.sort_order` on `products_public` (appended last so `create or replace view`
is valid, still `security_invoker = true`, select granted to anon/authenticated/
service_role) so listing queries implement FR-1.6's tiebreaker (`sort_order`,
`created_at desc`, `id`) in one view query. Applied to Cloud project
`prcyjgfzvwiuskotinyk` via the Management API (`201`) and recorded in
`supabase_migrations.schema_migrations` as `0005`; verified `products_public` now
returns `sort_order` for all 6 seed products. `specs.md` v1.5.2 / `plan.md` v1.5
document the errata. **After 0005**, the RLS/guard suite was re-run remotely with
`RLS_TEST_ALLOW_REMOTE=true` (run `mxr7od57-afc7sk`): **20/20 PASS, failed=0**.

The RLS/guard suite was also run **against the Cloud project** earlier with
`RLS_TEST_ALLOW_REMOTE=true` (`[rls] target=https://prcyjgfzvwiuskotinyk.supabase.co`):
**20/20 PASS, failed=0** (covers seed, `products_public` visibility, category/product
guards, featured-offer index, orders/profiles RLS, OTP/rate-limit service-only access,
storage bucket limits + private/public access). Test users/rows were cleaned up.
**Admin account + MFA (2026-12-22, T8.3 partial):** Cloud auth had 0 users, so the
admin auth user `507e2a3a-66d1-496a-9d7a-9a9d8b007014` (`digiaura011@gmail.com`,
email confirmed) was created through the service-role Auth admin API
(`POST /auth/v1/admin/users`; one-off script outside the repo, never committed),
then `npm run promote-admin -- digiaura011@gmail.com` set
`app_metadata.role = 'admin'`. TOTP factor
`8d99b207-3f9f-4ec0-88de-d98ed5c81743` was enrolled + verified at `/admin/mfa`;
the aal2 `/admin` page loaded and the first payment method (`Meezan Bank`,
active, sort 100) was saved via `/admin/payment-methods` (zero-active banner
cleared). The account password is not recorded here (owner password manager).
**Remaining for T8.3:** apply migration `0008_admin_save_product` to Cloud and
re-run the RLS suite remotely against `0001`–`0008` before launch.

**MFA enrollment widget fix (2026-12-27, commit `db1d7df`):** the first real
enrollment session exposed two browser-only defects that HTTP smoke checks cannot
see: (1) under React StrictMode's dev double-effect, the `startedRef` guard plus
per-run `cancelled` flag discarded the successful `enroll()` response (HTTP 200
with a full QR SVG) and the page stayed on "Preparing…" forever — fixed by
sharing one enrollment promise across effect runs (exactly one `enroll()`
request; the live run applies the result); (2) `supabase-js` already returns
`totp.qr_code` as a complete `data:image/svg+xml;utf-8,…` URL, so the extra
prefix produced a double-wrapped broken image — `totp.qr_code` is now used
as-is. Verified in the browser (QR renders 207×207, manual key shown, a real
TOTP code verified the factor). CI run **`52096717456`** on `db1d7df` green
(3/3: `checks` 15 files / 181 unit tests + `next build`, `rls` 26/26, `smoke`
19/19 + 127/127 + 18/18 + 40/40 + Lighthouse 4/4 ≥ 85).

**MFA verify-mode button fix (2026-12-27, commit `38e173a`):** a returning aal1
admin with an already-verified factor landed on `/admin/mfa` in verify mode and
the **Verify** button stayed disabled because the widget never looked up a
`factorId` (the effect only ran for enroll mode). The widget now lists factors in
verify mode and resolves the verified TOTP factor id through the new pure helper
`findVerifiedTotpFactorId` in `lib/auth/mfa.ts` (+3 unit tests → 184 total), and
the setup promise is shared across StrictMode effect runs for both modes. CI run
**`52099109663`** on `38e173a` green (3/3: `checks` 15 files / 184 unit tests +
`next build`, `rls` 26/26, `smoke` 19/19 + 127/127 + 18/18 + 40/40 + Lighthouse
4/4 ≥ 85).

**Turnstile localhost hostname (2026-12-22):** the original Turnstile widget
`0x4AAAAAAGzYkng3WRynnx-z` only allowed `digiaura.digital`, so local `/login`
failed with error `110200` (domain not authorized). `localhost` was added in the
Cloudflare dashboard and a **new widget key pair** was issued — the active pair
in `.env.local` is `NEXT_PUBLIC_TURNSTILE_SITE_KEY=0x4AAAAAAG73q2Kn1Jk3OMIJ`
(secret in `.env.local` only). **Set this final pair in hPanel before the first
Hostinger build (T8.1)** — `NEXT_PUBLIC_*` is inlined at build time.

## Hostinger hosting (T0.2 — verify only; already purchased)

| Item | Verified value |
|---|---|
| Plan resources (hPanel, 2026-12-16) | Disk **10 GB** · RAM **1024 MB** · CPU **1 core** · **Inodes 200 000** · Addons/Websites **1** · Max processes **40** · PHP workers **20** (not used by Node.js) · Bandwidth **100 GB** |
| Server | `server1099` · location **Asia (Singapore)** ✔ (backups: India, Mumbai) |
| Nameservers | `artemis.dns-parking.com`, `hermes.dns-parking.com` (Hostinger DNS — authoritative) |
| A records (`digiaura.digital`) | `145.79.29.77`, `145.79.24.206` |
| AAAA records | `2a02:4780:60:364c:f9d2:ae7d:72cd:2b17`, `2a02:4780:5f:281d:b318:9cc7:8367:fd52` |
| `www` | CNAME → `www.digiaura.digital.cdn.hstgr.net` |
| MX | `mx1.hostinger.com` (5), `mx2.hostinger.com` (10) |
| SPF (TXT) | `v=spf1 include:_spf.mail.hostinger.com ~all` |
| DMARC (TXT `_dmarc`) | `v=DMARC1; p=none` |
| Current response | `https://digiaura.digital` and `https://www.digiaura.digital` → **200**, `server: hcdn`, title `Coming Soon \| We'll Be Back Shortly` (Hostinger default parking page) |
| Web app support (hPanel) | Node.js **24.x, 22.x, 20.x, 18.x** (→ **22 LTS available**, T0.3 partial) · frameworks incl. **Next.js** (frontend + backend) · package managers **npm (default)**, yarn, pnpm, bun · FTP upload path `public_html` (not used by the GitHub deploy path) |

**DNS checks run 2026-12-16** by public resolution from the local machine (NS/A/AAAA/CNAME/MX/TXT/DMARC as above). DNS is delegated to Hostinger and propagating correctly; the site is serving the default Hostinger placeholder, not an application.

**Not yet verified (needs hPanel):**

- **No Node.js application exists yet** (owner-confirmed 2026-12-16): the site is the default "Coming Soon" website, so "the Node.js application is mapped to the domain" is **not** satisfied. Creating the app + attaching `digiaura.digital` is deferred to the **first real deploy (T8.1)** because the T0.9 spike was waived on 2026-12-17.
- Node version setting, startup command, deployment directory, GitHub deploy wiring, `.zip` acceptance, cron availability **on the real app** (T8.1).

**Two facts that differ from earlier assumptions (worth a doc update):**

1. **Inodes 200 000** — `node_modules` + `.next` on a shared plan can consume tens of thousands of inodes; disk/inode headroom is now an explicit T8.1 evidence item.
2. **Addons/Websites = 1** — no second Hostinger site is available, so **PR previews / a separate Hostinger staging site are not possible**; `plan.md` §Environments already hedges this ("only if they do not count against the one-site limit (verify)"). Resolution: test locally + the single site on its temporary URL before DNS cutover.

**T0.2 status:** plan ✔ · **location Singapore ✔** · DNS ✔ — **open** only until the Node.js application is created and mapped to `digiaura.digital` on the first real deploy (T8.1).

## Deployment spike (T0.9 — WAIVED by owner, 2026-12-17)

**Finding recorded in the spike build (kept for T8.1):** `output: "standalone"` does **not** copy
`.next/static` or `public` next to `server.js`, so the spike's build runs
`scripts/copy-static.mjs` after `next build`. Without that copy the standalone server
returns HTML with no CSS/JS — this is the concrete reason T8.2 lists a copy step for
the fallback path, and it must be applied on the primary GitHub-deploy path too.

**Local build is blocked on this workstation** (2026-12-16): the Windows Application
Control policy blocks `@next/swc-win32-x64-msvc` and native rollup/rolldown bindings, so
`next build` cannot run locally. `tsc --noEmit` passes and the sharp probe works
(`sharp=0.35.6`, `vips=8.18.8`). Consequence: **the first real production build is
Hostinger's** — budget a build iteration or two and keep CI (T1.12) as the early-warning
build. For local unit tests only, dev dependencies pin `vitest@4.1.12` + `vite@7.3.1`
with the `rollup` npm alias `@rollup/wasm-node@4.71.1` (avoids the blocked native
bindings on this workstation; CI uses the same lockfile).

**Temp storage bucket (spike only):** `spike-test` (private, 10 MB limit) was created
2026-12-16; the signed-upload round trip was verified from the workstation (5 MiB `PUT`
to a signed URL → `200`, object read back 5 242 880 B). **Deleted 2026-12-17** via the
Storage admin API — production buckets (`payment-proofs`, `products`, `product-images`,
`payment-logos`) come from migration `0003_storage.sql`.

**T0.9 status: WAIVED by owner (2026-12-17).** Host checks (a)–(i), runtime env var and
real client IP are recorded on the real app at T8.1. The merged spike code was reverted
from `main` by revert commit `2078f8e`; remote + local `spike/t0.9` branches deleted
(GitHub PR history #1–#3 retained, no history rewrite).

## M1 local development configuration (2026-12-17)

Local-only values live in `.env.local` (gitignored, never committed):

- Supabase Cloud URL + **publishable** key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) + **secret**
  key (`SUPABASE_SERVICE_ROLE_KEY`) already present from T0.1.
- Appended: `RESEND_FROM_EMAIL` = `DG AURA <orders@digiaura.digital>`,
  `ADMIN_EMAILS` = repo owner email (`digiaura011@gmail.com`), `NEXT_PUBLIC_SITE_URL` =
  `https://digiaura.digital`, three freshly generated 32-byte hex secrets (`CRON_SECRET`,
  `OTP_HMAC_SECRET`, `COOKIE_SECRET`), and `EMAIL_DEV_MODE=true`.
- **Turnstile production keys** supplied by the owner on 2026-12-17 replaced the
  always-pass test keys in `.env.local` (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` =
  `0x4AAA…` site key, `TURNSTILE_SECRET_KEY` = `0x4AAA…` secret). Verification:
  `siteverify` with a dummy token returns `invalid-input-response` (a deliberately
  wrong secret returns `invalid-input-secret`), so Cloudflare accepts the secret;
  `turnstile/v0/api.js` loads with the site key (HTTP 200). Keys are in `.env.local`
  only — production values still go into hPanel at T8.1.
- `.env.example` documents all 15 variables; `lib/env.ts` validates them with zod at
  boot (`instrumentation.ts`).
- Resend credentials were added to `.env.local` on 2026-12-17 (send-only API key +
  SMTP password, user `resend`); the API send returned **200** and SMTP
  `smtp.resend.com:465` login/send succeeded to `digiaura011@gmail.com`. The key is
  restricted to sending (querying an email by id returns `401 restricted_api_key`,
  expected). `EMAIL_DEV_MODE` stays `true` locally so M4 can log before real sends.
- Local verification: `npm run lint` ✔ · `npm run typecheck` ✔ · `npm test` → 3 files /
  31 unit tests passing (env, authorization, rate limits). CI run **`49921716562`**
  (commit `0933fe1`) green: `checks` job (lint, typecheck, 31 unit tests, `next build`
  + standalone static copy) and `rls` job (local Supabase CLI, migrations 0001–0004
  applied, **20/20** RLS/guard tests passed). Local RLS test / `next build` remain
  delegated to CI because this workstation has no Docker/Supabase CLI and blocks SWC.

## M2 storefront verification (2026-12-17)

- **Code:** commits `a31a89e` (specs v1.5.2/plan v1.5 + migration `0005`), `00b3260`
  (storefront), `bc8ecd8` + `90f3846` + `4cb2f29` (CI smoke job + 301 statusCode fix),
  `47c4ec8` + `b908f26` + `5afae96` (Lighthouse gate, authenticated Supabase CLI
  setup, one retry on noisy runs).
- **Local checks:** `npm run lint` ✔ · `npm run typecheck` ✔ · `npm test` → 5 files /
  **46 unit tests passed** (env, auth, rate limit, catalog parsing/escaping/sorting,
  headers). Local `next build` still blocked by Windows Application Control; CI is
  the build evidence.
- **CI run `49996262796` on `5afae96` green (3 jobs):**
  - `checks`: lint, typecheck, 46 unit tests, `next build` + standalone static copy.
  - `rls`: local Supabase CLI, migrations `0001`–`0005`, **20/20** RLS/guard tests.
  - `smoke`: production standalone server on `127.0.0.1:3100` against local Supabase
    seeded by migrations `0001`–`0005` — `scripts/smoke-storefront.sh` **107 passed /
    0 failed** (nav exactly 5 links; Home intro/offer/newest; listings isolation;
    search/subcategory/price/sort/combined; `min>max` + no-match empty states; product
    detail + 404; About/Contact no form; legal draft notice + processors + 12-month
    retention; robots disallow; sitemap 5 pages + products; four **301** redirects;
    security headers + report-only CSP) and `scripts/smoke-storefront-states.sh`
    **14 passed / 0 failed** (featured Offer empty state toggle; draft product hidden
    → 404 → restored; inactive subcategory hides products + `/product/[slug]` 404,
    slug ignored by filter, reactivation restores and keeps `category_id`).
  - `smoke` Lighthouse 13.9.0 on the product pages (mobile default + `--preset=desktop`),
    every audited category gated **≥ 85** by `scripts/check-lighthouse.mjs`:
    bundle mobile **P 93 / A 100 / BP 96 / SEO 100**; lead mobile **100/100/96/100**;
    bundle desktop **100/100/96/100**; lead desktop **100/100/96/100** (all four
    passed on attempt 1 of the retry-tolerant step).
- **Docs:** `task.md` **v1.10** closes T2.1–T2.10; `plan.md` v1.5; `specs.md`
  v1.5.2; `AGENTS.md` status updated. Remaining M2-adjacent follow-ups: page-level
  `noindex` metadata on `/admin`, `/account`, `/checkout`, `/login` when those pages
  are created in M3/M5/M6 (crawl disallow is already live; `NOINDEX_ROBOTS` exported);
  legal counsel review of Terms/Privacy/Refund before launch (R10).

## M3 checkout verification (2026-12-17)

- **Code:** commits `3909581` (specs v1.6/plan v1.6/task v1.11 + migration `0006`),
  `f4c470d` (checkout implementation), `7d0e93a` + `3548184` + `5f96e8e` (tests, CI
  wiring, smoke fixes).
- **Local checks:** `npm run lint` ✔ · `npm run typecheck` ✔ · `npm test` → 6 files /
  **67 unit tests passed** (checkout unit suite 21 tests). Local `next build` remains
  blocked by Windows Application Control; CI is the build evidence.
- **Cloud migration `0006_checkout_precreated_order.sql`:** applied via Management
  API to `prcyjgfzvwiuskotinyk` (`201`) and recorded (`0001`–`0006`); verified
  nullable `orders.user_id/full_name/email/phone`, non-null
  `delivery_email_attempts`, and security-definer helper RPCs `admin_email_blocked`,
  `auth_user_id_by_email`, `otp_claim_attempt`. Remote RLS suite
  (`RLS_TEST_ALLOW_REMOTE=true`, run `mxrbxp6o-9ctk3y`): **21/21 PASS, failed=0**
  (new 0006 test: nullable awaiting orders, `orders_submitted_required` 23514,
  OTP claim 5-attempt cap, helper RPCs denied to anon/authenticated).
- **CI run `50015141439` on `5f96e8e` green (3 jobs):**
  - `checks`: lint, typecheck, 67 unit tests, `next build` + standalone static copy.
  - `rls`: local Supabase CLI, migrations `0001`–`0006`, **21/21** RLS/guard tests.
  - `smoke`: standalone server on `127.0.0.1:3100` against local Supabase —
    `test:checkout` **16/16** (startOrder snapshot/reuse/limit, happy-path submit
    with EXIF strip + account + hooks, concurrent double-submit one pending order,
    invalid magic bytes delete, path-binding, duplicate txn rollback, admin-email
    block, Turnstile failure, existing-account silent sign-in, hourly purge/orphan/retry);
    storefront smoke **107/107**; state-change **18/18** (incl. checkout 404 for
    draft/inactive); checkout HTTP smoke **40/40** (read-only render, noindex, no
    order writes during GET/prefetch/RSC, unavailable notice with zero active payment
    methods, cron auth 401/200 header + Bearer); Lighthouse all categories ≥ 85.
- **Docs:** `task.md` **v1.12** closes T3.1–T3.13 (T3.14 deferred to T8.1);
  `specs.md` v1.6 and `plan.md` v1.6 unchanged; `AGENTS.md` status updated.

## M4 email verification (2026-12-19)

- **Code:** commits `3fc429c` (Resend client + E0–E4 templates), `efd2524`
  (unit + AC-17e integration tests), `09ed7fd` (ops runbook), `e15734f`
  (checkout/OTP/hourly cores default to the Resend sender).
- **Local checks:** `npm run lint` ✔ · `npm run typecheck` ✔ · `npm test` →
  7 files / **86 unit tests passed** (new `tests/unit/email.test.ts`, 19 tests:
  escaping, plain-text fallback, E1 24-hour wording, E2 deep link, E3 no timing
  claim, quota logging/blocking/best-effort). Local `next build` still blocked by
  Windows Application Control; CI is the build evidence.
- **Real sends (Resend test sender, T0.8):** `digiaura.digital` is not yet
  verified in Resend (T0.4), so E0/E1/E2 were sent from
  `DG AURA <onboarding@resend.dev>` to `digiaura011@gmail.com` through
  `createResendSender()` — all three returned `ok:true` with quota log
  `[email:quota] day=2026-12-18 kind=… sent=N/100` (`sent=3/100` after the run).
  Delivery of E3/E4 on the real domain waits on T0.4/T8.4.
- **CI run `50374569591` on `e15734f` green (3 jobs):**
  - `checks`: lint, typecheck, **86 unit tests**, `next build` + standalone
    static copy.
  - `rls`: local Supabase CLI, migrations `0001`–`0006`, **21/21**.
  - `smoke`: `test:checkout` **17/17** (adds `Resend failure still leaves the
    order pending with delivery_email_error (AC-17e)`), storefront **107/107**,
    state-change **18/18**, checkout HTTP **40/40**, Lighthouse ≥ 85.
- **Runbook:** `docs/ops-runbook.md` — Resend Free limits (100/day, 3 000/month;
  Supabase auth SMTP 30 msg/hour), quota math (≥4 emails/order ⇒ ~20 orders/day),
  durable counter location (`rate_limits` bucket `email:day:<UTC date>`), log
  format, 70–80% alert procedure, troubleshooting table, M8 pending sections.
- **Docs:** `task.md` **v1.13** closes T4.1–T4.3 + T4.5–T4.7 (T4.4 open,
  blocked on T0.4); `specs.md` v1.6 and `plan.md` v1.6 unchanged; `AGENTS.md`
  status updated.

## M5 account & downloads verification (2026-12-19)

- **Code:** commits `5db9a3b` (download route + migration `0007` + 15 unit
  tests), `8b77b0e` (login / password reset / account area), `ffa8143`
  (integration + smoke coverage), `dc88c1a` (path-specific
  `Referrer-Policy: no-referrer` for `/api/download/:orderId`).
- **Local checks:** `npm run lint` ✔ · `npm run typecheck` ✔ · `npm test` →
  8 files / **106 unit tests passed** (new `tests/unit/auth.test.ts`, 10;
  `tests/unit/download.test.ts`, 15). Local `next build` still blocked by
  Windows Application Control; CI is the build evidence.
- **Cloud migration:** `0007_download_token_expiry.sql` applied to
  `prcyjgfzvwiuskotinyk` via the Management API (history `0001`–`0007`);
  verified `orders.download_token_expires_at` (timestamptz),
  `orders.download_token_hash` (text), `orders.download_count` (int) and
  partial index `orders_download_token_idx`.
- **Remote RLS suite after `0007`:** **21/21 PASS, failed=0**
  (`RLS_TEST_ALLOW_REMOTE=true npm run test:rls`, run `mxtuv9re-9g54k0`).
- **CI run `50437373361` on `dc88c1a` green (3 jobs):**
  - `checks`: lint, typecheck, **106 unit tests**, `next build` + standalone
    static copy.
  - `rls`: local Supabase CLI, migrations `0001`–`0007`, **21/21**.
  - `smoke`: `test:checkout` **19/19** (download core session/token/tamper/
    foreign/expiry/50-cap/revocation/not-approved/audit + change-password
    wrong-current→success→old-fails→new-signs-in), storefront **123/123**,
    state-change **18/18**, checkout HTTP **40/40**, Lighthouse ≥ 85
    (bundle mobile 91/100/96/100, lead mobile 99/100/96/100, desktop both
    100/100/96/100).
- **Header fix:** CI run `50382674558` showed the route-appended
  `Referrer-Policy: no-referrer` losing to the global
  `strict-origin-when-cross-origin` (config `headers()` are applied first,
  route headers are appended after, browsers honor the first value) — fixed
  with a path-specific `headers()` entry after the global one (`dc88c1a`).
- **Verified behaviour (no production secrets used):** signed-out `/account`
  → **307** `/login?next=…`; `/api/download/*` without identity → **401**,
  unknown id (with identity) → **404**; token auth is constant-time
  (`timingSafeEqual`) with identity checked before the order lookup.
- **Docs:** `task.md` **v1.14** closes T5.1–T5.6 (T8.3 migration range
  extended to `0007`); `specs.md` v1.6 and `plan.md` v1.6 unchanged;
  `AGENTS.md` status updated. E5 delivery remains blocked on T0.4 (T4.4).

## Other services

| Task | Service | Status |
|---|---|---|
| T0.2 / T0.3 | Hostinger hosting (plan, DNS, Node.js app mapping, startup command, deployment directory) | Plan + DNS verified; Node.js app mapping + host settings verified on first deploy (T8.1) |
| T8.3 | Supabase Cloud migrations + seed + RLS verification | **Partial 2026-12-27:** `0001`–`0007` applied via Management API, recorded in migration history; RLS suite **26/26** in CI against `0001`–`0008`, **21/21** remote against `0001`–`0007` (`mxtuv9re-9g54k0`); admin account promoted (`app_metadata.role = 'admin'`) + TOTP factor verified 2026-12-22, aal2 `/admin` reachable + payment method saved; **remaining:** apply `0008` to Cloud + re-run remote RLS against `0001`–`0008` |
| T0.4 | Resend (domain `digiaura.digital`, SPF/DKIM/DMARC, API key, SMTP credentials) | **Partial 2026-12-17:** API key + SMTP credentials received and verified; custom-domain verification + DNS records still pending |
| T0.5 | Cloudflare Turnstile (site key + secret) | **Done 2026-12-17 (keys replaced 2026-12-22):** production widget pair in `.env.local` (final pair: site key `0x4AAAAAAG73q2Kn1Jk3OMIJ`), `localhost` hostname added; secret accepted by `siteverify`, widget `api.js` loads with the site key; set final pair in hPanel at T8.1 |
| T0.8 | Resend test sender / dev-mode sending | **Done 2026-12-17:** `onboarding@resend.dev` API send → 200; SMTP login/send OK to `digiaura011@gmail.com` |
| T0.9 | Deployment spike on Hostinger | **WAIVED by owner 2026-12-17**; checks moved to T8.1 |
| T4.4 | Supabase custom SMTP → Resend SMTP (E5 password reset) | **Open 2026-12-19:** client/templates ready and E0–E4 sending works; configuring Supabase Auth SMTP + a real E5 reset waits on **T0.4** (Resend domain verification + SPF/DKIM/DMARC for `digiaura.digital`); verified at T8.4 |
| — | `CRON_SECRET`, `OTP_HMAC_SECRET`, `COOKIE_SECRET`, `EMAIL_DEV_MODE` | Generated in `.env.local` for local dev only; production values still to be set in Hostinger hPanel at T8.1 (generate fresh, never reuse local values) |

## Production environment variables (Hostinger hPanel)

Set all variables from `.env.example` before the first build. `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` and
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` are build-time values. Do not reuse local dev flags
(`EMAIL_DEV_MODE`) in production.
