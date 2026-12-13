-- Paredes e portas da cena: bloqueiam luz e linha de visao.
-- Cada item: {id, x1, y1, x2, y2, door?, open?} em coordenadas de mundo.
alter table public.cenas
  add column if not exists walls jsonb not null default '[]'::jsonb;
