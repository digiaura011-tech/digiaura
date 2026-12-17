-- 0005_products_public_sort_order.sql — expose products.sort_order on the
-- public read model so listing sorts can use it as the stable tiebreaker
-- documented in specs.md FR-1.6 ("products.sort_order is only a tiebreaker,
-- then created_at desc, then id"). Appended at the end of the view so
-- CREATE OR REPLACE VIEW is valid (existing column order unchanged).

create or replace view public.products_public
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
  sub.id     as subcategory_id,
  sub.name   as subcategory_name,
  sub.slug   as subcategory_slug,
  root.id    as root_category_id,
  root.name  as root_category_name,
  root.slug  as root_category_slug,
  p.sort_order
from public.products p
join public.categories sub  on sub.id  = p.category_id
join public.categories root on root.id = sub.parent_id
where p.status = 'published'
  and sub.is_active;

grant select on public.products_public to anon, authenticated, service_role;
