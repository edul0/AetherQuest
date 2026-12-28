-- Chat: a mensagem so pode levar a conta de quem a grava. A mesa usa o autor
-- (user_id) para pôr o balao de fala no token certo; sem isto, um membro podia
-- gravar uma mensagem "em nome" de outro jogador. user_id vazio continua aceito
-- (bancos antigos gravam so conteudo e sala) e nao gera balao.
-- Idempotente.

drop policy if exists messages_insert_room_participant on public.messages;
create policy messages_insert_room_participant
on public.messages
for insert
to authenticated
with check (
  (messages.user_id is null or messages.user_id = (select auth.uid()))
  and exists (
    select 1
    from public.salas s
    where s.id = messages.sala_id
      and (
        s.user_id = (select auth.uid())
        or exists (
          select 1
          from public.sala_membros sm
          where sm.sala_id = s.id
            and sm.user_id = (select auth.uid())
        )
      )
  )
);
