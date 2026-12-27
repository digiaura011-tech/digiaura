# AGENTS.md — DG AURA

Rules for anyone (human or agent) working in this repository.

## Project

DG AURA is a Next.js digital-products store (`digiaura.digital`) selling **Digital
Assets** and **Ebooks** (subcategories are database-driven) plus one featured Offer
promoted on the home page. Payments are **manual bank transfers**:
checkout pre-creates an order, the customer submits proof, an admin approves, and the
download email is sent. Hosting is Hostinger managed Node.js; Supabase Cloud provides
database, auth and storage.

Repository: `https://github.com/digiaura011-tech/digiaura` — the production account is
**`digiaura011-tech` / `digiaura011@gmail.com`**. All deployments and service accounts
for this project use that identity.

## Source of truth (SDD workflow)

The project is specification-driven. Work in this order, always:

1. `specs.md` — approved specification (requirements, FR/AC, data model, risks).
2. `plan.md` — implementation plan (phases M0–M8, decisions, environments).
3. `task.md` — granular tasks (T0.1–T8.9) with per-phase DoD.

Rules:

- **Do not implement anything that is not in `specs.md`/`plan.md`.** If a change is
  genuinely required, update the documents first, then the code.
- **Documentation is versioned**: `specs.md` (currently **v1.6**), `plan.md` (**v1.6**)
  and `task.md` (**v1.21**). Every edit gets a revision-history entry and the
  cross-references/versions are updated together.
- Keep traceability consistent: AC-1…AC-21 in `specs.md` §12 map to plan phases
  (`plan.md` §5) and tasks (`task.md` traceability table).
- Acceptance criteria are in `specs.md` §12. A feature is not "done" until its AC
  and DoD are actually verified.

## Current status

- `specs.md` v1.6, `plan.md` v1.6 and `task.md` v1.21 are aligned (five-page
  storefront, data-driven categories, checkout errata/migration `0006`,
  download errata/migration `0007`, AC-1…AC-21).
- **M0 (accounts/infrastructure) is in progress** — T0.1 done (Supabase Free, keys
  verified); T0.2/T0.3 partly evidenced (plan + DNS verified, Node.js app mapping and
  host settings deferred to first deploy/T8.1); T0.6 done (`.env.example` complete);
  **T0.9 deployment spike waived by owner (2026-12-17)** — its checks are recorded on
  the real app at first deploy/M8 (T8.1). T0.4 Resend is partly verified (API key +
  SMTP credentials work; custom-domain verification pending) and T0.8 test-sender
  sending is done; **T0.5 Turnstile production keys are in `.env.local` and verified
  via siteverify (closed)**. Evidence lives in `docs/secrets-checklist.md`.
- **M1 (foundation + database) is complete and evidenced** — T1.1–T1.12 closed; CI
  run `49921716562` green: lint, typecheck, 31 unit tests, `next build` + standalone
  static copy, migrations 0001–0004 on local Supabase CLI, 20/20 RLS/guard tests.
  **Cloud Supabase migrated 2026-12-17:** `0001`–`0006` + seed applied to project
  `prcyjgfzvwiuskotinyk` (24 categories, 6 products, 4 buckets; 0005 exposes
  `products_public.sort_order`; 0006 adds nullable pre-created awaiting orders +
  `orders_submitted_required` + `delivery_email_attempts` + helper RPCs) and the RLS
  suite passed **21/21 remotely**; admin promotion + MFA remain for T8.3.
  `spike-test` bucket deleted 2026-12-17.
- **M2 (storefront) is complete and evidenced** — T2.1–T2.10 closed; CI run
  **`49996262796`** on `5afae96` green: `checks` (lint, typecheck, 46 unit tests,
  `next build` + standalone static copy), `rls` (migrations `0001`–`0005`, 20/20),
  `smoke` (HTTP **107/107**, state-change **14/14**, Lighthouse **all categories
  ≥ 85** on both product pages mobile + desktop: bundle mobile 93/100/96/100, lead
  mobile 100/100/96/100, desktop both 100/100/96/100).
- **M3 (checkout) is complete and evidenced** — T3.1–T3.13 closed (T3.14
  `x-forwarded-for` verification deferred to T8.1); CI run **`50015141439`** on
  `5f96e8e` green: `checks` (lint, typecheck, **67** unit tests, `next build` +
  standalone static copy), `rls` (migrations `0001`–`0006`, **21/21**), `smoke`
  (checkout integration **16/16**, storefront **107/107**, state-change **18/18**,
  checkout HTTP **40/40**, Lighthouse ≥ 85).
