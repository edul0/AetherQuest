-- Monstros que o mestre importa com as proprias imagens. A tabela vinha na
-- migracao 20260423, que nao chegou a rodar inteira em alguns bancos. Idempotente.
create table if not exists public.monster_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  sistema text not null default 'ordem_paranormal',
  categoria text not null default 'entidade',
  avatar_url text,
  token_top_url text,
  token_side_url text,
  hp integer not null default 10,
  max_hp integer not null default 10,
  defesa integer not null default 10,
  iniciativa integer not null default 0,
  ataques jsonb not null default '[]'::jsonb,
  habilidades jsonb not null default '[]'::jsonb,
  notas text,
  publico boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists monster_templates_owner_idx on public.monster_templates (owner_id, sistema);

alter table public.monster_templates enable row level security;
revoke all on public.monster_templates from anon;
grant select, insert, update, delete on public.monster_templates to authenticated;

drop policy if exists monster_templates_select_public_or_owner on public.monster_templates;
create policy monster_templates_select_public_or_owner on public.monster_templates for select to authenticated
  using (publico is true or owner_id = (select auth.uid()));
drop policy if exists monster_templates_write_owner on public.monster_templates;
create policy monster_templates_write_owner on public.monster_templates for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

notify pgrst, 'reload schema';
select 'Tudo certo: seus monstros prontos.' as resultado;
