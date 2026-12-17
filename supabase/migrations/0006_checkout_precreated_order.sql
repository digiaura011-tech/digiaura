-- 0006_checkout_precreated_order.sql
-- Checkout errata (specs.md v1.6, plan.md v1.6, task.md v1.11; FR-4.1/4.4/4.5/4.6).
-- No requirement change: FR-4 pre-creates an awaiting_payment order at checkout
-- open, before the customer has an account or has filled Section C.

-- ── 1. Pre-created awaiting_payment orders ──────────────────────────────────
alter table public.orders
  alter column user_id drop not null,
  alter column full_name drop not null,
  alter column email drop not null,
  alter column phone drop not null;

-- Restored on submission: every non-awaiting order carries its customer + account.
alter table public.orders
  add constraint orders_submitted_required check (
    status = 'awaiting_payment'
    or (
      user_id is not null
      and full_name is not null
      and email is not null
      and phone is not null
    )
  );

-- ── 2. E3/E4 retry counter (hourly job stops at 3 and leaves the order flagged) ─
alter table public.orders
  add column delivery_email_attempts int not null default 0
  check (delivery_email_attempts >= 0);

-- ── 3. Service-role-only helper RPCs used by checkout ───────────────────────

-- 3a. FR-4.5 admin-email checkout block: true when the email (case-insensitive)
--     belongs to an auth user whose app_metadata.role is 'admin'.
create or replace function public.admin_email_blocked(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
      from auth.users u
     where lower(u.email) = lower(coalesce(p_email, ''))
       and u.raw_app_meta_data ->> 'role' = 'admin'
  );
$$;

-- 3b. Existing-account lookup by email for silent OTP sign-in (FR-4.5).
--     Never exposed to anon/authenticated clients.
create or replace function public.auth_user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id
    from auth.users u
   where lower(u.email) = lower(coalesce(p_email, ''))
   order by u.created_at asc
   limit 1;
$$;

-- 3c. FR-4.6 atomic increment-and-check of the 5 OTP verification attempts:
--     increments only while attempts < 5 and returns the post-increment row for
--     the constant-time HMAC comparison in lib/otp.ts.
create or replace function public.otp_claim_attempt(p_order_id uuid, p_email text)
returns table (attempts int, code_hash text, expires_at timestamptz)
language sql
security definer
set search_path = public
as $$
  update public.otp_codes o
     set attempts = o.attempts + 1,
         updated_at = now()
   where o.order_id = p_order_id
     and lower(o.email) = lower(coalesce(p_email, ''))
     and o.attempts < 5
  returning o.attempts as attempts, o.code_hash as code_hash, o.expires_at as expires_at;
$$;

revoke all on function public.admin_email_blocked(text) from public, anon, authenticated;
revoke all on function public.auth_user_id_by_email(text) from public, anon, authenticated;
revoke all on function public.otp_claim_attempt(uuid, text) from public, anon, authenticated;

grant execute on function public.admin_email_blocked(text) to service_role;
grant execute on function public.auth_user_id_by_email(text) to service_role;
grant execute on function public.otp_claim_attempt(uuid, text) to service_role;
