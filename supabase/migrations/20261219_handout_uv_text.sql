-- Tinta invisivel dos arquivos da mesa: texto que so aparece sob a lanterna UV
-- na inspecao. Segue as mesmas regras de leitura do arquivo. Idempotente.
alter table public.handouts add column if not exists uv_text text;
