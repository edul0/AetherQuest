-- Quadro do caso: cortica compartilhada da mesa. Mestre e jogadores prendem
-- notas e pistas e ligam com fio vermelho. Todo membro da sala mexe em tudo;
-- quem nao e da sala nao ve nada. Usa as funcoes da migracao 20261230. Idempotente.
do $$
begin
  if to_regprocedure('public.aq_room_member(text)') is null then
    raise exception 'Rode antes o arquivo aetherquest_correcao_regras.sql. Nada foi alterado.';
  end if;
end $$;

create table if not exists public.quadro_itens (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.salas(id) on delete cascade,
  autor_id uuid default auth.uid() references auth.users(id) on delete set null,
  tipo text not null default 'nota' check (tipo in ('nota', 'pista')),
  texto text not null default '' check (char_length(texto) <= 240),
  -- pista: aponta para um arquivo da mesa; quem nao pode ver o arquivo ve so um papel virado
  handout_id uuid,
  x double precision not null default 100 check (x between 0 and 1400),
  y double precision not null default 100 check (y between 0 and 900),
  created_at timestamptz not null default now()
);
create table if not exists public.quadro_fios (
  id uuid primary key default gen_random_uuid(),
  sala_id uuid not null references public.salas(id) on delete cascade,
  de_id uuid not null references public.quadro_itens(id) on delete cascade,
  para_id uuid not null references public.quadro_itens(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (de_id <> para_id)
);
create index if not exists quadro_itens_sala_idx on public.quadro_itens (sala_id);
create index if not exists quadro_fios_sala_idx on public.quadro_fios (sala_id);
create index if not exists quadro_fios_para_idx on public.quadro_fios (para_id);
-- um fio so entre dois papeis, em qualquer direcao
create unique index if not exists quadro_fios_par_idx on public.quadro_fios (least(de_id, para_id), greatest(de_id, para_id));

-- o fio liga papeis do mesmo quadro, e nada muda de sala; limite para ninguem lotar o banco
create or replace function public.quadro_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.sala_id is distinct from old.sala_id then raise exception 'O papel nao muda de sala'; end if;
    return new;
  end if;
  if tg_table_name = 'quadro_itens' then
    if (select count(*) from public.quadro_itens where sala_id = new.sala_id) >= 80 then raise exception 'O quadro esta cheio (80 papeis)'; end if;
  else
    if (select count(*) from public.quadro_itens i where i.id in (new.de_id, new.para_id) and i.sala_id = new.sala_id) <> 2 then raise exception 'O fio liga dois papeis deste quadro'; end if;
    if (select count(*) from public.quadro_fios where sala_id = new.sala_id) >= 160 then raise exception 'O quadro tem fios demais (160)'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists quadro_itens_guard on public.quadro_itens;
create trigger quadro_itens_guard before insert or update on public.quadro_itens for each row execute function public.quadro_guard();
drop trigger if exists quadro_fios_guard on public.quadro_fios;
create trigger quadro_fios_guard before insert or update on public.quadro_fios for each row execute function public.quadro_guard();

alter table public.quadro_itens enable row level security;
alter table public.quadro_fios enable row level security;
revoke all on public.quadro_itens, public.quadro_fios from anon, authenticated;
grant select, insert, delete on public.quadro_itens, public.quadro_fios to authenticated;
grant update (texto, x, y) on public.quadro_itens to authenticated;

drop policy if exists quadro_itens_membros on public.quadro_itens;
create policy quadro_itens_membros on public.quadro_itens for all to authenticated
  using (public.aq_room_member(sala_id::text)) with check (public.aq_room_member(sala_id::text));
drop policy if exists quadro_fios_membros on public.quadro_fios;
create policy quadro_fios_membros on public.quadro_fios for all to authenticated
  using (public.aq_room_member(sala_id::text)) with check (public.aq_room_member(sala_id::text));

do $$
declare t text;
begin
  foreach t in array array['quadro_itens', 'quadro_fios'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

select 'Tudo certo: quadro do caso pronto.' as resultado;
