-- Estado do combate da mesa (rodada e vez de quem). Antes ia so pelo canal
-- de broadcast, que nao identifica quem envia: qualquer participante podia
-- forjar o estado ou encerrar a vez dos outros. Agora:
--   * so o dono da sala (mestre) escreve;
--   * participantes da sala leem (e recebem mudancas pelo realtime);
--   * o jogador encerra a propria vez pela funcao request_turn_end, que
--     confere no banco se o token da vez e de uma ficha dele.

create table if not exists public.combat_states (
  sala_id uuid primary key references public.salas(id) on delete cascade,
  active boolean not null default false,
  round integer not null default 1 check (round between 1 and 999),
  turn_token_id text,
  end_request_token_id text,
  end_request_at timestamptz,
  updated_at timestamptz not null default now()
);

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
begin
  select turn_token_id into v_token
  from public.combat_states
  where sala_id = p_sala and active;

  if v_token is null then
    raise exception 'Nenhum combate ativo nesta sala';
  end if;

  if not exists (
    select 1
    from public.tokens t
    join public.fichas f on f.id = t.ficha_id
    where t.id::text = v_token
      and t.sala::text = p_sala::text
      and f.user_id = auth.uid()
  ) then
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
