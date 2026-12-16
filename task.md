# DG AURA — Task Breakdown

**Source:** `specs.md` v1.4 (approved) · `plan.md` v1.3
**Version:** 1.5 — T0.2 location + Node version evidence
**Date:** 2026-12-15 (v1.4: 2026-12-16; v1.5: 2026-12-16)
**Revision history:** v1.0–v1.1 (2026-10-13 — initial breakdown + review fixes); **v1.2 (2026-12-15)** — Hostinger hosting-constraint errata (deployment model, scheduled jobs, staging environments, hosting spike, admin uploads, image/sharp safety, env vars, download route); **v1.3 (2026-12-15)** — actual Hostinger resources (1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore), hosting-already-purchased verification, `output: "standalone"` + startup/deployment verification, expanded T0.9 acceptance checks, AC-13 expanded; **v1.4 (2026-12-16)** — M0 evidence recorded: **T0.1 closed** (Supabase Free plan confirmed by the owner; publishable + secret keys verified against Auth/REST/Storage), T0.2 partially evidenced (plan + DNS verified, Node.js app mapping pending hPanel), T0.9 gains item **(i) disk/inode headroom** (plan confirmed at 200 000 inodes · 1 website, so build artefacts must fit), no scope change; **v1.5 (2026-12-16)** — T0.2 server location confirmed (**Asia/Singapore, `server1099`**) and T0.3 partially evidenced (hPanel offers **Node.js 24.x/22.x/20.x/18.x**, Next.js supported, npm/yarn/pnpm/bun); owner confirmed **no Node.js app exists yet**, so T0.2 stays open on app creation + domain mapping.
**Legend:** `[ ]` open · `[x]` done · `←` dependency · 📁 file target · Each phase ends with its **DoD** (maps to acceptance criteria AC-x in specs §12).

---

## M0 — Accounts & infrastructure (1 d)

- [x] **T0.1** Create Supabase Cloud project (Free plan); record URL / anon / service keys 📁 `docs/secrets-checklist.md` — **done 2026-12-16:** project `prcyjgfzvwiuskotinyk` on the **Free plan** (owner-confirmed); **new API keys** (publishable + secret) in `.env.local`; verified `auth/v1/settings` 200, REST `products` 404 `PGRST205` (pre-migration), Auth admin 200, Storage buckets 200 — evidence in 📁 `docs/secrets-checklist.md`
- [ ] **T0.2** **Hosting is already purchased — verify only:** confirm the existing plan (**1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore**; PHP workers 20 not used by Node.js), the **DNS configuration** for `digiaura.digital`, and that the **Node.js application is mapped** to the domain 📁 `docs/secrets-checklist.md` — **partial 2026-12-16:** plan verified (10 GB · 1024 MB · 1 core · **200 000 inodes** · **1 website** · 40 processes · 20 PHP workers · 100 GB) and DNS verified (NS `*.dns-parking.com`, A `145.79.29.77`/`145.79.24.206`, `www` CNAME → `cdn.hstgr.net`, MX `mx1/mx2.hostinger.com`, SPF `_spf.mail.hostinger.com`, DMARC `p=none`), site serves Hostinger "Coming Soon" (200, `hcdn`), **location Asia (Singapore), `server1099`**; **remaining: no Node.js app exists yet — create it and map `digiaura.digital`**
- [ ] **T0.3** Verify current **Hostinger Node.js app configuration**: Node version (**pin 22 LTS**), **GitHub deploy** (Hostinger builds + serves the app), **documented startup command + deployment directory**, whether prebuilt `.zip` output is accepted (**fallback only**), **optional cron availability** → confirm **GitHub Actions** as the primary hourly trigger 📁 `docs/secrets-checklist.md` — **partial 2026-12-16:** hPanel offers **Node.js 24.x / 22.x / 20.x / 18.x** (22 LTS available ✔), **Next.js** listed as a supported framework (frontend + backend), package managers **npm (default)** / yarn / pnpm / bun; **remaining: startup command, deployment directory, GitHub deploy wiring, `.zip` acceptance, cron** (needs the app created)
- [ ] **T0.4** Create Resend account; add + verify `digiaura.digital`; generate API key; prepare SPF/DKIM/DMARC DNS records
- [ ] **T0.5** Create Cloudflare Turnstile site → site key + secret
- [ ] **T0.6** Complete 📁 `.env.example` (all vars incl. `CRON_SECRET`, `OTP_HMAC_SECRET`, `COOKIE_SECRET`, `EMAIL_DEV_MODE` — specs §2) + 📁 `docs/secrets-checklist.md` (never commit real values)
- [ ] **T0.7** *(merged into T0.9 — the client-IP check is now part of the deployment spike)*
- [ ] **T0.8** Configure dev-mode email sending on Resend's **test sender** (preserve the 100/day quota)
- [ ] **T0.9** **Deployment spike (gates M1; evidence → `docs/secrets-checklist.md`):** deploy a minimal `create-next-app` (**Next 16.x, Node 22 LTS, `output: "standalone"`**) via Hostinger **GitHub deploy** and verify: **(a)** production build succeeds on Hostinger (`--webpack` if Turbopack fails); **(b)** app starts and serves pages; **(c)** **standalone deployment works** — the documented startup command + deployment directory serve the app; **(d)** **RAM stays under 1 GB** under normal load; **(e)** **simultaneous customer/admin requests** succeed; **(f)** a **complete 5 MB payment screenshot** uploads direct-to-storage and sharp processes it; **(g)** **no unexpected Node.js restarts**; **(h)** actual behaviour of the **40-process limit** at the cap; **(i)** **disk + inode headroom after the build** (plan: 10 GB / 200 000 inodes — `node_modules` + `.next` must fit with room for logs); plus env var readable at runtime, sharp sample image, `x-forwarded-for` real client IP (absorbs T0.7), and cron availability ← T0.2, T0.3

