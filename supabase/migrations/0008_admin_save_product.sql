-- 0008_admin_save_product.sql — atomic admin product save (FR-2.2 / FR-6.5)
--
-- The featured-offer swap (demote the previous published offer + promote the
-- new one) and the product row write must happen in ONE transaction:
--  * the partial unique index `products_one_featured_offer` rejects a second
--    published featured offer, and
--  * a crash between two app-level statements must never leave the store
--    with zero featured offers or two (specs.md FR-2.2 "in the same
--    transaction", AC-16).
--
-- All ordinary constraints and triggers still apply inside the function
-- (products_category_guard rejects root categories, CHECK constraints reject
-- status/price/compare-at, the slug unique index rejects duplicates).
-- The app pre-validates everything and only calls this to commit.

create or replace function public.admin_save_product(
  p_id                   uuid,       -- existing id, or a pre-generated uuid for a new row
  p_category_id          uuid,
  p_title                text,
  p_slug                 text,
  p_tagline              text,
  p_description          text,
  p_price_usd            numeric,
  p_compare_at_price_usd numeric,
  p_is_featured_offer    boolean,
  p_status               text,
  p_cover_image_path     text,
  p_file_path            text,
  p_file_name            text,
  p_file_size_bytes      bigint,
  p_sort_order           int
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  -- FR-2.2: demote every other featured offer first — same transaction as
  -- the write below, so readers never see two published offers (the unique
  -- index would reject that anyway) or a half-applied swap.
  if p_is_featured_offer and p_status = 'published' then
    update public.products
       set is_featured_offer = false,
           updated_at = now()
     where is_featured_offer
       and id <> v_id;
  end if;

  if p_id is not null
     and exists (select 1 from public.products where id = p_id) then
    update public.products
       set category_id          = p_category_id,
           title                = p_title,
           slug                 = p_slug,
           tagline              = p_tagline,
           description          = p_description,
           price_usd            = p_price_usd,
           compare_at_price_usd = p_compare_at_price_usd,
           is_featured_offer    = p_is_featured_offer,
           cover_image_path     = p_cover_image_path,
           file_path            = p_file_path,
           file_name            = p_file_name,
           file_size_bytes      = p_file_size_bytes,
           status               = p_status,
           sort_order           = p_sort_order,
           updated_at           = now()
     where id = p_id;
    if not found then
      raise exception 'product % does not exist', p_id;
    end if;
  else
    insert into public.products (
      id, category_id, title, slug, tagline, description,
      price_usd, compare_at_price_usd, is_featured_offer,
      cover_image_path, file_path, file_name, file_size_bytes,
      status, sort_order
    ) values (
      v_id, p_category_id, p_title, p_slug, p_tagline, p_description,
      p_price_usd, p_compare_at_price_usd, p_is_featured_offer,
      p_cover_image_path, p_file_path, p_file_name, p_file_size_bytes,
      p_status, p_sort_order
    );
  end if;

  return v_id;
end;
$$;

-- Service-role only (pattern of 0006): never reachable from anon/authenticated.
revoke all on function public.admin_save_product(uuid, uuid, text, text, text, text, numeric, numeric, boolean, text, text, text, text, bigint, int) from public, anon, authenticated;
grant execute on function public.admin_save_product(uuid, uuid, text, text, text, text, numeric, numeric, boolean, text, text, text, text, bigint, int) to service_role;
