-- Liga o Supabase Realtime nas tabelas da mesa. Sem isso, mudancas feitas por
-- um aparelho (mover token, trocar cena, dano na ficha, chat) so aparecem nos
-- outros ao recarregar a pagina. Idempotente: pula tabelas que ja estao na
-- publicacao ou que nao existem neste banco.
do $$
declare
  t text;
begin
  foreach t in array array['tokens', 'cenas', 'fichas', 'messages', 'salas', 'handouts', 'map_items', 'combat_states'] loop
    if to_regclass('public.' || t) is null then
      raise notice 'Tabela public.% nao existe; pulando.', t;
    elsif not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
      raise notice 'Realtime ligado em public.%', t;
    end if;
  end loop;
exception when undefined_object then
  raise warning 'Publicacao supabase_realtime nao existe; ative o Realtime no painel do Supabase (Database > Replication).';
end $$;
