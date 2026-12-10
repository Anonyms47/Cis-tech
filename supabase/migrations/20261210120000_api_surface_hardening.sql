-- Réduction de la surface de l'API REST (audit de sécurité Supabase, 2026-12-10).
--
-- 1. `record_search_miss` écrit dans `search_misses`. Ouverte à `anon`, elle était appelable
--    directement via /rest/v1/rpc/record_search_miss, sans passer par la limitation de débit
--    de l'application : un visiteur pouvait remplir la table de termes uniques. Elle est
--    désormais réservée au serveur (service_role), qui l'appelle après une recherche vide.
-- 2. `get_variant_availability` (0003) est remplacée par `get_storefront_availability`
--    (bornée à 500 identifiants, distingue stock fictif et inconnu). Inutilisée par
--    l'application, elle n'est plus exposée. Elle est conservée pour l'historique.
--
-- Les autres fonctions SECURITY DEFINER signalées par l'audit vérifient la permission à
-- l'intérieur (`private.has_permission`) : leur exposition à `authenticated` est voulue.

revoke all on function public.record_search_miss(text) from public, anon, authenticated;
grant execute on function public.record_search_miss(text) to service_role;

revoke all on function public.get_variant_availability(uuid[]) from public, anon, authenticated;
grant execute on function public.get_variant_availability(uuid[]) to service_role;
