-- Regras de acesso sem circulos para salas, sala_membros, cenas, fichas e tokens.
-- Arquivos antigos deixaram regras que consultam umas as outras (tokens -> fichas
-- -> tokens; salas -> sala_membros -> salas). O Postgres recusa isso com
-- "infinite recursion detected in policy", e ai ninguem move personagem.
-- Aqui as consultas cruzadas passam para funcoes, e cada tabela fica com um
-- conjunto unico de regras. Nao mexe em dados. Idempotente. No fim, um teste
-- desfaz tudo se ainda houver circulo.

do $$
begin
  if to_regclass('public.cenas') is null or to_regclass('public.tokens') is null then
    raise exception 'PROJETO ERRADO: este banco nao e o do AetherQuest. Nada foi alterado.';
  end if;
  -- estas regras contam com as travas de token da migracao 20261222 (ligar ficha
  -- alheia; jogador trocando sala, cena, ficha ou visibilidade)
  if (select count(*) from pg_trigger where tgrelid = 'public.tokens'::regclass and tgname in ('tokens_guard_ficha_link', 'tokens_guard_ficha_target')) < 2 then
    raise exception 'Rode antes a migracao 20261222_tokens_update_master_or_owner.sql. Nada foi alterado.';
  end if;
end $$;

create or replace function public.aq_room_master(p_sala text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.salas s where s.id::text = p_sala and s.user_id = auth.uid());
$$;

create or replace function public.aq_room_member(p_sala text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.aq_room_master(p_sala)
      or exists (select 1 from public.sala_membros m where m.sala_id::text = p_sala and m.user_id = auth.uid());
$$;

create or replace function public.aq_scene_room(p_cena text) returns text
language sql stable security definer set search_path = public as $$
  select c.sala_id::text from public.cenas c where c.id::text = p_cena;
$$;

create or replace function public.aq_owns_sheet(p_ficha text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fichas f where f.id::text = p_ficha and f.user_id = auth.uid());
$$;

-- mestre: ficha ligada a um token da sala dele. Membro: so fichas de quem esta
-- a vista no mapa (a ficha de um monstro escondido nao sai do banco).
create or replace function public.aq_sheet_on_board(p_ficha text, p_as_master boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.tokens t
    where t.ficha_id::text = p_ficha
      and case
        when p_as_master then public.aq_room_master(coalesce(t.sala::text, public.aq_scene_room(t.cena_id::text)))
        else t.visible_to_players is not false
             and public.aq_room_member(coalesce(t.sala::text, public.aq_scene_room(t.cena_id::text)))
      end
  );
$$;

-- entrar pelo convite: so quem tem o codigo acha a sala e vira membro
create or replace function public.aq_join_room(p_codigo text) returns setof public.salas
language plpgsql volatile security definer set search_path = public as $$
declare
  code text := lower(regexp_replace(coalesce(p_codigo, ''), '[^a-zA-Z0-9]', '', 'g'));
  room public.salas;
begin
  if auth.uid() is null or length(code) not in (8, 32) then return; end if;
  select * into room from public.salas s
  where coalesce(s.status, 'ativa') <> 'arquivada'
    and left(replace(s.id::text, '-', ''), length(code)) = code
  limit 1;
  if room.id is null then return; end if;
  insert into public.sala_membros (sala_id, user_id, role)
  values (room.id, auth.uid(), case when room.user_id = auth.uid() then 'mestre' else 'jogador' end)
  on conflict (sala_id, user_id) do nothing;
  return next room;
end;
$$;
revoke all on function public.aq_join_room(text) from public, anon;
grant execute on function public.aq_join_room(text) to authenticated;

revoke all on function public.aq_room_master(text), public.aq_room_member(text), public.aq_scene_room(text),
  public.aq_owns_sheet(text), public.aq_sheet_on_board(text, boolean) from public, anon;
grant execute on function public.aq_room_master(text), public.aq_room_member(text), public.aq_scene_room(text),
  public.aq_owns_sheet(text), public.aq_sheet_on_board(text, boolean) to authenticated;

do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in ('salas', 'sala_membros', 'cenas', 'fichas', 'tokens')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.salas enable row level security;
alter table public.sala_membros enable row level security;
alter table public.cenas enable row level security;
alter table public.fichas enable row level security;
alter table public.tokens enable row level security;

-- salas: so o mestre e os membros veem; quem tem o codigo entra por aq_join_room
create policy salas_select on public.salas for select to authenticated
  using (user_id = (select auth.uid()) or public.aq_room_member(id::text));
create policy salas_insert on public.salas for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy salas_update on public.salas for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy salas_delete on public.salas for delete to authenticated
  using (user_id = (select auth.uid()));

create policy sala_membros_select on public.sala_membros for select to authenticated
  using (user_id = (select auth.uid()) or public.aq_room_master(sala_id::text));
create policy sala_membros_insert on public.sala_membros for insert to authenticated
  with check ((user_id = (select auth.uid()) and role = 'jogador' and public.aq_room_member(sala_id::text)) or public.aq_room_master(sala_id::text));
create policy sala_membros_update on public.sala_membros for update to authenticated
  using (user_id = (select auth.uid()) or public.aq_room_master(sala_id::text))
  with check ((user_id = (select auth.uid()) and role = 'jogador' and public.aq_room_member(sala_id::text)) or public.aq_room_master(sala_id::text));
create policy sala_membros_delete on public.sala_membros for delete to authenticated
  using (user_id = (select auth.uid()) or public.aq_room_master(sala_id::text));

create policy cenas_select on public.cenas for select to authenticated
  using (public.aq_room_member(sala_id::text));
create policy cenas_insert on public.cenas for insert to authenticated
  with check (public.aq_room_master(sala_id::text));
create policy cenas_update on public.cenas for update to authenticated
  using (public.aq_room_master(sala_id::text)) with check (public.aq_room_master(sala_id::text));
create policy cenas_delete on public.cenas for delete to authenticated
  using (public.aq_room_master(sala_id::text));

create policy fichas_select on public.fichas for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.aq_room_master(sala_id::text)
    or public.aq_sheet_on_board(id::text, true)
    or public.aq_sheet_on_board(id::text, false)
  );
