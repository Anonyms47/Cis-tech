-- =====================================================================
-- Limitation de débit en base (20261211220000_rate_limit_store, D-059).
-- =====================================================================
begin;
select tests.login(null, 'anon');
set local role anon;
select tests.assert_fails($$select * from public.rate_limit_hit('k', 60000)$$, '42501', 'anon refusé');
select tests.login(null, 'authenticated');
set local role authenticated;
select tests.assert_fails($$select * from public.rate_limit_hit('k', 60000)$$, '42501', 'authenticated refusé');
select tests.assert_fails($$select count(*) from private.rate_limit_buckets$$, '42501', 'table privée illisible');

select tests.login(null, 'service_role');
set local role service_role;
select tests.assert((select hit_count from public.rate_limit_hit('t:a', 60000)) = 1, 'premier appel = 1');
select tests.assert((select hit_count from public.rate_limit_hit('t:a', 60000)) = 2, 'deuxième appel = 2');
select tests.assert((select hit_count from public.rate_limit_hit('t:b', 60000)) = 1, 'clés indépendantes');
select tests.assert(
  (select reset_at from public.rate_limit_hit('t:a', 60000)) between now() + interval '59 seconds' and now() + interval '61 seconds',
  'fin de fenêtre conservée');
select tests.assert_fails($$select * from public.rate_limit_hit('', 60000)$$, '22023', 'clé vide refusée');
select tests.assert_fails($$select * from public.rate_limit_hit('x', 10)$$, '22023', 'fenêtre trop courte refusée');

-- Fenêtre expirée : le compteur repart à 1.
reset role;
update private.rate_limit_buckets set reset_at = now() - interval '1 second' where key = 't:a';
select tests.login(null, 'service_role');
set local role service_role;
select tests.assert((select hit_count from public.rate_limit_hit('t:a', 60000)) = 1, 'fenêtre expirée : remise à 1');
rollback;
