-- Idempotente: pode rodar de novo (inclusive sobre a versao anterior).
-- Estado do combate da mesa (rodada e vez de quem). Antes ia so pelo canal
-- de broadcast, que nao identifica quem envia: qualquer participante podia
-- forjar o estado ou encerrar a vez dos outros. Agora:
--   * so o dono da sala (mestre) escreve;
--   * participantes da sala leem (e recebem mudancas pelo realtime);
--   * o jogador encerra a propria vez pela funcao request_turn_end, que
--     confere se ele e membro da sala e o dono gravado pelo mestre para a vez.

create table if not exists public.combat_states (
  sala_id uuid primary key references public.salas(id) on delete cascade,
  active boolean not null default false,
  round integer not null default 1 check (round between 1 and 999),
  turn_token_id text,
  -- dono da ficha do token da vez, gravado pelo mestre ao passar a vez.
  -- A funcao request_turn_end confere este campo (e nao tokens.ficha_id,
  -- que participantes podem conseguir alterar).
  turn_owner_id uuid,
  end_request_token_id text,
  end_request_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.combat_states add column if not exists turn_owner_id uuid;

alter table public.combat_states enable row level security;

drop policy if exists combat_states_select_participant on public.combat_states;
create policy combat_states_select_participant
on public.combat_states
for select
to authenticated
using (
  exists (
    select 1 from public.salas s
    where s.id = combat_states.sala_id
      and (
        s.user_id = (select auth.uid())
        or exists (
          select 1 from public.sala_membros sm
          where sm.sala_id = s.id and sm.user_id = (select auth.uid())
        )
      )
  )
);

drop policy if exists combat_states_write_master on public.combat_states;
create policy combat_states_write_master
on public.combat_states
for all
to authenticated
using (exists (select 1 from public.salas s where s.id = combat_states.sala_id and s.user_id = (select auth.uid())))
with check (exists (select 1 from public.salas s where s.id = combat_states.sala_id and s.user_id = (select auth.uid())));

-- jogador pede o fim da propria vez; o banco confere a posse da ficha
create or replace function public.request_turn_end(p_sala uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
  v_owner uuid;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta';
  end if;

  if not exists (
    select 1 from public.sala_membros sm
    where sm.sala_id = p_sala and sm.user_id = auth.uid()
  ) then
    raise exception 'Voce nao participa desta sala';
  end if;

  select turn_token_id, turn_owner_id into v_token, v_owner
  from public.combat_states
  where sala_id = p_sala and active;

  if v_token is null then
    raise exception 'Nenhum combate ativo nesta sala';
  end if;

  if v_owner is distinct from auth.uid() then
    raise exception 'Nao e a vez do seu personagem';
  end if;

  update public.combat_states
  set end_request_token_id = v_token, end_request_at = now()
  where sala_id = p_sala;
end;
$$;

revoke all on function public.request_turn_end(uuid) from public;
grant execute on function public.request_turn_end(uuid) to authenticated;

-- mudancas chegam aos aparelhos pelo realtime
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'combat_states'
  ) then
    alter publication supabase_realtime add table public.combat_states;
  end if;
exception when undefined_object then
  raise warning 'Publicacao supabase_realtime nao existe; ative o realtime para combat_states no painel.';
end $$;

-- O dono da vez (turn_owner_id) sai da ficha ligada ao token. Para que um
-- jogador nao "adote" o token de outro (ou de um monstro) trocando o
-- ficha_id, so o dono da sala pode mudar o vinculo token/ficha ou a sala de
-- um token ja existente.
create or replace function public.tokens_guard_ficha_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.ficha_id is distinct from old.ficha_id or new.sala::text is distinct from old.sala::text)
     and not exists (
       select 1 from public.salas s
       where s.id::text = old.sala::text and s.user_id = auth.uid()
     )
  then
    raise exception 'So o mestre da sala pode trocar a ficha ou a sala de um token';
  end if;
  return new;
end;
$$;

drop trigger if exists tokens_guard_ficha_link on public.tokens;
create trigger tokens_guard_ficha_link
before update on public.tokens
for each row execute function public.tokens_guard_ficha_link();
