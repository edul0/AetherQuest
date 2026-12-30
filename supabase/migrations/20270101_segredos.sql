-- Segredos: mensagem entre o mestre e UM jogador. Os outros nao recebem nem
-- pelo banco: a leitura e so de quem escreveu e de quem recebeu.
-- Usa as funcoes da migracao 20261230. Idempotente.
do $$
begin
  if to_regprocedure('public.aq_room_master(text)') is null then
    raise exception 'Rode antes o arquivo aetherquest_correcao_regras.sql. Nada foi alterado.';
  end if;
end $$;

create table if not exists public.segredos (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.salas(id) on delete cascade,
  autor_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  para_id uuid not null references auth.users(id) on delete cascade,
  texto text not null check (char_length(btrim(texto)) between 1 and 500),
  -- sussurro: papel no canto; visao: toma a tela de quem recebe
  tipo text not null default 'sussurro' check (tipo in ('sussurro', 'visao')),
  created_at timestamptz not null default now(),
  lido_em timestamptz
);
create index if not exists segredos_sala_idx on public.segredos (sala_id, created_at desc);
create index if not exists segredos_para_idx on public.segredos (para_id);
create index if not exists segredos_autor_idx on public.segredos (autor_id);

-- o mestre escreve para quem esta na sala; o jogador, so para o mestre
create or replace function public.aq_can_whisper(p_sala text, p_para uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when public.aq_room_master(p_sala)
      then exists (select 1 from public.sala_membros m where m.sala_id::text = p_sala and m.user_id = p_para)
    when public.aq_room_member(p_sala)
      then exists (select 1 from public.salas s where s.id::text = p_sala and s.user_id = p_para)
    else false
  end;
$$;
revoke all on function public.aq_can_whisper(text, uuid) from public, anon;
grant execute on function public.aq_can_whisper(text, uuid) to authenticated;

alter table public.segredos enable row level security;
revoke all on public.segredos from anon, authenticated;
grant select, insert, delete on public.segredos to authenticated;
-- depois de enviado, a unica coisa que muda e a marca de lido
grant update (lido_em) on public.segredos to authenticated;

drop policy if exists segredos_ler on public.segredos;
create policy segredos_ler on public.segredos for select to authenticated
  using ((autor_id = (select auth.uid()) or para_id = (select auth.uid())) and public.aq_room_member(sala_id::text));
drop policy if exists segredos_enviar on public.segredos;
create policy segredos_enviar on public.segredos for insert to authenticated
  with check (autor_id = (select auth.uid()) and public.aq_can_whisper(sala_id::text, para_id));
drop policy if exists segredos_marcar_lido on public.segredos;
create policy segredos_marcar_lido on public.segredos for update to authenticated
  using (para_id = (select auth.uid())) with check (para_id = (select auth.uid()));
drop policy if exists segredos_apagar on public.segredos;
create policy segredos_apagar on public.segredos for delete to authenticated
  using (autor_id = (select auth.uid()));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'segredos') then
    alter publication supabase_realtime add table public.segredos;
  end if;
end $$;

select 'Tudo certo: segredos prontos.' as resultado;
