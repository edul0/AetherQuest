-- Atmosfera ambiente por cena (poeira, neve, brasas, aura arcana, chuva).
-- Renderizada como camada de particulas viva no tabuleiro.
alter table public.cenas
  add column if not exists ambiance text not null default 'dust';
