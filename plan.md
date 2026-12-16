# DG AURA — Implementation Plan

**Based on:** `specs.md` v1.4 (approved) · **Domain:** digiaura.digital
**Version:** 1.3 — actual Hostinger resources & deployment verification
**Date:** 2026-12-15

*Revision history:* v1.0–v1.1 (2026-10-13 — initial plan + review fixes); **v1.2 (2026-12-15)** — Hostinger hosting-constraint errata (deployment model, scheduled jobs, staging environments, hosting spike, admin uploads, image/sharp safety, env vars, download route); **v1.3 (2026-12-15)** — actual Hostinger resources (1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore), `output: "standalone"` + startup/deployment verification, manual delivery vs. hourly maintenance distinction, strengthened T0.9 checks, AC-13 expanded.

---

## 1. Approach & Milestones

Build in 9 phases, ordered so each phase is demoable before the next starts. Single-developer estimate: **~14–19 focused days**, plus a **separate buffer for external dependencies** (DNS propagation, Resend domain verification, legal review of policy pages) — those are outside dev control and should not be counted as build days.

| # | Phase | Delivers | Est. |
|---|---|---|---|
| M0 | Accounts & infrastructure | Supabase, Resend, Turnstile, **existing Hostinger plan verified** (1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore) + **deployment spike (T0.9, gates M1)**, DNS, client-IP check | 1 d |
| M1 | Foundation | Next.js 16 scaffold, Supabase clients, auth guards (role + AAL2), **full DB migration + RLS tests + CI pipeline** — gated on T0.9 | 2–3 d |
| M2 | Storefront | 4 nav pages, product detail, SEO, legal pages, empty states, **headers baseline** | 2 d |
| M3 | Checkout | `startOrder` (post-mount), payment instructions, upload, OTP, Turnstile, submit, **hourly cron (GitHub Actions trigger)** | 3 d |
| M4 | Email system | Resend client, templates E0–E4, Supabase custom SMTP (E5), **quota guards** | 1–2 d |
| M5 | Account & downloads | Login/reset pages, `/account`, hardened `/api/download/[orderId]` | 1–2 d |
| M6 | Admin | Role+AAL2 authz, review queue, race-safe approve/reject, product/method CRUD, scripts | 2–3 d |
| M7 | Hardening & tests | Rate-limit audit, header enforcement, sanitization audit, Playwright smoke, AC sign-off | 1–2 d |
| M8 | Deployment & launch | **Hostinger GitHub deploy** (Node 22, Hostinger builds/serves), CI `.zip` fallback, production Supabase, DNS/SPF/DKIM, runbook | 1 d |

**Dependency notes:**
- **M1 is hard-gated on T0.9:** no foundation work starts until the spike proves production build, startup, standalone deployment and the real resource limits (RAM, concurrency, 5 MB upload, restarts, 40-process behaviour) on the actual host.
- M0 DNS work is on the critical path for M4 (Resend domain verification) — start it immediately; develop emails against Resend's test sender to preserve quota.
- M1's migrations are a hard prerequisite for everything; **RLS tests and the CI pipeline are written in M1, not deferred to M7** — a policy mistake is cheap to fix before anything is built on top of it.
- M3 depends on M4 only at the final step (E1/E2); the checkout flow is testable first with the dev email logger.
- M6 can start as soon as M1 exists, in parallel with M3/M5.

---

## 2. Repository Structure

