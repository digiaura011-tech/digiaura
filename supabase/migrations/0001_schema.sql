-- 0001_schema.sql — DG AURA schema (specs.md v1.5.1 §5, Appendix A §8)
-- Tables, constraints, indexes, category/product guards, products_public view
-- and the rate-limit helper. RLS policies live in 0002_rls.sql, storage buckets
-- in 0003_storage.sql and seed data in 0004_seed.sql.

-- ── Order number sequence (no app-level counter, no yearly reset) ────────────
create sequence if not exists public.order_no_seq;

-- ── Profiles ────────────────────────────────────────────────────────────────
create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  full_name  text,
  phone      text,
  created_at timestamptz default now()
);

-- ── Categories: two fixed roots + admin-managed subcategories (max depth 2) ─
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references public.categories(id) on delete restrict,
  name        text not null,
  slug        text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text,
  sort_order  int not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now(),
  constraint categories_not_own_parent check (parent_id is null or parent_id <> id),
  constraint categories_roots_stay_active check (parent_id is not null or is_active)
);

create unique index categories_parent_name_uniq
  on public.categories (parent_id, name)
  where parent_id is not null;

create index categories_parent_sort_idx
  on public.categories (parent_id, sort_order);

-- 8a. Depth limit (root -> subcategory) + immutable roots (FR-6.8)
create or replace function public.categories_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  parent_parent uuid;
begin
  if tg_op = 'DELETE' then
    if old.parent_id is null then
      raise exception 'root categories cannot be deleted';
    end if;
    return old;
  end if;

  -- A root category can never become a subcategory (no re-parenting).
  if tg_op = 'UPDATE' and old.parent_id is null and new.parent_id is not null then
    raise exception 'root categories are fixed in v1 (cannot be re-parented)';
  end if;

  if new.parent_id is null then
    if tg_op = 'UPDATE' and old.parent_id is not null then
      raise exception 'a subcategory cannot be promoted to a root';
    end if;
    if tg_op = 'UPDATE' and (new.name <> old.name or new.slug <> old.slug) then
      raise exception 'root categories are fixed in v1 (name and slug are not editable)';
    end if;
    return new;
  end if;

  select c.parent_id into parent_parent
    from public.categories c
   where c.id = new.parent_id;
  if not found then
    raise exception 'parent category % does not exist', new.parent_id;
  end if;
  if parent_parent is not null then
    raise exception 'maximum category depth is 2 (root -> subcategory)';
  end if;

  return new;
end;
$$;

create trigger categories_guard_trg
  before insert or update or delete on public.categories
  for each row execute function public.categories_guard();

-- ── Products (v1.5 catalog model) ───────────────────────────────────────────
create table public.products (
  id                  uuid primary key default gen_random_uuid(),
  category_id         uuid not null references public.categories(id) on delete restrict,
  title               text not null,
  slug                text not null unique,
  tagline             text,
  description         text,
  price_usd           numeric(10,2) not null check (price_usd >= 0),
  compare_at_price_usd numeric(10,2)
                      check (compare_at_price_usd is null or compare_at_price_usd > price_usd),
  is_featured_offer   boolean not null default false,
  cover_image_path    text,
  file_path           text,
  file_name           text,
  file_size_bytes     bigint check (file_size_bytes <= 52428800),
  status              text not null default 'draft'
                      check (status in ('draft','published','archived')),
  sort_order          int not null default 0,
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);

create index products_listing_idx
  on public.products (category_id, status, created_at desc, id);

create index products_status_created_idx
  on public.products (status, created_at desc)
  where status = 'published';

-- FR-2.2: at most one published featured offer.
create unique index products_one_featured_offer
  on public.products (is_featured_offer)
  where is_featured_offer and status = 'published';

-- 8b. A product may only reference a subcategory, never a root (FR-6.8)
create or replace function public.products_category_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  is_root boolean;
begin
  select (c.parent_id is null) into is_root
    from public.categories c
   where c.id = new.category_id;
  if not found then
    raise exception 'category % does not exist', new.category_id;
  end if;
  if is_root then
    raise exception 'products must belong to a subcategory, not a root category';
  end if;
  return new;