**DoD:** existing hosting plan verified · other accounts exist · **DNS verified** (Hostinger NS, A/AAAA/`www`/MX/SPF/DMARC) · `.env.example` complete · **GitHub Actions chosen as the primary hourly trigger** · **deployment spike (T0.9) passes** — build, startup, standalone deployment, RAM under 1 GB, concurrent requests, 5 MB screenshot, no restarts, 40-process behaviour, disk/inode headroom, env var, client IP.

---

## M1 — Foundation + Database (2–3 d) — gated on T0.9 passing

- [ ] **T1.1** Scaffold **Next.js 16.x** + TypeScript strict + Tailwind; **`engines.node = "22.x"`** in `package.json`; **`next.config.ts` with `output: "standalone"` + `images.unoptimized`**; lint/format config; app boots 📁 `app/`
- [ ] **T1.2** Env validation at boot (zod) 📁 `lib/env.ts`
- [ ] **T1.3** Supabase clients: browser (anon), server (`@supabase/ssr` cookies), **admin (service role, server-only)** 📁 `lib/supabase/{client,server,admin}.ts`
- [ ] **T1.4** Migration: tables, `order_no_seq`, CHECKs, indexes, **`rate_limits` table** 📁 `supabase/migrations/0001_schema.sql`
- [ ] **T1.5** Migration: profiles signup trigger, all RLS policies (specs Appendix A §1–2), **`otp_codes` with no client policies** 📁 `supabase/migrations/0002_rls.sql`
- [ ] **T1.6** Migration: 4 buckets + policies + **bucket-level `file_size_limit` (5 MB) + `allowed_mime_types` on `payment-proofs`** 📁 `supabase/migrations/0003_storage.sql`
- [ ] **T1.7** Seed migration + seed script 📁 `supabase/migrations/0004_seed.sql`, `scripts/seed.ts` (specs §10)
- [ ] **T1.8** **RLS test suite written with the migrations:** anon + authenticated JWTs vs. 4 tables + 4 buckets (local Supabase CLI + staging Supabase project); runnable on every migration change 📁 `tests/rls/` ← T1.4–T1.6
- [ ] **T1.9** `requireAdmin()` = `app_metadata.role` **+ session AAL `aal2`**; session helpers; **test: enrolled-but-unverified session rejected** 📁 `lib/auth/`
- [ ] **T1.10** **`proxy.ts`** (Next 16) protecting `/admin`, `/account` — optimistic redirect only; server actions re-check 📁 `proxy.ts`
- [ ] **T1.11** Rate-limit primitives: in-memory sliding window + **atomic DB counter** helper 📁 `lib/rate-limit.ts` ← T1.4
- [ ] **T1.12** **CI pipeline:** lint, typecheck, Vitest, RLS tests on every push 📁 `.github/workflows/ci.yml` ← T1.8

**DoD:** CI green · anon key provably cannot write orders / read private buckets (automated) · AAL2 test green · seed visible (AC-4).

---

## M2 — Storefront (2 d)

