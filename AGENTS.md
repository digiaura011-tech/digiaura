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
- **Documentation is versioned**: `specs.md` (currently **v1.5**), `plan.md` (**v1.3**)
  and `task.md` (**v1.5**). Every edit gets a revision-history entry and the
  cross-references/versions are updated together.
- Keep traceability consistent: AC-1…AC-21 in `specs.md` §12 map to plan phases
  (`plan.md` §5) and tasks (`task.md` traceability table).
- Acceptance criteria are in `specs.md` §12. A feature is not "done" until its AC
  and DoD are actually verified.

## Current status

- Documentation: `specs.md` is **v1.5**. `plan.md` (v1.3) and `task.md` (v1.5)
  still reference specs v1.4 / AC-1…AC-13 and the old four-page nav — reconciling
  them with specs v1.5 is the next docs task. Do not implement v1.5 features
  (listings/filters, categories admin, Home) until that pass is done.
- **M0 (accounts/infrastructure) is in progress** — T0.1 done (Supabase Free, keys
  verified); T0.2 partly evidenced (plan + DNS verified, Node.js app mapping pending);
  T0.9 spike app (branch `spike/t0.9`) is merged to `main` as `SPIKE.md` +
  `app/api/*` verification routes and waits for the Hostinger Web App to be created in
  hPanel. All other tasks open. Evidence lives in `docs/secrets-checklist.md`.
- **M1 is hard-gated on T0.9** (Hostinger deployment spike). Do not start the
  foundation until T0.9 passes on the real host.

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

- `app/` — T0.9 spike verification routes only (see `SPIKE.md`); the real routes are
  created by the M1 scaffold
- `actions/`, `lib/`, `components/` — server actions, shared logic, UI
- `scripts/` — provisioning/ops scripts
- `supabase/migrations/` — SQL migrations (0001–0004)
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