```
digiaura/
├─ .github/workflows/ci.yml        # lint, typecheck, Vitest, RLS tests (from M1)
├─ .github/workflows/cron.yml      # hourly /api/cron/hourly (CRON_SECRET) + daily keep-alive ping
├─ next.config.ts                  # output: "standalone"; images.unoptimized
├─ app/
│  ├─ (store)/                    # public layout: nav (Workflow|E-book|Offer|Course) + footer
│  │  ├─ page.tsx                 # "/" renders Workflow listing (200, no redirect)
│  │  └─ workflow/  ebook/  offer/  course/   # same ListingView
│  ├─ product/[slug]/page.tsx     # detail + metadata/OG
│  ├─ checkout/[slug]/page.tsx    # read-only render + startOrder client call (FR-4)
│  ├─ login/  forgot-password/  reset-password/
│  ├─ account/                    # orders list, download buttons, password change (noindex)
│  ├─ admin/
│  │  ├─ layout.tsx               # requireAdmin (role + aal2) + nav badge
│  │  ├─ page.tsx                 # queue + counters + >20h highlight
│  │  ├─ orders/[id]/page.tsx     # detail: screenshot, approve/reject, resend
│  │  ├─ products/page.tsx        # CRUD
│  │  └─ payment-methods/page.tsx # CRUD
│  ├─ terms/  privacy/  refund-policy/
│  ├─ api/download/[orderId]/route.ts   # FR-9 single download path (hardened)
│  ├─ api/cron/hourly/route.ts           # 48h purge + orphan sweep + failed E3/E4 retry (CRON_SECRET)
│  ├─ sitemap.ts  robots.ts
├─ actions/                       # server actions (all zod-validated, guarded)
│  ├─ checkout.ts                 # startOrder, requestOtp, verifyOtp, submitProof
│  ├─ auth.ts                     # login, logout, changePassword, reset
│  └─ admin/                      # review.ts, products.ts, methods.ts
├─ lib/
│  ├─ env.ts                      # zod env validation at boot
│  ├─ headers.ts                  # security headers + report-only CSP
│  ├─ supabase/                   # client.ts (browser), server.ts (cookies), admin.ts (service role)
│  ├─ auth/                       # requireAdmin (app_metadata.role + aal2), session helpers
│  ├─ email/                      # resend.ts + templates/e0..e5.tsx (escaped interpolation)
│  ├─ validation/                 # zod schemas shared by forms/actions
│  ├─ otp.ts  turnstile.ts  rate-limit.ts  download-token.ts
├─ components/
├─ scripts/                       # promote-admin.ts, seed.ts, backup.sh, purge-screenshots.ts, keep-alive
├─ supabase/migrations/
│  ├─ 0001_schema.sql             # tables + rate_limits (spec §5)
│  ├─ 0002_rls.sql                # Appendix A §1–2 + otp_codes (no client policies)
│  ├─ 0003_storage.sql            # buckets + policies + **bucket-level file limits**
│  └─ 0004_seed.sql               # seed catalog (spec §10)
├─ tests/                         # unit + RLS (from M1) + e2e smoke
├─ docs/                          # ops-runbook.md, acceptance-signoff.md, secrets-checklist.md
└─ .env.example                   # every var from spec §2
```

---

## 3. Key Technical Decisions

