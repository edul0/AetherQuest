-- Tokens ocultos (visible_to_players = false) so podem ser lidos pelo dono
-- da sala (mestre). Antes, qualquer participante recebia a linha inteira,
-- e o monstro "oculto" chegava ao aparelho do jogador.
--
-- Politicas permissivas se somam com OU: se sobrar qualquer outra politica
-- de leitura antiga (ex.: tokens_select_session_participant), ela anula esta.
-- Por isso removemos TODAS as politicas de SELECT da tabela antes de criar
-- a nova, e avisamos se existir politica FOR ALL (que tambem libera leitura).
do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'tokens' and cmd = 'SELECT'
  loop
    execute format('drop policy if exists %I on public.tokens', pol.policyname);
  end loop;

  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'tokens' and cmd = 'ALL'
  loop
    raise warning 'Politica FOR ALL "%" em public.tokens tambem libera leitura de tokens ocultos; revise-a.', pol.policyname;
  end loop;
end $$;

create policy tokens_select_room_participant
on public.tokens
for select
to authenticated
using (
  exists (
    select 1
    from public.salas s
    where s.id::text = tokens.sala::text
      and (
        s.user_id = (select auth.uid())
        or (
          tokens.visible_to_players is not false
          and exists (
            select 1
            from public.sala_membros sm
            where sm.sala_id = s.id
              and sm.user_id = (select auth.uid())
          )
        )
      )
  )
);
