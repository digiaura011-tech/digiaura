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
| API keys | Set in `.env.local` only — anon (JWT) for `NEXT_PUBLIC_SUPABASE_ANON_KEY`, service_role (JWT) for `SUPABASE_SERVICE_ROLE_KEY` |
| Plan tier | **Not yet verified** — confirm Free plan in the Supabase dashboard |
| Schema | No migrations applied yet; `public.products` not found (expected before M1) |

**Connectivity checks run 2026-12-16 (from the local machine):**

- `auth/v1/health` → 200 · `auth/v1/settings` (publishable key) → 200
- `rest/v1/products?select=id&limit=1` with anon key → 404 `PGRST205` (auth accepted, table not migrated yet)
- `auth/v1/admin/users` with service_role key → 200; with anon key → 403 (correct denial)
- `storage/v1/bucket` with service_role key → 200
- **Key note:** the new-format `sb_publishable_…` key works on Auth/REST, but the supplied `sb_secret_…` key returned **401** on REST and Auth admin, so the verified legacy JWT pair is used in `.env.local`.

**T0.1 status:** keys verified working; **task left open** until the Free-plan tier is confirmed.

## Other services

| Task | Service | Status |
|---|---|---|
| T0.2 / T0.3 | Hostinger hosting (plan, DNS, Node.js app mapping, startup command, deployment directory) | Pending — already purchased; verify only |
| T0.4 | Resend (domain `digiaura.digital`, SPF/DKIM/DMARC, API key, SMTP credentials) | Pending |
| T0.5 | Cloudflare Turnstile (site key + secret) | Pending |
| T0.8 | Resend test sender / dev-mode sending | Pending |
| T0.9 | Deployment spike on Hostinger (**gates M1**) | Pending |
| — | `CRON_SECRET`, `OTP_HMAC_SECRET`, `COOKIE_SECRET`, `EMAIL_DEV_MODE` | Pending (generate at implementation time; `EMAIL_DEV_MODE=true` locally only) |

## Production environment variables (Hostinger hPanel)

Set all variables from `.env.example` before the first build. `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL` and
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` are build-time values. Do not reuse local dev flags
(`EMAIL_DEV_MODE`) in production.