| Topic | Decision | Rationale |
|---|---|---|
| Framework | **Next.js 16.x (pinned)** + TypeScript strict, App Router | Spec §2. In Next 16, `middleware.ts` is **replaced by `proxy.ts`** (codemod exists) — use `proxy.ts`. It is only an **optimistic redirect layer**; authorization is **re-checked in every server action and route handler** (S9) |
| **Runtime config** | `next.config.ts`: **`output: "standalone"`** + **`images.unoptimized`** | Hostinger's Node.js app runner starts the standalone server itself — exact **startup command and deployment directory** are documented and verified in T0.3/T0.9; there is no runtime image optimizer on a 1 vCPU / 1 GB host |
| Mutations | Server Actions for all forms; Route Handlers only for `/api/download` and `/api/cron/hourly` | Download needs a 302 redirect; cron needs a secret header |
| Supabase SSR | `@supabase/ssr` cookie sessions; **separate service-role client, server-side only** | M2: all order writes + signed URLs use the service role |
| Order writes | Exactly the conditional `UPDATE … WHERE status='awaiting_payment'` of spec Appendix A §5 | M6 idempotency; price is never client-supplied (M2) |
| **Order creation** | **Never during render.** `/checkout/[slug]` renders read-only; after mount a client call hits the **`startOrder` server action once** — rate-limited per IP and per session cookie — which creates *or reuses* the `awaiting_payment` order (server-side price snapshot) and returns `order_no` | Server Components can't set cookies during render; DB writes from a GET render would let crawlers/prefetch create orders and eat the free DB |
| **New-account passwords** | **Every account gets its password at checkout** — the password field of FR-4.5, used when the email has no account yet. Silent OTP sign-in for existing accounts never requires it. `/login` requires it; forgot-password is the recovery path; change-password requires the current password. **No passwordless accounts exist by construction** (fallback "set password" flow only as defense-in-depth) | Resolves the gap between OTP checkout and password-assuming pages |
| **OTP (FR-4.6)** | Custom OTP table `otp_codes`: **HMAC-SHA256 keyed hash** (server secret) — plain SHA-256 of a 6-digit code is brute-forceable in ms if leaked; code **bound to email + order id**, **single-use** (deleted on success), **constant-time compare**, 10-min TTL, attempt cap enforced **atomically in SQL** (increment-and-check in one statement), 3 resends/10 min, plus a **global daily OTP send cap**. Sent as **E0 via Resend API** | Supabase's built-in email OTP can't verify codes for non-existent users (needed before account creation); uniform for new + existing emails; atomicity blocks parallel attempt-bypass |
| Password reset | Supabase `resetPasswordForEmail` → **custom SMTP (Resend SMTP)** | E5 per spec; separate from Resend API sends but **same daily quota** |
| Turnstile | Verified server-side in checkout + login before any write | FR-4.7; secret never client-side |
| Rate limiting | In-memory sliding window for general throttling; **database-backed** (`rate_limits` table, atomic increment-and-check) for **security-critical paths: OTP request/verify, login** | Hostinger may restart or multi-worker the Node process — counters must survive; resets can't disable security limits |
| Uploads | Signed upload URL per order → direct-to-storage → submit passes only the path → server sniffs magic bytes + strips EXIF (sharp). **Bucket-level `file_size_limit` (5 MB) + `allowed_mime_types` on `payment-proofs`. Failed magic-byte check ⇒ delete object immediately, never link to order. Orphan sweep in hourly cron** | S2: the server only sees the file after storage, so bucket limits make AC-2's 6 MB rejection a real server-side guarantee |
| Pricing | Read from `products` server-side at `startOrder`; snapshotted; never updated at submit | M2 |
| Downloads | `/api/download/[orderId]`: session-owner OR hashed `download_token` → **60 s signed URL** (`Content-Disposition: attachment`) → 302. Response sets **`Referrer-Policy: no-referrer`**. Token: **expires 90 days after approval, capped at 50 downloads**, revocable (clear hash); constant-time compare; audit fields | S1 + bearer-token leakage via referrers/logs; expiry/cap bound the blast radius of a shared link |
| Review race | `UPDATE … WHERE status='pending' RETURNING *`, 0 rows ⇒ conflict; email post-commit | S5 |
| Markdown | `react-markdown` + `rehype-sanitize` | S7 |
| Validation | `zod` schemas in `lib/validation`, imported by forms and actions | One source of truth |
| Styling | Tailwind CSS, mobile-first; small hand-rolled component set | Spec; no heavy UI kit |
| **Hourly job** | `GET /api/cron/hourly` (header `CRON_SECRET`): **(a)** purge `awaiting_payment` >48 h + their files, **(b)** sweep orphan uploads, **(c)** retry failed **E3/E4** sends (≤3 attempts, then flag `delivery_email_error`). **Maintenance only — it never initiates delivery** (E3 is approval-triggered; the 24-hour commitment is manual). Processes work in **bounded batches**, **idempotent** and safe to re-run, finishing **well under Hostinger's 120 s request timeout**. **Primary trigger: a scheduled GitHub Actions workflow** calling the endpoint with the `CRON_SECRET` header — the same workflow also sends the **daily Supabase keep-alive ping**; verify GitHub's rules for disabling scheduled workflows after repo inactivity. **Hostinger cron is an optional alternative only if verified** (M0) | Reuses one infrastructure piece for three cleanup duties; no background workers on Hostinger; E3 is the delivery email — transient Resend failure must not strand a paying customer until an admin notices |
| Testing | **RLS tests written in M1** (anon + authenticated JWTs vs. all tables/buckets; local Supabase CLI + staging Supabase project), run in **CI from M1** on every migration change; Vitest unit tests; **Playwright smoke** (checkout → approve → download) in M7 | Maps to AC-3–6, 8; cheap fixes early |

### Environments (staging definition)

| Environment | What it is | Used for |
|---|---|---|
| **Local dev** | Next.js dev server + **Supabase CLI** (`supabase start`) — local Postgres/Storage/Auth | Day-to-day development, RLS tests |
| **Staging** | A **separate Supabase Free project** (verify the Free-plan project limit per organization) | Migration rehearsal, real email sends to team inboxes, Playwright smoke |
| **Pre-launch staging (Hostinger)** | The **single Hostinger site on its temporary URL, before DNS cutover** | Deployment checks, live end-to-end smoke (T0.9 spike, T8.6) |
| **After launch** | Production | Regression checks via **PR previews only if they do not count against the one-site limit (verify)**; otherwise test locally |

