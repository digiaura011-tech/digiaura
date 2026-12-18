-- 0007_download_token_expiry.sql
-- M5 account & downloads (specs.md FR-9, plan.md M5, task.md T5.4).
-- `download_token_hash` and `download_count` already exist (0001); FR-9 adds a
-- 90-day token lifetime on top of the 50-download cap, so the token needs its
-- own expiry column. Revocation stays "clear the hash" (FR-9.3) — expiry is
-- only ever set together with the hash by the service role.

-- ── 1. Token expiry (null = no live token) ──────────────────────────────────
alter table public.orders
  add column download_token_expires_at timestamptz;

comment on column public.orders.download_token_expires_at is
  'Expiry of the raw download token whose SHA-256 hash is in download_token_hash '
  '(90 days, FR-9.1). Cleared together with the hash on revocation.';

-- ── 2. Admin/approval lookup: approved orders still carrying a live token ────
-- (hourly retry + admin "resend delivery email" both filter on status and
-- delivery_email_sent_at; this keeps token audits cheap.)
create index orders_download_token_idx
  on public.orders (download_token_expires_at)
  where download_token_hash is not null;
