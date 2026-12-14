-- Tokens ocultos (visible_to_players = false) so podem ser lidos pelo dono
-- da sala (mestre). Antes, qualquer participante recebia a linha inteira,
-- e o monstro "oculto" chegava ao aparelho do jogador.
drop policy if exists tokens_select_room_participant on public.tokens;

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
