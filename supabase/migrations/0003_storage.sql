-- 0003_storage.sql — storage buckets + policies (specs.md Appendix A §3, FR-8.4)
-- Bucket-level limits make the 5 MB proof cap and 50 MB product-file cap
-- server-side guarantees enforced by Supabase Storage on every upload.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('payment-proofs', 'payment-proofs', false, 5242880,  array['image/jpeg','image/png','image/webp']),
  ('products',       'products',       false, 52428800, null),
  ('product-images', 'product-images', true,  null,     null),
  ('payment-logos',  'payment-logos',  true,  null,     null)
on conflict (id) do nothing;

-- Supabase enables RLS on storage.objects by default; enable it only if a
-- non-Supabase database is missing it (avoids needing ownership when enabled).
do $$
begin
  if not coalesce((
    select c.relrowsecurity
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'storage' and c.relname = 'objects'
  ), false) then
    execute 'alter table storage.objects enable row level security';
  end if;
end
$$;

-- Private buckets (payment-proofs, products): NO client policies exist.
-- All access goes through service-role signed URLs.

-- Public buckets: read for everyone; no client insert/update/delete policies
-- exist on ANY bucket (uploads use service-role-minted signed upload URLs).
drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read on storage.objects
  for select using (bucket_id = 'product-images');

drop policy if exists payment_logos_public_read on storage.objects;
create policy payment_logos_public_read on storage.objects
  for select using (bucket_id = 'payment-logos');
