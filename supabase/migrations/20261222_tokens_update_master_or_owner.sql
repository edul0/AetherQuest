-- Tokens: so o mestre da sala ou o dono da ficha ligada ao token podem alterar.
-- A regra antiga (tokens_update_room_participant) deixava qualquer membro da
-- sala mover monstros, mudar condicoes e revelar tokens ocultos.
-- Idempotente: pode rodar de novo.

drop policy if exists tokens_update_room_participant on public.tokens;
drop policy if exists tokens_update_room_master_or_ficha_owner on public.tokens;
drop policy if exists tokens_update_master_or_owner on public.tokens;

create policy tokens_update_master_or_owner
on public.tokens
for update
to authenticated
using (
  exists (
    select 1 from public.salas s
    where s.id::text = tokens.sala::text
      and s.user_id = (select auth.uid())
  )
  -- tokens antigos sem a coluna sala preenchida: mestre pela cena
  or exists (
    select 1 from public.cenas c
    join public.salas s on s.id::text = c.sala_id::text
    where c.id::text = tokens.cena_id::text
      and s.user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.fichas f
    where f.id::text = tokens.ficha_id::text
      and f.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.salas s
    where s.id::text = tokens.sala::text
      and s.user_id = (select auth.uid())
  )
  -- tokens antigos sem a coluna sala preenchida: mestre pela cena
  or exists (
    select 1 from public.cenas c
    join public.salas s on s.id::text = c.sala_id::text
    where c.id::text = tokens.cena_id::text
      and s.user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.fichas f
    where f.id::text = tokens.ficha_id::text
      and f.user_id = (select auth.uid())
  )
);