- [ ] **T2.1** `(store)` layout: nav **Workflow · E-book · Offer · Course**, footer (legal links + support email) 📁 `app/(store)/layout.tsx`
- [ ] **T2.2** `ListingView` + `ProductCard` (grid, USD format; cover images **pre-resized to max 1200 px WebP**, served with `next/image` **unoptimized** — no runtime image optimizer on this host) 📁 `components/`
- [ ] **T2.3** `/` (renders Workflow, 200), `/workflow`, `/ebook`, `/course` + **empty states** 📁 `app/(store)/`
- [ ] **T2.4** `/offer`: compare-at pricing, single published offer, **empty state** 📁 `app/(store)/offer/page.tsx`
- [ ] **T2.5** `/product/[slug]`: **rehype-sanitize** markdown, `generateMetadata` + OG 📁 `app/product/[slug]/page.tsx` ← T1.1
- [ ] **T2.6** `sitemap.ts`, `robots.ts`, `noindex` on admin/account/checkout/login 📁 `app/`
- [ ] **T2.7** Legal pages: Terms, Privacy (**lists processors: Supabase, Resend, Cloudflare + 12-month screenshot retention**), Refund — draft, **flagged for counsel (R10)** 📁 `app/{terms,privacy,refund-policy}/`
- [ ] **T2.8** **Security-headers baseline + report-only CSP** (enforcement → T7.2) 📁 `lib/headers.ts`
- [ ] **T2.9** Responsive pass 360→1440 + Lighthouse ≥ 85 check

**DoD:** four pages + detail render with seed data · empty states verified · headers present (AC-1, AC-12 partial).

---

## M3 — Checkout (3 d) — critical path

- [ ] **T3.1** Checkout page **read-only render** (product, price display, payment methods, form shell) 📁 `app/checkout/[slug]/page.tsx`
- [ ] **T3.2** **`startOrder` server action**: create/reuse `awaiting_payment` (session-cookie binding, server-side price snapshot), **rate-limited per IP + cookie**, called **once after mount**; returns `order_no` 📁 `actions/checkout.ts` ← T1.11
- [ ] **T3.3** Section B: payment-method radio cards, copy-IBAN, **exact-USD notice**, 24-hour wording, `order_no` as bank reference 📁 `components/checkout/`
- [ ] **T3.4** Section C form + zod schema (name, email, phone, password, txn ID, terms checkbox) 📁 `lib/validation/checkout.ts`
- [ ] **T3.5** Signed upload URL minting (path bound to order id) → **direct-to-storage** upload + preview; 5 MB client check 📁 `actions/checkout.ts`, `components/checkout/`
- [ ] **T3.6** OTP **request** action: **DB-backed rate limits (per email + IP)**, **global daily cap**, 3 resends/10 min → E0 (dev logger until M4) 📁 `lib/otp.ts` ← T1.11
- [ ] **T3.7** OTP **verify**: HMAC keyed hash, bound to email + order, **single-use**, constant-time compare, 10-min TTL, **atomic increment-and-check** attempts 📁 `lib/otp.ts`
- [ ] **T3.8** Turnstile verification helper in submit path 📁 `lib/turnstile.ts` ← T0.5
- [ ] **T3.9** **Submit action:** verify Turnstile + OTP → **magic-byte check + EXIF strip (sharp with `limitInputPixels`, `concurrency(1)`, `cache(false)`); failed check ⇒ delete object, never link** → conditional `UPDATE … WHERE status='awaiting_payment'` → compensation delete on failure → post-commit E1/E2 hooks (stub) → account create (password field) **or** silent OTP sign-in → redirect `/account` 📁 `actions/checkout.ts` ← T3.2, T3.6, T3.7
- [ ] **T3.10** Admin-email checkout block (generic message) 📁 `actions/checkout.ts`
- [ ] **T3.11** Tests: **double-submit → one order (AC-5)**; **6 MB rejected by bucket limits / 5 MB accepted (AC-2)** 📁 `tests/`
- [ ] **T3.12** `/api/cron/hourly` (`CRON_SECRET`): purge `awaiting_payment` >48 h + files, **orphan-upload sweep**, **failed E3/E4 retry ≤3 then flag** 📁 `app/api/cron/hourly/route.ts`
- [ ] **T3.13** **Register the hourly trigger: scheduled GitHub Actions workflow** calling `/api/cron/hourly` with the `CRON_SECRET` header — **bounded batches, well under 120 s, idempotent**; the same workflow sends the **daily Supabase keep-alive ping**; verify GitHub's rule for disabling scheduled workflows after repo inactivity (Hostinger cron = optional alternative only if T0.3 verifies it) ← T0.3, T3.12
- [ ] **T3.14** Verify `x-forwarded-for` on the **Hostinger temporary URL (pre-launch staging)** checkout/login (follow-up to T0.7/T0.9)