- **M4 (email) code is complete and evidenced except T4.4** — T4.1–T4.3 and
  T4.5–T4.7 closed (commits `3fc429c`–`e15734f`): Resend client
  `lib/email/resend.ts` (post-commit `{ok,error}`, `EMAIL_DEV_MODE` payload
  logger, durable daily quota counter `email:day:<UTC date>` at 100/day with a
  70% warning) + branded escaped E0–E4 templates `lib/email/templates/` + runbook
  `docs/ops-runbook.md` (quota math ~4 emails/order ⇒ ~20 orders/day, Supabase
  SMTP 30 msg/h, 70–80% upgrade procedure) + AC-17e failure test. Checkout/OTP/
  hourly cores now default to the Resend sender. Real E0/E1/E2 sends verified
  via Resend test sender (3 sends, quota log `sent=3/100`); CI run
  **`50374569591`** green (`checks` 86 unit tests + `next build`, `rls` 21/21,
  `smoke` checkout integration **17/17**, storefront 107/107, states 18/18,
  checkout HTTP 40/40). **T4.4 open** (Supabase custom SMTP for E5 + real reset)
  blocked on **T0.4** Resend domain verification/DNS.
- **M5 (account & downloads) is complete and evidenced** — T5.1–T5.6 closed
  (commits `5db9a3b`–`dc88c1a`): `/login` (Turnstile + DB-backed per-IP limit),
  `/forgot-password` + `/reset-password` (E5 PKCE), `/account` orders table
  (4 statuses + awaiting "Complete payment" + rejection reason),
  `/api/download/[orderId]` (session-or-token auth, constant-time, identity
  checked before the order lookup, 60 s signed URL → 302, `Referrer-Policy:
  no-referrer` via a path-specific `next.config.ts` entry after the global
  one, 90-day token expiry + 50-download cap, revocable, audit, never streams
  bytes), download button + E3 share one path, change password + logout.
  Migration **`0007_download_token_expiry`** applied to Cloud (`0001`–`0007`);
  CI run **`50437373361`** on `dc88c1a` green (`checks` 106 unit tests +
  `next build`, `rls` 21/21, `smoke` checkout integration **19/19**,
  storefront **123/123**, states 18/18, checkout HTTP 40/40, Lighthouse ≥ 85);
  remote RLS on Cloud **21/21** (`mxtuv9re-9g54k0`). **M6 admin (T6.1–T6.10)
  is complete and evidenced** — T6.1–T6.6 done 2026-12-19: commits
  `da11c7b`, `bbee5b3`, `fc0c615`, `7d926b5`, `7250e62`, `f6f2d1f`, CI
  `50456419129` green — `promote-admin` script with allowlist + service-role
  guard, `/admin/mfa` forced TOTP enrollment with proxy routing, guarded
  `app/admin/layout.tsx` (pending-count badge, `X-Robots-Tag` for
  `/admin/:path*`), review queue with counters/status+root filters/>20h red
  highlight, order detail with full-size proof screenshot (5-min signed URL) +
  duplicate-txn warning + admin notes, race-safe approve/reject (conditional
  `pending → …` update, conflict ⇒ no second email, E3/E4 post-commit, Resend
  delivery button). **T6.7 + T6.8 done 2026-12-21** (commits `f046d11`,
  `0475269`, CI `50738197941` green: `checks` **165 unit tests** + `next build`,
  `rls` 21/21 with migration **`0008_admin_save_product`** (atomic featured-offer
  swap RPC) applied by `supabase db reset`, `smoke` storefront 127/127 +
  checkout 19/19 + states 18/18 + HTTP 40/40 + Lighthouse ≥ 85) — products CRUD
  (ten-field form, direct-to-storage staging → sharp ≤1200 px WebP / file move to
  fresh `<productId>/` paths, slug collision suffix, publish-requires-file,
  archive-not-delete with orders, `?category=`/`?status=` list filters) and
  category management (roots read-only, subcategory CRUD mirroring DB unique
  constraints, delete blocked while referenced, deactivate confirmation with
  published count, View products deep link). **T6.9 + T6.10 done 2026-12-21**
  (commits `d8302bc`, `d8cd5a7`, CI `50748523699` green: `checks` **15 files /
  181 unit tests** + `next build`, `rls` **26/26** — migrations `0001`–`0008`
  plus 5 acceptance tests for AC-11/12/16/17f/17g, `smoke` storefront 127/127 +
  checkout 19/19 + states 18/18 + HTTP 40/40 + Lighthouse 4/4 ≥ 85) —
  payment-methods CRUD (`/admin/payment-methods`: name/instructions/logo/sort/
  active, delete blocked while orders reference the method, sharp ≤400 px WebP
  logos, **zero-active system banner** on every admin page) and the M6
  acceptance tests.
