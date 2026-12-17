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
  )
);

create index if not exists map_items_handout_idx on public.map_items ((payload ->> 'handout_id'));
