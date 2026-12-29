-- Excluir uma sessao com fichas de jogadores: o banco solta as fichas da sala
-- (sala_id = null) e a trava de dono recusava, entao a sessao ficava sem cenas
-- mas nao era excluida. Agora soltar a ficha de uma sala que ja nao existe e
-- permitido; trocar dono ou mudar para outra sala continua so com o dono.
-- Idempotente.
create or replace function public.fichas_guard_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sala_id is null
     and old.sala_id is not null
     and new.user_id is not distinct from old.user_id
     and (to_jsonb(new) ->> 'owner_id') is not distinct from (to_jsonb(old) ->> 'owner_id')
     and not exists (select 1 from public.salas s where s.id::text = old.sala_id::text)
  then
    return new;
  end if;
  -- owner_id: coluna antiga que alguns bancos tem (criada fora destas migracoes);
  -- comparada via jsonb para funcionar mesmo onde ela nao existe
  if old.user_id is distinct from auth.uid()
     and (
       new.user_id is distinct from old.user_id
       or new.sala_id::text is distinct from old.sala_id::text
       or (to_jsonb(new) ->> 'owner_id') is distinct from (to_jsonb(old) ->> 'owner_id')
     )
  then
    raise exception 'So o dono pode mudar o dono ou a sala da ficha';
  end if;
  return new;
end;
$$;
