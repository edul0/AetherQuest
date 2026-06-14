-- Modo 3D por cena + peças do ambiente 3D construível (kit de blocos/props).
alter table public.cenas
  add column if not exists mode_3d boolean not null default false;

create table if not exists public.scene_props (
  id uuid primary key default gen_random_uuid(),
  cena_id uuid not null references public.cenas(id) on delete cascade,
  sala_id uuid references public.salas(id) on delete cascade,
  kind text not null,
  gx integer not null default 0,
  gy integer not null default 0,
  gz integer not null default 0,
  rot integer not null default 0,
  tint text,
  created_at timestamptz not null default now()
);

create index if not exists scene_props_cena_idx on public.scene_props(cena_id);

alter table public.scene_props enable row level security;

drop policy if exists scene_props_rw_participant on public.scene_props;
create policy scene_props_rw_participant
on public.scene_props
for all
to authenticated
using (
  exists (
    select 1 from public.salas s
    where s.id = scene_props.sala_id
      and (
        s.user_id = (select auth.uid())
        or exists (select 1 from public.sala_membros m where m.sala_id = s.id and m.user_id = (select auth.uid()))
      )
  )
)
with check (
  exists (
    select 1 from public.salas s
    where s.id = scene_props.sala_id
      and (
        s.user_id = (select auth.uid())
        or exists (select 1 from public.sala_membros m where m.sala_id = s.id and m.user_id = (select auth.uid()))
      )
  )
);
