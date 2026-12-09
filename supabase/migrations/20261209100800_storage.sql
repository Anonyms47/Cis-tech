-- =====================================================================
-- CIS-TECH · 0009 · Stockage des médias (Supabase Storage)
-- Bucket public en lecture (images produits), écriture réservée à l'équipe
-- (media.manage). Types MIME et taille limités au niveau du bucket : les
-- fichiers sont en plus revalidés côté serveur avant téléversement.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-media',
  'product-media',
  true,
  5242880, -- 5 Mio
  array['image/avif', 'image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy product_media_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-media' and (select private.has_permission('media.manage')));
create policy product_media_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'product-media' and (select private.has_permission('media.manage')))
  with check (bucket_id = 'product-media' and (select private.has_permission('media.manage')));
create policy product_media_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-media' and (select private.has_permission('media.manage')));
-- Lecture : le bucket est public (URL publiques) ; aucune politique SELECT n'est
-- nécessaire pour servir les fichiers, et le listing via l'API reste interdit.
