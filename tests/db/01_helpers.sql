-- Outils de test : identité simulée et assertions.
create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.login(p_user uuid, p_role text default 'authenticated') returns void
language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', p_role)::text, true);
$$;

create function tests.assert(p_condition boolean, p_message text) returns void
language plpgsql as $$
begin
  if p_condition is not true then
    raise exception 'ÉCHEC : %', p_message;
  end if;
  raise notice 'ok - %', p_message;
end;
$$;

-- Vérifie qu'une instruction échoue avec le SQLSTATE attendu.
create function tests.assert_fails(p_sql text, p_sqlstate text, p_message text) returns void
language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ÉCHEC : % (aucune erreur levée)', p_message;
exception
  when others then
    if sqlstate = p_sqlstate then
      raise notice 'ok - %', p_message;
    elsif sqlerrm like 'ÉCHEC%' then
      raise;
    else
      raise exception 'ÉCHEC : % (SQLSTATE % au lieu de % : %)', p_message, sqlstate, p_sqlstate, sqlerrm;
    end if;
end;
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;