---

## 4. Phase Detail

### M0 — Accounts & infrastructure
1. Create **Supabase Cloud** project (Free); record URL/anon/service keys.
2. **Hosting is already purchased — verify, don't re-buy:** confirm the existing plan's resources (**1 GB RAM, 1 vCPU, 10 GB disk, max 40 processes, 100 GB/month bandwidth, Singapore**; PHP workers 20 not used by Node.js), the `digiaura.digital` **DNS configuration**, and that the **Node.js application is mapped** to the domain. Also verify the app flow (GitHub deploy primary, `.zip` fallback), Node version (pin **22 LTS**), the **actual startup command and deployment directory**, whether prebuilt `.zip` output is accepted (fallback only), and cron availability (R1). **Primary hourly trigger is the scheduled GitHub Actions workflow**; Hostinger cron is only an optional alternative if verified.
3. Create **Resend** account; add + verify `digiaura.digital`; generate API key; prepare SPF/DKIM/DMARC DNS records. Plan dev-mode sending on Resend's **test sender** to preserve quota.
4. Create **Cloudflare Turnstile** site (free).
5. Record everything in `.env.example` + `docs/secrets-checklist.md` (never commit real values).
6. **Client-IP test:** log `x-forwarded-for` on the Hostinger temporary URL early (inside the spike below — **not** deferred to M7) — rate limits and Turnstile key on the real client IP behind Hostinger's proxy.
7. **Deployment spike (T0.9, gates M1):** deploy a minimal `create-next-app` (**Next 16.x, Node 22 LTS, `output: "standalone"`**) through the Hostinger GitHub deploy flow. Record evidence in `docs/secrets-checklist.md` for: **(a)** production build succeeds on Hostinger (`--webpack` if Turbopack fails); **(b)** the app starts and serves pages on the temporary URL; **(c)** standalone deployment works — the documented startup command + deployment directory actually serve the app; **(d)** RAM stays under the plan's 1 GB under normal load; **(e)** simultaneous customer/admin requests succeed without errors or timeouts; **(f)** a complete **5 MB payment screenshot** uploads direct-to-storage and `sharp` processes it; **(g)** no unexpected Node.js restarts during the checks; **(h)** the **40-process limit** behaves as documented at the cap — plus an env var readable at runtime and `x-forwarded-for` showing the real client IP.

**DoD:** existing hosting plan verified + other accounts exist, DNS records pending propagation, `.env.example` complete, **GitHub Actions chosen as the primary hourly trigger**, **deployment spike (T0.9) passes** — production build, startup, standalone deployment, RAM under 1 GB, concurrent customer/admin requests, complete 5 MB screenshot, no unexpected restarts, 40-process behaviour, env var, client IP.

### M1 — Foundation + Database
1. Scaffold **Next.js 16.x** (pinned) + TS strict + Tailwind; **`engines.node = "22.x"`** in `package.json`; **`next.config.ts` with `output: "standalone"` and `images.unoptimized`**; lint/format; `.env.example` wired.
2. Supabase clients (`client`/`server`/`admin`) + env validation at boot.
3. Migrations verbatim from spec §5 + Appendix A, plus:
   - `rate_limits` table (DB-backed counters) in `0001`;
   - `otp_codes` in `0002` (**no client RLS policies**);
   - **bucket-level `file_size_limit` (5 MB) + `allowed_mime_types`** on `payment-proofs` in `0003`.
4. Rate-limit primitives: in-memory sliding window (general) + **atomic DB counter** helper on `rate_limits` (security-critical paths) — task T1.11, dependency of M3/M5.
5. **RLS test suite written alongside the migrations:** anon + authenticated JWTs must get 403/empty on all four tables and both private buckets; public buckets readable — runnable via **local Supabase CLI** and against the **staging Supabase project**; **runs on every migration change**.
6. Auth helpers: `requireAdmin()` checks `app_metadata.role` **and session AAL = `aal2`** (an enrolled-but-unverified TOTP session must be **rejected** — test included); session helpers for customer routes.
7. **`proxy.ts`** (Next 16 convention) protecting `/admin`, `/account` — optimistic redirects only; server actions and route handlers re-check authorization.
8. Seed script (`scripts/seed.ts`) → seed catalog per spec §10.
9. **CI pipeline** (`.github/workflows/ci.yml`): lint, typecheck, Vitest, **RLS tests** — on every push.

