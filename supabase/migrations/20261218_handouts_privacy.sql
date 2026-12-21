-- Arquivos da mesa (handouts) e pecas do mapa (map_items): o jogador so ve o
-- que o mestre mostrou, e so nas mesas de que participa.
--
-- Antes, a leitura liberava (a) qualquer usuario logado quando o item estava
-- visivel, de qualquer mesa, e (b) qualquer membro da mesa mesmo quando o
-- mestre tinha escondido. Agora: o dono da mesa ve tudo; o membro ve so o que
-- esta visivel. Idempotente.

drop policy if exists handouts_session_read on public.handouts;
create policy handouts_session_read
on public.handouts
for select
to authenticated
using (
  exists (select 1 from public.salas s where s.id = handouts.sala_id and s.user_id = (select auth.uid()))
  or (
    handouts.visible_to_players is true
    and exists (select 1 from public.sala_membros sm where sm.sala_id = handouts.sala_id and sm.user_id = (select auth.uid()))
  )
);

-- Pecas do mapa ligadas a um arquivo seguem a visibilidade do proprio arquivo:
-- as duas colunas nao conseguem divergir para o jogador.
drop policy if exists map_items_session_read on public.map_items;
create policy map_items_session_read
on public.map_items
for select
to authenticated
using (
  exists (select 1 from public.salas s where s.id = map_items.sala_id and s.user_id = (select auth.uid()))
  or (
    map_items.visible_to_players is true
    and exists (select 1 from public.sala_membros sm where sm.sala_id = map_items.sala_id and sm.user_id = (select auth.uid()))
    and (
      map_items.tipo <> 'handout'
      or exists (
        select 1 from public.handouts h
        where h.id::text = map_items.payload ->> 'handout_id'
          and h.visible_to_players is true
      )
    )
  )
);

create index if not exists map_items_handout_idx on public.map_items ((payload ->> 'handout_id'));

-- Imagens dos arquivos: bucket PRIVADO. O caminho e "<sala_id>/<arquivo>" e o
-- arquivo guarda "arquivos:<caminho>". O app pede um link assinado (temporario);
-- o Storage so o entrega para o dono da mesa ou, com o arquivo visivel, para um
-- membro. Esconder o arquivo corta o acesso a imagem tambem.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('arquivos', 'arquivos', false, 15728640, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "aq_arquivos_read" on storage.objects;
create policy "aq_arquivos_read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'arquivos'
    and (
      (storage.foldername(name))[1] in (select s.id::text from public.salas s where s.user_id = (select auth.uid()))
      or exists (
        select 1
        from public.handouts h
        join public.sala_membros sm on sm.sala_id = h.sala_id and sm.user_id = (select auth.uid())
        where h.visible_to_players is true
          -- a imagem precisa estar na pasta da propria mesa do arquivo (nada de apontar para outra mesa)
          and (storage.foldername(storage.objects.name))[1] = h.sala_id::text
          and (h.image_url = 'arquivos:' || storage.objects.name or h.image_back_url = 'arquivos:' || storage.objects.name)
      )
    )
  );

drop policy if exists "aq_arquivos_owner_insert" on storage.objects;
create policy "aq_arquivos_owner_insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'arquivos'
    and (storage.foldername(name))[1] in (select s.id::text from public.salas s where s.user_id = (select auth.uid()))
  );

drop policy if exists "aq_arquivos_owner_delete" on storage.objects;
create policy "aq_arquivos_owner_delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'arquivos'
    and (storage.foldername(name))[1] in (select s.id::text from public.salas s where s.user_id = (select auth.uid()))
  );
