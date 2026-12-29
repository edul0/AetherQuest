-- Trilha da mesa: o mestre envia musicas e todos na sala ouvem a mesma.
--   salas.trilha: lista de musicas e o que esta tocando (so o mestre altera,
--   pela regra de update de salas; os membros recebem pelo tempo real)
--   bucket privado "trilhas": pasta = id da sala; membro ouve, mestre envia e apaga
-- Usa as funcoes aq_room_master/aq_room_member da migracao 20261230. Idempotente.
do $$
begin
  if to_regprocedure('public.aq_room_master(text)') is null then
    raise exception 'Rode antes o arquivo aetherquest_correcao_regras.sql. Nada foi alterado.';
  end if;
end $$;

alter table public.salas add column if not exists trilha jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trilhas', 'trilhas', false, 20971520,
  array['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/webm'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists aq_trilhas_ouvir on storage.objects;
create policy aq_trilhas_ouvir on storage.objects for select to authenticated
  using (bucket_id = 'trilhas' and public.aq_room_member((storage.foldername(name))[1]));

drop policy if exists aq_trilhas_enviar on storage.objects;
create policy aq_trilhas_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'trilhas' and public.aq_room_master((storage.foldername(name))[1]));

drop policy if exists aq_trilhas_apagar on storage.objects;
create policy aq_trilhas_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'trilhas' and public.aq_room_master((storage.foldername(name))[1]));

select 'Tudo certo: trilha da mesa pronta.' as resultado;