**DoD:** CI green; automated proof that the anon key cannot write orders or read private buckets; AAL2 test green; seed data visible.

### M2 — Storefront
1. `(store)` layout: nav in spec order (Workflow·E-book·Offer·Course), footer with legal links + support email.
2. Shared `ListingView` for `/`, `/workflow`, `/ebook`, `/course`; `/offer` with compare-at pricing.
3. `/product/[slug]`: sanitized markdown, OG/metadata via `generateMetadata`.
4. `sitemap.ts`, `robots.ts`, `noindex` on account/admin/checkout/login.
5. Legal pages (draft wording flagged for counsel — R10). **Privacy policy lists processors (Supabase, Resend, Cloudflare) and retention periods — payment screenshots kept 12 months (spec §8.2).**
6. **Security-headers baseline + report-only CSP from day one** (enforcement polish lands in T7.2).
7. Empty states for every category + Offer page.

**DoD:** all four pages + detail render responsively with seed data; empty states verified; Lighthouse ≥ 85; headers present.

### M3 — Checkout (largest phase)
1. **Stage 1 (no DB writes during render):** `/checkout/[slug]` renders read-only — product, price display, payment methods, form shell. **After mount, one client call to the `startOrder` server action** — rate-limited per IP and per session cookie — creates *or reuses* the `awaiting_payment` order (server-side price snapshot) and returns `order_no`. Display: bank-reference `order_no`, exact-USD notice, 24-hour wording.
2. **Password story (explicit):** new accounts set their password via the checkout password field at submit (FR-4.5); existing accounts sign in silently via verified OTP; `/login` requires the password; forgot-password is recovery; no passwordless accounts exist.
3. Section B: payment methods from DB (radio cards, copy-to-clipboard IBAN).
4. Section C: form + zod; **signed upload URL** minting (path bound to order id) → direct-to-storage → preview; 5 MB client check (bucket enforces server-side).
5. OTP: request action (DB-backed rate limits per email + IP, **global daily cap**, 3 resends/10 min) → E0 (dev logger until M4) → verify (atomic attempt counter, HMAC keyed hash, single-use).
6. Turnstile verification in the submit action.
7. Submit action: verify Turnstile+OTP → **magic-byte check + EXIF strip** (sharp with `limitInputPixels`, `concurrency(1)`, `cache(false)`); **failed check ⇒ delete object, never link** → conditional UPDATE → compensation delete on failure → post-commit E1/E2 hooks (stubbed) → account create (password) or silent sign-in → redirect `/account`.
8. Admin-email checkout block (M1 defense-in-depth).
9. **`/api/cron/hourly`** (purge 48 h awaiting orders + files, **orphan-upload sweep**, **failed E3/E4 retry ≤3 then flag**) — **bounded batches, idempotent, well under 120 s** — + register the trigger (**scheduled GitHub Actions workflow** per M0; Hostinger cron optional if verified).

**DoD:** spec flow 6.1 works end-to-end with stubbed emails; double-submit test passes (AC-5); 6 MB rejected / 5 MB accepted **by bucket limits** (AC-2); crawler/prefetch does **not** create orders; purge works.

### M4 — Email system
1. `lib/email/resend.ts` with post-commit semantics + error capture to the order row; dev-mode logger (`EMAIL_DEV_MODE`).
2. Templates **E0–E4**: branded, plain-text fallback, all values escaped (S7); E2 carries the deep link `/admin/orders/[id]`.
3. Supabase **custom SMTP → Resend SMTP** (`smtp.resend.com`) for E5; built-in service unused (M5).
4. **Quota guards:** global daily OTP cap (from M3), daily sent-email counter logged, **runbook alert at 70–80 % of Resend quota → upgrade decision**.
5. Documented quota math: **≥4 emails per successful order (E0+E1+E2+E3)** + OTP resends + E5 resets through the same Resend account ⇒ **~20 orders/day ceiling** on Free; Supabase auth SMTP adds its own **30 messages/hour** limit (recorded).