create policy fichas_insert on public.fichas for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy fichas_update on public.fichas for update to authenticated
  using (user_id = (select auth.uid()) or public.aq_room_master(sala_id::text) or public.aq_sheet_on_board(id::text, true))
  with check (user_id = (select auth.uid()) or public.aq_room_master(sala_id::text) or public.aq_sheet_on_board(id::text, true));
create policy fichas_delete on public.fichas for delete to authenticated
  using (user_id = (select auth.uid()));

create policy tokens_select on public.tokens for select to authenticated
  using (
    public.aq_room_master(coalesce(sala::text, public.aq_scene_room(cena_id::text)))
    or (visible_to_players is not false and public.aq_room_member(coalesce(sala::text, public.aq_scene_room(cena_id::text))))
  );
create policy tokens_insert on public.tokens for insert to authenticated
  with check (
    public.aq_room_master(sala::text)
    and (cena_id is null or public.aq_scene_room(cena_id::text) = sala::text)
  );
create policy tokens_update on public.tokens for update to authenticated
  using (public.aq_room_master(coalesce(sala::text, public.aq_scene_room(cena_id::text))) or public.aq_owns_sheet(ficha_id::text))
  with check (public.aq_room_master(coalesce(sala::text, public.aq_scene_room(cena_id::text))) or public.aq_owns_sheet(ficha_id::text));
create policy tokens_delete on public.tokens for delete to authenticated
  using (public.aq_room_master(coalesce(sala::text, public.aq_scene_room(cena_id::text))));

-- teste: o Postgres acusa o circulo ao montar a consulta, mesmo sem linhas
do $$
declare t text;
begin
  set local role authenticated;
  foreach t in array array['salas', 'sala_membros', 'cenas', 'fichas', 'tokens', 'messages', 'handouts', 'map_items', 'combat_states'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select 1 from public.%I limit 1', t);
    end if;
  end loop;
  update public.tokens set x = x where false;
  update public.fichas set dados = dados where false;
  reset role;
end $$;

select 'Tudo certo: regras de acesso sem circulos.' as resultado;
