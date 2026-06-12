-- Nevoa de guerra persistente e sincronizada entre mestre e jogadores.
-- Cada celula coberta vira uma chave "gx,gy" no array.
alter table public.cenas
  add column if not exists fog_cells jsonb not null default '[]'::jsonb;