**DoD:** real sends from the **staging Supabase project** to team inboxes; SPF/DKIM pass; E2 deep link lands on the order; failure path sets `delivery_email_error` without failing checkout (AC-6); quota math + alert in runbook.

### M5 — Account & downloads
1. `/login` (Turnstile + **DB-backed** rate limit), `/forgot-password`, `/reset-password` (Supabase recovery via E5).
2. `/account`: orders table (all four statuses + awaiting-payment "Complete payment"), badges, rejection reason.
3. `/api/download/[orderId]`: authorize (session or hashed token, constant-time) → **60 s signed URL with `Content-Disposition: attachment`** → 302; response sets **`Referrer-Policy: no-referrer`**; token **expires 90 days**, **50-download cap**, revocable; audit fields. **Redirect-only: the route never streams file bytes through the Node process** (stays clear of the 120 s timeout and memory limits).
4. Download button and E3 link both hit this route (one code path).
5. Change password (current password required; fallback set-password flow only if an account somehow lacks one) + logout.

**DoD:** AC-9 passes; E3-style link works logged-out; token revocation kills the link; expired/capped tokens fail gracefully.

### M6 — Admin
1. `scripts/promote-admin.ts` (allowlist check → `app_metadata.role='admin'`); **MFA enrollment with `aal2` enforcement** on first admin login.
2. Admin layout: guard (role + aal2), nav with **pending badge**.
3. Queue: counters, filters, **>20h red highlight**; order detail with full-size screenshot (signed URL), duplicate-txn warning.
4. Approve/Reject: conditional UPDATE (S5), reason modal, post-commit E3/E4, **Resend delivery email** button.
5. Products CRUD: uploads (≤50 MB enforced) — **cover images and product files go direct-to-storage via service-role signed upload URLs (path-only server actions); cover images resized to max 1200 px WebP with sharp safety limits**; slug generation, draft/published/archived, offer auto-unpublish **in the same transaction**, archive-not-delete when orders exist.
6. Payment methods CRUD + zero-active banner.

**DoD:** AC-3, AC-7, AC-8, AC-10 pass; two simultaneous approvals resolve to exactly one outcome (race test).

### M7 — Hardening & tests
1. Rate-limit audit: security-critical paths (OTP request/verify, login) confirmed **DB-backed**; general throttling in-memory.
2. Header enforcement (CSP out of report-only), `noindex` audit.
3. Sanitization audit (markdown + emails).
4. Unit/integration tests: OTP lifecycle, tokens, zod schemas, conditional-update semantics.
5. **Playwright smoke** on the staging environment (staging Supabase project + Hostinger temporary URL): checkout → admin approve → download.
6. Manual pass over **AC-1…10** (spec §12; AC-11–13 are verified in M8) → `docs/acceptance-signoff.md`.

**DoD:** AC-1…10 green (automated where practical, documented manual where not).

### M8 — Deployment & launch
1. **Primary path — Hostinger GitHub deploy (Hostinger builds the app):** connect the repo; Hostinger installs dependencies, runs the build script, and starts the Next.js standalone server itself. Pin **Node 22 LTS** (`engines` + Hostinger Node setting) and **Next 16.x**; `next.config.ts` sets **`output: "standalone"`**; if the Turbopack build fails on Hostinger, document and use the fallback **`next build --webpack`**. **Verify the app's actual startup command and deployment directory in hPanel** point at the standalone server (as documented in T0.3/T0.9), and re-confirm the plan's limits (**1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore**) against the spike's measurements. `sharp` is installed on Hostinger's Linux as part of this build — no cross-platform binary issue. Set **all env vars in hPanel before the first build** (`NEXT_PUBLIC_*` are inlined at build time); confirm no runtime image optimizer is used (`images.unoptimized`).
2. **Fallback path (only if Hostinger accepts prebuilt output — verify in T0.3):** build the standalone `.zip` on Linux CI (GitHub Actions `ubuntu` runner) and upload it; **then copy `.next/static` and `public/`** alongside the standalone server (this step applies to this fallback path only).
3. Production Supabase: apply migrations, seed, buckets, promote admin, MFA enrollment.
4. Finish Resend DNS (SPF/DKIM/DMARC) → switch Supabase SMTP to production → verify E0–E5 end-to-end on `digiaura.digital`.
5. Point domain, HTTPS, live smoke test (internal test purchase end-to-end).
6. **Ops automation + handoff:** implement `scripts/backup.sh` (weekly `pg_dump` + Storage file mirror), the monthly screenshot-purge script, and the daily keep-alive ping — then write `docs/ops-runbook.md`:
   - weekly `pg_dump` export — **note: `pg_dump` does not cover Storage; product files and payment proofs need their own archive step (owner retains source originals; scripts/backup.sh mirrors them locally)**;
   - screenshot purge script (12 months, spec §8.2) + deletion-request process;
   - Resend quota monitoring with **70–80 % upgrade alert** (~20 orders/day ceiling);
   - **Supabase Free keep-alive ping (daily)** + documented **project-pause risk** (a paused project takes down storefront, checkout, and login) → **"project paused" is an upgrade trigger**;
   - admin provisioning, email Resend-button ops.

