-- Buckets de imagem usados pelo app: "avatares" (retratos, arte da ficha,
-- imagens de token) e "mapas" (mapas das cenas). Leitura publica, envio so
-- para usuarios logados. Idempotente: pode rodar de novo sem quebrar nada.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatares', 'avatares', true, 8388608, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('mapas', 'mapas', true, 15728640, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "aq_images_public_read" on storage.objects;
create policy "aq_images_public_read"
  on storage.objects for select
  using (bucket_id in ('avatares', 'mapas'));

drop policy if exists "aq_images_auth_insert" on storage.objects;
create policy "aq_images_auth_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id in ('avatares', 'mapas'));

-- upsert precisa de update; so o dono do arquivo pode sobrescrever
drop policy if exists "aq_images_owner_update" on storage.objects;
create policy "aq_images_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id in ('avatares', 'mapas') and owner = auth.uid())
  with check (bucket_id in ('avatares', 'mapas') and owner = auth.uid());
