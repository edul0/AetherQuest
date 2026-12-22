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
  or (
    tokens.sala is null
    and exists (
      select 1 from public.cenas c
      join public.salas s on s.id::text = c.sala_id::text
      where c.id::text = tokens.cena_id::text
        and s.user_id = (select auth.uid())
    )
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
  or (
    tokens.sala is null
    and exists (
      select 1 from public.cenas c
      join public.salas s on s.id::text = c.sala_id::text
      where c.id::text = tokens.cena_id::text
        and s.user_id = (select auth.uid())
    )
  )
  or exists (
    select 1 from public.fichas f
    where f.id::text = tokens.ficha_id::text
      and f.user_id = (select auth.uid())
  )
);

-- O dono da ficha pode mover o proprio token e marcar acoes/condicoes, mas os
-- campos de mestre ficam com o mestre: ficha, sala, cena, visibilidade,
-- camada, iniciativa e vida maxima do token.
create or replace function public.tokens_guard_ficha_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_master boolean;
begin
  select exists (
    select 1 from public.salas s
    where s.id::text = old.sala::text and s.user_id = auth.uid()
  ) or (
    old.sala is null and exists (
      select 1 from public.cenas c
      join public.salas s on s.id::text = c.sala_id::text
      where c.id::text = old.cena_id::text and s.user_id = auth.uid()
    )
  ) into is_master;

  if not is_master and (
    new.ficha_id is distinct from old.ficha_id
    or new.sala::text is distinct from old.sala::text
    or new.cena_id::text is distinct from old.cena_id::text
    or new.visible_to_players is distinct from old.visible_to_players
    or new.layer is distinct from old.layer
    or new.initiative is distinct from old.initiative
    or new.max_hp is distinct from old.max_hp
  ) then
    raise exception 'So o mestre da sala pode mudar a ficha, a cena, a visibilidade, a camada ou a iniciativa de um token';
  end if;

  -- mover de sala/cena: o destino tambem precisa ser do mestre (vale para o mestre)
  if new.sala::text is distinct from old.sala::text or new.cena_id::text is distinct from old.cena_id::text then
    if new.sala is not null and not exists (
      select 1 from public.salas s where s.id::text = new.sala::text and s.user_id = auth.uid()
    ) then
      raise exception 'A sala de destino nao pertence a este mestre';
    end if;
    if new.cena_id is not null and not exists (
      select 1 from public.cenas c
      join public.salas s on s.id::text = c.sala_id::text
      where c.id::text = new.cena_id::text
        and s.user_id = auth.uid()
        and (new.sala is null or c.sala_id::text = new.sala::text)
    ) then
      raise exception 'A cena de destino nao pertence a este mestre';
    end if;
    if new.sala is null and new.cena_id is null then
      raise exception 'O token precisa de uma sala ou cena';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tokens_guard_ficha_link on public.tokens;
create trigger tokens_guard_ficha_link
before update on public.tokens
for each row execute function public.tokens_guard_ficha_link();

-- Criar token: so o mestre. No app o jogador nunca cria token; o dele entra
-- quando o mestre aceita a ficha. A regra antiga deixava qualquer membro criar.
drop policy if exists tokens_insert_room_participant on public.tokens;
drop policy if exists tokens_insert_room_master on public.tokens;

create policy tokens_insert_room_master
on public.tokens
for insert
to authenticated
with check (
  exists (
    select 1 from public.salas s
    where s.id::text = tokens.sala::text
      and s.user_id = (select auth.uid())
  )
  and (
    tokens.cena_id is null
    or exists (
      select 1 from public.cenas c
      where c.id::text = tokens.cena_id::text
        and c.sala_id::text = tokens.sala::text
    )
  )
);

-- Ligar token a ficha: algumas regras de fichas dao ao mestre acesso a toda
-- ficha ligada a um token da sala dele. Entao so vale ligar uma ficha que e de
-- quem liga, que ja esta nesta sala ou cujo dono e membro desta sala.
create or replace function public.tokens_guard_ficha_target()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  room text;
begin
  if new.ficha_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.ficha_id is not distinct from old.ficha_id then
    return new;
  end if;

  room := coalesce(
    new.sala::text,
    (select c.sala_id::text from public.cenas c where c.id::text = new.cena_id::text)
  );

  if not exists (
    select 1 from public.fichas f
    where f.id::text = new.ficha_id::text
      and (
        f.user_id = auth.uid()
        or (room is not null and f.sala_id::text = room)
        or (room is not null and exists (
          select 1 from public.sala_membros sm
          where sm.sala_id::text = room and sm.user_id = f.user_id
        ))
      )
  ) then
    raise exception 'Esta ficha nao pertence a esta sala nem a um membro dela';
  end if;
  return new;
end;
$$;

drop trigger if exists tokens_guard_ficha_target on public.tokens;
create trigger tokens_guard_ficha_target
before insert or update on public.tokens
for each row execute function public.tokens_guard_ficha_target();

-- Excluir ficha: so o dono. A regra antiga deixava o mestre apagar qualquer
-- ficha ligada a um token da sala dele.
drop policy if exists fichas_delete_owner_or_room_master on public.fichas;
drop policy if exists fichas_delete_owner on public.fichas;
create policy fichas_delete_owner
on public.fichas
for delete
to authenticated
using (user_id = (select auth.uid()));
