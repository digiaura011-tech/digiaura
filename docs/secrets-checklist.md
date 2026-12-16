# DG AURA — Secrets & Accounts Checklist

> **Never put real keys, passwords or tokens in this file.** Record only what exists,
> where the value is stored, and what was actually verified.
> Local values live in `.env.local` (gitignored). Production values go into Hostinger
> hPanel **before the first build** (`NEXT_PUBLIC_*` are inlined at build time).

Last updated: 2026-12-16

## Supabase Cloud (T0.1)

| Item | Value / status |
|---|---|
| Project URL | `https://prcyjgfzvwiuskotinyk.supabase.co` (ref `prcyjgfzvwiuskotinyk`) |
| API keys | **New API keys.** `NEXT_PUBLIC_SUPABASE_ANON_KEY` holds the **publishable key** (`sb_publishable_…`); `SUPABASE_SERVICE_ROLE_KEY` holds the **secret key** (`sb_secret_…`). Set in `.env.local` only and used from day one; the legacy JWT `anon`/`service_role` keys are **not used** by this project. |
| Plan tier | **Free** — confirmed by the account owner (2026-12-16) |
| Schema | No migrations applied yet; `public.products` not found (expected before M1) |

**Connectivity checks run 2026-12-16 (new keys, server-side `User-Agent`):**

- `auth/v1/settings` with publishable key → 200
- `rest/v1/products?select=id&limit=1` with publishable key → 404 `PGRST205` (auth accepted, table not migrated yet)
- `auth/v1/admin/users` with secret key → 200
- `storage/v1/bucket` with secret key → 200
- The same secret-key call with a browser-like `User-Agent` → 401 (expected Supabase protection, not a bad key)

**Key migration note:** Supabase retires legacy `anon`/`service_role` keys in early 2027. The app has no code yet, so it will be built directly against the publishable + secret keys — nothing to migrate later. The legacy keys were only used for an earlier probe and are no longer in `.env.local`; once you've confirmed nothing else uses them, deactivate them in Dashboard → Settings → API Keys (migration guide steps 5–6).

**T0.1 status: DONE (2026-12-16).** Project exists on the **Free plan** (owner-confirmed), and the new publishable + secret keys are verified working against Auth, REST and Storage.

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

- **No Node.js application exists yet** (owner-confirmed 2026-12-16): the site is the default "Coming Soon" website, so "the Node.js application is mapped to the domain" is **not** satisfied. Creating the app + attaching `digiaura.digital` is the remaining T0.2 step (and the start of the T0.9 spike).
- Node version setting, startup command, deployment directory, GitHub deploy wiring, `.zip` acceptance, cron availability (T0.3).

**Two facts that differ from earlier assumptions (worth a doc update):**

1. **Inodes 200 000** — `node_modules` + `.next` on a shared plan can consume tens of thousands of inodes; disk/inode headroom is now an explicit T0.9 evidence item.
2. **Addons/Websites = 1** — no second Hostinger site is available, so **PR previews / a separate Hostinger staging site are not possible**; `plan.md` §Environments already hedges this ("only if they do not count against the one-site limit (verify)"). Resolution: test locally + the single site on its temporary URL before DNS cutover.

**T0.2 status:** plan ✔ · **location Singapore ✔** · DNS ✔ — **open** only until the Node.js application is created and mapped to `digiaura.digital` (that also unblocks T0.3 and T0.9).

## Deployment spike app (T0.9 — gates M1)

| Item | Value / status |
|---|---|
| Branch | **`spike/t0.9`** (commit `1c2ff93`), pushed to `origin`; **never merged into `main`** |
| Stack | Next **16.5.2** · React **19.3.1** · sharp **0.35.6** · `engines.node = "22.x"` · `output: "standalone"` · `images.unoptimized` |
| Hostinger settings | Build `npm run build` · Start `node .next/standalone/server.js` · Node **22.x** · root `/` · domain `digiaura.digital` |
| Evidence routes | `/api/health` (startup, pid, RAM, uptime) · `/api/ip` (`x-forwarded-for`) · `/api/env` (runtime env, `SPIKE_ENV_CHECK`) · `/api/sharp` · `/api/upload-url` + `/api/verify-upload` (5 MB direct-to-Storage then sharp) |

**Finding recorded in the spike build:** `output: "standalone"` does **not** copy
`.next/static` or `public` next to `server.js`, so the spike's build runs
`scripts/copy-static.mjs` after `next build`. Without that copy the standalone server
returns HTML with no CSS/JS — this is the concrete reason T8.2 lists a copy step for
the fallback path, and it must be applied on the primary GitHub-deploy path too.

**Local build is blocked on this workstation** (2026-12-16): the Windows Application
Control policy blocks `@next/swc-win32-x64-msvc`, so `next build` cannot run locally.
`tsc --noEmit` passes and the sharp probe works (`sharp=0.35.6`, `vips=8.18.8`).
Consequence: **the first real production build is Hostinger's** — budget a build
iteration or two and keep CI (T1.12) as the early-warning build.

**Temp storage bucket (spike only):** `spike-test` (private, 10 MB limit) was created
2026-12-16 so item (f) can be proven; the signed-upload round trip was verified from
the workstation (5 MiB `PUT` to the signed URL → `200`, object read back 5 242 880 B).
**Delete this bucket once T0.9 evidence is recorded** — production buckets come from
migration `0001`.

**Env vars for the spike app in hPanel** (set **before** the first build —
`NEXT_PUBLIC_*` are inlined at build time): `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`NEXT_PUBLIC_SITE_URL=https://digiaura.digital`, and the throwaway
`SPIKE_ENV_CHECK=dg-aura-t09-ok` (proves runtime env access; removed afterwards).

**T0.9 status:** spike app ready and pushed — **open** until the Hostinger build,
startup and checks (a)–(i) pass and are recorded here.

## Other services

| Task | Service | Status |
|---|---|---|
| T0.2 / T0.3 | Hostinger hosting (plan, DNS, Node.js app mapping, startup command, deployment directory) | Plan + DNS verified; Node.js app mapping pending (hPanel) |
| T0.4 | Resend (domain `digiaura.digital`, SPF/DKIM/DMARC, API key, SMTP credentials) | Pending |
| T0.5 | Cloudflare Turnstile (site key + secret) | Pending |
| T0.8 | Resend test sender / dev-mode sending | Pending |
| T0.9 | Deployment spike on Hostinger (**gates M1**) | Spike app ready on `spike/t0.9`; Hostinger build + checks pending |
| — | `CRON_SECRET`, `OTP_HMAC_SECRET`, `COOKIE_SECRET`, `EMAIL_DEV_MODE` | Pending (generate at implementation time; `EMAIL_DEV_MODE=true` locally only) |

## Production environment variables (Hostinger hPanel)

Set all variables from `.env.example` before the first build. `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` and
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` are build-time values. Do not reuse local dev flags
(`EMAIL_DEV_MODE`) in production.
