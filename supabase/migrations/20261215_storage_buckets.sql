-- Buckets de imagem usados pelo app: "avatares" (retratos, arte da ficha,
-- imagens de token) e "mapas" (mapas das cenas). Leitura publica pela URL,
-- envio so para usuarios logados. Idempotente: pode rodar de novo sem quebrar nada.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatares', 'avatares', true, 8388608, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('mapas', 'mapas', true, 15728640, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Buckets publicos ja entregam cada arquivo pela URL publica, sem policy.
-- SELECT fica restrito ao dono: impede listar os arquivos de todo mundo e
-- ainda permite o upsert (que precisa ler o proprio arquivo).
drop policy if exists "aq_images_public_read" on storage.objects;
drop policy if exists "aq_images_owner_read" on storage.objects;
create policy "aq_images_owner_read"
  on storage.objects for select to authenticated
  using (bucket_id in ('avatares', 'mapas') and owner = auth.uid());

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
