-- Canal em tempo real da mesa (combat-fx:<sala_id>) privado: so o mestre e os
-- membros da sala entram e enviam. Sem isto, quem soubesse o id da sala podia
-- mandar ataques, pedidos de teste, pedidos de dano e aparicoes falsos.
-- O app tenta o canal privado e, se esta migracao nao rodou, volta ao publico.
-- Idempotente.

create or replace function public.aq_is_table_member(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select split_part(p_topic, ':', 1) = 'combat-fx'
     and exists (
       select 1 from public.salas s
       where s.id::text = split_part(p_topic, ':', 2)
         and (
           s.user_id = auth.uid()
           or exists (
             select 1 from public.sala_membros sm
             where sm.sala_id = s.id and sm.user_id = auth.uid()
           )
         )
     );
$$;

drop policy if exists aq_table_channel_receive on realtime.messages;
create policy aq_table_channel_receive
on realtime.messages
for select
to authenticated
using (
  realtime.messages.extension in ('broadcast', 'presence')
  and public.aq_is_table_member(realtime.topic())
);

drop policy if exists aq_table_channel_send on realtime.messages;
create policy aq_table_channel_send
on realtime.messages
for insert
to authenticated
with check (
  realtime.messages.extension in ('broadcast', 'presence')
  and public.aq_is_table_member(realtime.topic())
);
