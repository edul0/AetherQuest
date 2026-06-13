-- Escuridao dinamica da cena: quando ligada, o mapa fica em trevas e
-- so o entorno dos personagens (poca de luz) fica visivel. Sincroniza
-- para os jogadores (terror/exploracao estilo Ordem Paranormal).
alter table public.cenas
  add column if not exists darkness boolean not null default false;