**DoD:** flow 6.1 end-to-end with stubbed emails · AC-2, AC-5 green · crawler/prefetch creates no orders · purge works.

---

## M4 — Email system (1–2 d)

- [ ] **T4.1** Resend client: post-commit sends, error capture to order row, dev logger `EMAIL_DEV_MODE` 📁 `lib/email/resend.ts`
- [ ] **T4.2** Templates **E0, E1, E2** (branded, plain-text fallback, **escaped**, E2 deep link `/admin/orders/[id]`) 📁 `lib/email/templates/` ← T3.9
- [ ] **T4.3** Templates **E3** (download link with token) **E4** (reason) 📁 `lib/email/templates/`
- [ ] **T4.4** Supabase **custom SMTP → Resend SMTP** for E5; verify a real password reset arrives 📁 Supabase dashboard + `docs/`
- [ ] **T4.5** **Quota guards:** daily sent-email counter logged + runbook **70–80 % upgrade alert** 📁 `docs/ops-runbook.md`
- [ ] **T4.6** Document quota math: ≥4 emails/order ⇒ **~20 orders/day** ceiling; Supabase auth SMTP **30 msg/hour** 📁 `docs/ops-runbook.md`
- [ ] **T4.7** Failure test: Resend error → order still `pending`, `delivery_email_error` set (AC-6)

**DoD:** real sends pass SPF/DKIM · E2 deep link works · AC-6 green · quota math + alert in runbook.

---

## M5 — Account & downloads (1–2 d)

- [ ] **T5.1** `/login`: Turnstile + **DB-backed** rate limit 📁 `app/login/` ← T1.11, T3.8
- [ ] **T5.2** `/forgot-password` + `/reset-password` (Supabase recovery via E5) 📁 `app/`
- [ ] **T5.3** `/account`: orders table (4 statuses + awaiting "Complete payment"), badges, rejection reason 📁 `app/account/`
- [ ] **T5.4** **`/api/download/[orderId]`:** session-or-token auth (constant-time) → **60 s signed URL, `Content-Disposition: attachment`** → 302; **`Referrer-Policy: no-referrer`**; token **90-day expiry + 50-download cap**, revocable; audit fields 📁 `app/api/download/[orderId]/route.ts`
- [ ] **T5.5** Download button + E3 link both hit T5.4; **revocation test** (cleared token dies) 📁 `app/account/`
- [ ] **T5.6** Change password (current required; fallback set-password) + logout 📁 `actions/auth.ts`

**DoD:** AC-9 green · logged-out E3 link works · token revoke/expiry/cap fail gracefully.

---

## M6 — Admin (2–3 d)