- **T8.3 partial (2026-12-22 / 2026-12-27)** — the Cloud admin account exists
  (`507e2a3a-66d1-496a-9d7a-9a9d8b007014` / `digiaura011@gmail.com`, created via
  the service-role Auth admin API, email confirmed), `promote-admin` set
  `app_metadata.role = 'admin'`, TOTP factor verified at `/admin/mfa` (aal2
  `/admin` loaded; payment method "Meezan Bank" saved). The first real enrollment
  session exposed two browser-only widget defects, fixed in `db1d7df` (shared
  enrollment promise across React StrictMode effect runs + `totp.qr_code` used
  as the data URL supabase-js already returns), CI run `52096717456` green. A
  returning-admin verify mode exposed a third defect fixed in `38e173a`: the
  widget never resolved the verified factor id, leaving the Verify button
  disabled — now via `findVerifiedTotpFactorId` (+3 unit tests → 184), CI run
  `52099109663` green. Cloudflare Turnstile widget now allows `localhost`; the
  replacement pair is in
  `.env.local` only — set it in hPanel before the first build (T8.1). T8.3 stays
  open for migration `0008` on Cloud + remote RLS `0001`–`0008` re-run. Next:
  **M7 hardening & tests** (T7.1–T7.x).

## Task discipline

- **Never mark a task `[x]` without evidence.** Record evidence (for hosting checks:
  `docs/secrets-checklist.md`) — build logs, measured RAM, observed behaviour.
- Do not assume unverified Hostinger capabilities (startup command, deployment
  directory, `.zip` acceptance, cron availability). Verify and record them.
- Do not re-baseline estimates or scope silently; proposed changes go through the
  docs first.

## Non-negotiable decisions

- **Stack**: Next.js **16.x** (App Router, TypeScript strict), Tailwind CSS,
  Supabase Cloud (Free at launch), Resend, Cloudflare Turnstile.
- **Node 22 LTS** pinned via `engines`; `next.config.ts` sets
  `output: "standalone"` and `images.unoptimized`.
- **Hostinger limits** (current plan): 1 GB RAM · 1 vCPU · 10 GB disk · max 40
  processes · 100 GB/month bandwidth · Singapore. One long-running Node process per
  site, 120-second request timeout, no inbound WebSockets, no background workers.
- **Order creation never happens during render** — `/checkout/[slug]` renders
  read-only; `startOrder` runs once after mount and is rate-limited.
- **All uploads go direct to Supabase Storage** via service-role-minted signed upload
  URLs. The server receives only the storage path; file bytes never transit server
  actions. sharp runs with `limitInputPixels`, `concurrency(1)`, `cache(false)`.
- **`/api/download/[orderId]` only issues a 302** to a 60-second signed URL; it never
  streams bytes.
- **Scheduled work**: a GitHub Actions workflow calls `/api/cron/hourly` with
  `CRON_SECRET` (bounded batches, well under 120 s, idempotent) and sends the daily
  Supabase keep-alive ping. Hostinger cron is an optional alternative only if
  verified. The hourly job is **maintenance only** (order cleanup, orphan uploads,
  failed email retries) — it never initiates delivery.
- **Delivery is manual**: the 24-hour commitment is a team process promise. There is
  no automated delivery scheduler; E3 is sent when an admin approves.
- **Authorization**: `app_metadata.role = 'admin'` **and** AAL2, checked in server
  actions and route handlers — never rely on `proxy.ts` alone.
- English only, USD only, primary nav **Home · Digital Assets · Ebooks · About ·
  Contact** (exactly five pages); `/` renders the independent Home page with HTTP 200.
- **Catalog is data-driven**: the two root categories (Digital Assets, Ebooks) are
  fixed and seeded; subcategories are admin-managed rows (max depth 2) and require
  no code change to appear in filters or the product form. One product = one primary
  subcategory. The single featured Offer is `products.is_featured_offer` promoted on
  Home — not a category or nav item. Legacy `/workflow`, `/ebook`, `/course`,
  `/offer` 301-redirect (specs.md §3).

## Secrets

- Commit `.env.example` only. Never commit `.env*` values, keys or tokens.
- `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `OTP_HMAC_SECRET` and `COOKIE_SECRET`
  are server-only.
- `NEXT_PUBLIC_*` values are inlined at build time — set them in hPanel **before the
  first Hostinger build**; changing them requires a rebuild.

## Repository layout

Target layout is `plan.md` §2. Directories created now are placeholders:

- `app/` — routes (created by the M1 scaffold; T0.9 spike files removed from `main`)
- `actions/`, `lib/`, `components/` — server actions, shared logic, UI
- `scripts/` — provisioning/ops scripts
- `supabase/migrations/` — SQL migrations (0001–0006)
- `tests/` — unit, RLS and e2e tests
- `docs/` — ops runbook, acceptance sign-off, secrets checklist
- `.github/workflows/` — CI and scheduled cron (added in M1/M3)

## Git workflow

- `main` is the releasable branch; it should always match the approved docs.
- Work on short-lived branches: `feat/<task-id>-<slug>`, `fix/<task-id>-<slug>`,
  `docs/<slug>`. Merge back into `main` via pull request once checks exist.
- Commit messages: `type(scope): summary` (e.g.
  `feat(checkout): add startOrder action (T3.2)`). One logical change per commit.
- Docs changes use `docs(specs|plan|task): …` and include the version bump.
- Never commit secrets, `.env` files, uploaded artifacts or `node_modules`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