end;
$$;

create trigger products_category_guard_trg
  before insert or update of category_id on public.products
  for each row execute function public.products_category_guard();

-- ── Payment methods ─────────────────────────────────────────────────────────
create table public.payment_methods (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  instructions text not null,
  logo_path    text,
  sort_order   int not null default 0,
  active       boolean not null default true,
  created_at   timestamptz default now()
);

-- ── Orders ──────────────────────────────────────────────────────────────────
create table public.orders (
  id                      uuid primary key default gen_random_uuid(),
  order_no                text not null unique
                          default 'DGA-' || to_char(now(), 'YYYY') || '-'
                                  || lpad(nextval('public.order_no_seq')::text, 5, '0'),
  user_id                 uuid not null references public.profiles(id),
  product_id              uuid not null references public.products(id),
  product_title           text not null,
  payment_method_id       uuid references public.payment_methods(id),
  payment_method_name     text,
  amount_usd              numeric(10,2) not null,
  full_name               text not null,
  email                   text not null,
  phone                   text not null,
  transaction_id          text,
  screenshot_path         text,
  status                  text not null default 'awaiting_payment'
                          check (status in ('awaiting_payment','pending','approved','rejected')),
  rejection_reason        text,
  admin_notes             text,
  reviewed_by             text,
  reviewed_at             timestamptz,
  download_token_hash     text,
  delivery_email_sent_at  timestamptz,
  delivery_email_error    text,
  last_downloaded_at      timestamptz,
  download_count          int not null default 0,
  created_at              timestamptz default now(),
  updated_at              timestamptz default now()
);

create index orders_user_idx on public.orders (user_id);
create index orders_status_created_idx on public.orders (status, created_at);

-- S6 duplicate-proof control: a transaction ID can be used once per method
-- while pending/approved (rejected orders do not block a resubmission).
create unique index orders_one_txn
  on public.orders (payment_method_id, transaction_id)
  where status in ('pending','approved') and transaction_id is not null;

-- ── Rate limits (DB-backed atomic counters for security-critical paths) ─────
create table public.rate_limits (
  bucket       text not null check (char_length(bucket) between 1 and 200),
  window_start timestamptz not null,
  count        int not null default 0 check (count >= 0),
  primary key (bucket, window_start)
);

create or replace function public.rate_limit_hit(
  p_bucket text,
  p_window_seconds int,
  p_limit int
)
returns table (allowed boolean, remaining int, reset_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window_start timestamptz;
  v_count int;
begin
  if p_bucket is null or char_length(p_bucket) = 0 or char_length(p_bucket) > 200 then
    raise exception 'invalid rate limit bucket';
  end if;
  if p_window_seconds is null or p_window_seconds <= 0 then
    raise exception 'invalid rate limit window';
  end if;
  if p_limit is null or p_limit <= 0 then
    raise exception 'invalid rate limit';
  end if;

  v_window_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limits as rl (bucket, window_start, count)
  values (p_bucket, v_window_start, 1)
  on conflict (bucket, window_start)
  do update set count = rl.count + 1
  returning rl.count into v_count;

  return query
    select v_count <= p_limit,
           greatest(p_limit - v_count, 0),
           v_window_start + make_interval(secs => p_window_seconds);
end;
$$;

-- ── Public read model (security_invoker keeps caller RLS in force) ──────────
-- 8c. One query gives product + subcategory + root category; visible only
-- when published AND its subcategory is active.
create view public.products_public
with (security_invoker = true) as
select
  p.id,
  p.title,
  p.slug,
  p.tagline,
  p.description,
  p.price_usd,
  p.compare_at_price_usd,
  p.cover_image_path,
  p.is_featured_offer,
  p.status,
  p.created_at,
  sub.id   as subcategory_id,
  sub.name as subcategory_name,
  sub.slug as subcategory_slug,
  root.id   as root_category_id,
  root.name as root_category_name,
  root.slug as root_category_slug
from public.products p
join public.categories sub  on sub.id  = p.category_id
join public.categories root on root.id = sub.parent_id
where p.status = 'published'
  and sub.is_active;

grant select on public.products_public to anon, authenticated, service_role;