**DoD:** spec §12 items 11–13 green; live checkout works; ops artifacts (backup / screenshot-purge / keep-alive) in place; runbook reviewed.

---

## 5. Acceptance-Criteria Traceability

| AC (spec §12) | Phase |
|---|---|
| 1 (pages, empty states, `/`=Workflow) | M2 |
| 2 (checkout, OTP, Turnstile, 5 MB/6 MB via bucket limits) | M3 |
| 3 (M1 admin security incl. AAL2) | M1 + M6 |
| 4 (M2 RLS — tests **written in M1**, run in CI) | M1 |
| 5 (double-submit) | M3 |
| 6 (Resend failure) | M4 |
| 7 (approve/reject + race) | M6 |
| 8 (duplicate txn) | M3 + M6 |
| 9 (account, purge, password) | M3 (purge) + M5 |
| 10 (admin CRUD, offer uniqueness, archive) | M6 |
| 11 (emails E0–E5 + SMTP) | M4 + M8 |
| 12 (SEO/legal/responsive) | M2 + M7 |
| 13 (deployment) | M0 (T0.9 spike) + M8 |

---

## 6. Build-Time Risk Watchlist

1. **Next 16 conventions** — `proxy.ts` replaces `middleware.ts`; pin 16.x and use the codemod if migrating (S9). Proxy stays optimistic; server-side re-checks are the real gate.
2. **Supabase Free project pause (one week of inactivity)** — a quiet store can go dark: storefront, checkout, and login all die with it. Mitigation within the "Free now" decision: **daily keep-alive ping** + **pause → upgrade trigger** in the runbook; **no automatic backups on Free** ⇒ weekly `pg_dump` **plus a Storage archive step** (see M8.6).
3. **Resend Free quota is tight** — 100/day counts every message (E0–E5, OTP resends, resets); **≥4 emails per order ⇒ ~20 orders/day**, fewer with abuse. Mitigations: strict DB-backed OTP limits + **global daily OTP cap**, dev sends on the test sender, **70–80 % alert → upgrade**.
4. **Hostinger managed Node.js resources** — **1 GB RAM · 1 vCPU · 10 GB disk · max 40 processes · 100 GB/month bandwidth · Singapore** (PHP workers 20 — not used by Node.js), one long-running Node process per site, 120 s request timeout, no inbound WebSockets, no always-running background workers; Hostinger builds and starts the app itself (GitHub deploy primary). Verify in T0.9 with real load: plan/resources mapping, **startup command + deployment directory**, `.zip` fallback acceptance, Turbopack behaviour (`--webpack` fallback), optional cron, real client IP, RAM under 1 GB, concurrent customer/admin requests, a complete 5 MB screenshot, unexpected restarts, and 40-process-limit behaviour. The 10 GB disk is for the app — customer files live in Supabase Storage.
5. **`sharp` + image pipeline** — sharp is installed on Hostinger's Linux when Hostinger builds; CI build matters only for the fallback path. Guard sharp with `limitInputPixels`/`concurrency(1)`/`cache(false)`, pre-resize cover images to 1200 px WebP, and serve unoptimized (no runtime image optimizer on this host).
6. **Supabase Free caps (50 MB/file, 1 GB)** — enforced by DB CHECK **and bucket-level limits**; watch the usage dashboard from first real uploads.
7. **External dependencies buffer** — DNS propagation, Resend domain verification, and legal review are not dev days; schedule them as parallel slack.

---

*Next artifact: `task.md` (granular task breakdown with checkboxes, file targets, and per-phase DoD).*
