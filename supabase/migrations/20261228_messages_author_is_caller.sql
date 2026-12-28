-- Chat: a mensagem sempre leva a conta de quem a grava. A mesa usa o autor
-- (user_id) para pôr o balao de fala no token certo; sem isto, um membro podia
-- gravar uma mensagem "em nome" de outro jogador. O banco preenche o user_id
-- sozinho (vale tambem para o formato antigo, que grava so conteudo e sala).
-- Idempotente.

create or replace function public.messages_set_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.user_id := auth.uid();
  return new;
end;
$$;

drop trigger if exists messages_set_author on public.messages;
create trigger messages_set_author
before insert on public.messages
for each row execute function public.messages_set_author();

drop policy if exists messages_insert_room_participant on public.messages;
create policy messages_insert_room_participant
on public.messages
for insert
to authenticated
with check (
  messages.user_id = (select auth.uid())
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