- [ ] **T6.1** `scripts/promote-admin.ts`: allowlist check → `app_metadata.role='admin'` 📁 `scripts/`
- [ ] **T6.2** MFA enrollment flow + **`aal2` enforcement** in `requireAdmin` ← T1.9
- [ ] **T6.3** Admin layout: guard (role + aal2), nav, **pending-count badge** 📁 `app/admin/layout.tsx`
- [ ] **T6.4** Queue: counters, filters, **>20h red highlight** 📁 `app/admin/page.tsx`
- [ ] **T6.5** Order detail: full-size screenshot (signed URL), **duplicate-txn warning**, admin notes 📁 `app/admin/orders/[id]/`
- [ ] **T6.6** **Approve/Reject:** conditional `UPDATE … WHERE status='pending' RETURNING` + conflict handling, reason modal, post-commit E3/E4, **Resend delivery email** button 📁 `actions/admin/review.ts` ← T4.3
- [ ] **T6.7** Products CRUD: slug, draft/published/**archived**, **offer auto-unpublish same transaction**, archive-not-delete with orders; **cover images and product files (≤50 MB) upload direct to Supabase Storage via service-role signed upload URLs — server actions receive only the storage path; cover images resized to max 1200 px WebP with sharp safety limits (`limitInputPixels`, `concurrency(1)`, `cache(false)`)** 📁 `actions/admin/products.ts`
- [ ] **T6.8** Payment methods CRUD + **zero-active banner** 📁 `actions/admin/methods.ts`
- [ ] **T6.9** Tests: **simultaneous approvals → one outcome (AC-7)**; **duplicate txn blocked (AC-8)**

**DoD:** AC-3, AC-7, AC-8, AC-10 green.

---

## M7 — Hardening & tests (1–2 d)

- [ ] **T7.1** Rate-limit audit: OTP request/verify + login confirmed **DB-backed**; general paths in-memory
- [ ] **T7.2** Header enforcement (CSP exits report-only), `noindex` audit ← T2.8
- [ ] **T7.3** Sanitization audit (markdown + email interpolations)
- [ ] **T7.4** Unit/integration: OTP lifecycle, download tokens, zod schemas, conditional-update semantics 📁 `tests/`
- [ ] **T7.5** **Playwright smoke** on the **staging environment (staging Supabase project + Hostinger temporary URL)**: checkout → admin approve → download 📁 `tests/e2e/`
- [ ] **T7.6** Manual pass over **all AC-1…10** → 📁 `docs/acceptance-signoff.md`

**DoD:** AC-1…10 signed off.

---

## M8 — Deployment & launch (1 d + external buffer)

- [ ] **T8.1** **Primary path — Hostinger GitHub deploy:** connect the repo; Hostinger installs deps, runs the build, and starts the Next.js standalone server. Pin **Node 22 LTS** (`engines` + Hostinger setting) and **Next 16.x**; `next.config.ts` has **`output: "standalone"`**; use **`next build --webpack`** if the Turbopack build fails; confirm the **actual startup command + deployment directory** in hPanel and re-check the plan limits (**1 GB RAM · 1 vCPU · 10 GB disk · 40 processes · 100 GB/month · Singapore**) against T0.9; set **all env vars in hPanel before the first build** (`NEXT_PUBLIC_*` are inlined at build time) ← T1.12, T0.9
- [ ] **T8.2** **Fallback path only (if T0.3 confirms prebuilt output is accepted):** build the standalone `.zip` on Linux CI (ubuntu runner — `sharp` native binaries) and upload it; **then copy `.next/static` + `public/`** alongside the standalone server (this copy step applies to the fallback only) ← T0.3, T8.1
- [ ] **T8.3** Production Supabase: migrations, seed, buckets, **promote admin + MFA** ← T6.1
- [ ] **T8.4** Finish Resend DNS (SPF/DKIM/DMARC) → switch Supabase SMTP to production → **verify E0–E5 on `digiaura.digital`** ← T0.4, T4.4
- [ ] **T8.5** Enable the **scheduled GitHub Actions workflow** on production (hourly `/api/cron/hourly` with `CRON_SECRET` + daily Supabase keep-alive ping) ← T3.13
- [ ] **T8.6** Domain + HTTPS + **live end-to-end smoke** (internal test purchase); re-check RAM/restarts/**40-process behaviour** under real traffic — T0.9 evidence still holds
- [ ] **T8.7** 📁 `docs/ops-runbook.md`: weekly `pg_dump` **+ Storage archive note (pg_dump does NOT cover Storage — product files/proofs mirrored locally, owner retains originals)** · screenshot purge (12 mo) + deletion requests · Resend **70–80 % alert** · **Supabase keep-alive ping + pause→upgrade trigger** · admin provisioning · email Resend-button ops
- [ ] **T8.8** Implement ops artifacts: `scripts/backup.sh` (weekly `pg_dump` + Storage file mirror), monthly screenshot-purge script, daily keep-alive ping ← T8.7
- [ ] **T8.9** Launch checklist: **AC-11, AC-12, AC-13** signed off → 📁 `docs/acceptance-signoff.md`

**DoD:** live checkout works · E0–E5 verified on `digiaura.digital` · ops artifacts in place · runbook reviewed · plan limits re-verified in production · AC-11–13 green.

---

## External dependencies (parallel slack, NOT dev days)

- [ ] DNS propagation (T0.2)
- [ ] Resend domain verification + SPF/DKIM/DMARC (T0.4 → T8.4)
- [ ] Legal counsel review of Terms/Privacy/Refund (T2.7 → before launch, R10)

## Traceability quick-reference

| AC | Task(s) |
|---|---|
| AC-1 pages/empty states | T2.3, T2.4 |
| AC-2 checkout/5 MB/6 MB | T3.5, T3.11 |
| AC-3 admin security | T1.9, T1.10, T6.1–T6.2 |
| AC-4 RLS | T1.4–T1.8 (CI-enforced) |
| AC-5 double-submit | T3.9, T3.11 |
| AC-6 Resend failure | T4.1, T4.7 |
| AC-7 approve/reject race | T6.6, T6.9 |
| AC-8 duplicate txn | T3.9, T6.5, T6.9 |
| AC-9 account/purge/password | T3.12, T5.3, T5.6 |
| AC-10 admin CRUD | T6.7, T6.8 |
| AC-11 emails E0–E5 | T4.2–T4.4, T8.4 |
| AC-12 SEO/legal/responsive | T2.6–T2.9, T7.2 |
| AC-13 deployment | T0.9, T8.1–T8.6 |
