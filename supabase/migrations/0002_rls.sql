-- 0002_rls.sql — profiles signup trigger, otp_codes table, RLS policies and
-- least-privilege grants (specs.md Appendix A §1–2, §8c; plan.md T1.5).
-- Migrations 0001–0004 are applied in order on a fresh database.

-- ── 1. Profiles auto-created on signup (S4) ─────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── 2. OTP codes (custom HMAC-keyed OTP, M3) — no client policies ───────────
create table public.otp_codes (
  id         uuid primary key default gen_random_uuid(),
  email      text not null,
  order_id   uuid not null unique references public.orders(id) on delete cascade,
  code_hash  text not null,
  attempts   int not null default 0 check (attempts >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index otp_codes_email_created_idx on public.otp_codes (email, created_at desc);
create index otp_codes_expires_idx on public.otp_codes (expires_at);

-- ── 3. Table RLS (M2: orders are service-role write-only for clients) ───────
alter table public.profiles        enable row level security;
alter table public.products        enable row level security;
alter table public.categories      enable row level security;
alter table public.payment_methods enable row level security;
alter table public.orders          enable row level security;
alter table public.otp_codes       enable row level security;
alter table public.rate_limits     enable row level security;

-- profiles: own row only (no insert/delete policies — trigger/service role only)
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- orders: SELECT own rows ONLY. No INSERT/UPDATE/DELETE policies at all;
-- all writes happen with the service role, which bypasses RLS.
drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders
  for select using (auth.uid() = user_id);

-- products: public read of published rows in ACTIVE subcategories only (v1.5).
-- No write policies — service role only.
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select using (
    status = 'published'
    and exists (
      select 1 from public.categories c
       where c.id = products.category_id and c.is_active
    )
  );

-- categories: public read of the whole tree (storefront metadata for filters
-- and product joins). Inactive rows are filtered by the query layer, not hidden
-- here, so product -> category joins never lose their category (FR-6.8).
drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select using (true);

-- payment_methods: public read of active rows only
drop policy if exists payment_methods_public_read on public.payment_methods;
create policy payment_methods_public_read on public.payment_methods
  for select using (active = true);

-- otp_codes and rate_limits: RLS enabled, NO client policies (service role only).

-- ── 4. Least-privilege grants (defense in depth on top of RLS) ──────────────
revoke all privileges on
  public.profiles,
  public.products,
  public.categories,
  public.payment_methods,
  public.orders,
  public.otp_codes,
  public.rate_limits
from public, anon, authenticated;

grant select on public.categories, public.products, public.payment_methods
  to anon, authenticated;

grant select on public.orders, public.profiles
  to authenticated;

-- Customers may only edit their own display name / phone (RLS restricts rows).
grant update (full_name, phone) on public.profiles
  to authenticated;

-- Service role (server-only secret key) performs all writes.
grant select, insert, update, delete on
  public.profiles,
  public.products,
  public.categories,
  public.payment_methods,
  public.orders,
  public.otp_codes,
  public.rate_limits
to service_role;

revoke all on sequence public.order_no_seq from public, anon, authenticated;
grant usage, select on sequence public.order_no_seq to service_role;

-- Trigger functions are not client RPC endpoints.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.categories_guard() from public, anon, authenticated;
revoke all on function public.products_category_guard() from public, anon, authenticated;

-- Atomic rate-limit RPC: service role only.
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
