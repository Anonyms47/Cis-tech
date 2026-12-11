# Déploiement

> **Aucun déploiement n'a été effectué.** Tout déploiement public exige l'autorisation de Drifty ;
> toute mise en ligne comme site officiel exige un contrat avec CIS-TECH.

## Cible : Vercel (préproduction privée)

1. Créer un projet Vercel (compte Drifty) relié au dépôt ; framework Next.js, `pnpm install --frozen-lockfile`.
2. Activer **Deployment Protection** (Vercel Authentication) **en plus** du Basic Auth applicatif.
3. Variables (environnement _Preview_) : `APP_ENV=preview`, `DEMO_MODE=true`,
   `PREVIEW_BASIC_AUTH_USER`, `PREVIEW_BASIC_AUTH_PASSWORD` (aléatoire ≥ 24 caractères),
   `NEXT_PUBLIC_APP_URL`, variables Supabase du projet **démo**.
4. Aucun domaine `cis-tech.*` ; aucune modification DNS de CIS-TECH.

## Supabase

Un projet par environnement (démo, production). Création = engagement potentiellement payant :
**non réalisé**, à décider par Drifty.

```bash
pnpm exec supabase link --project-ref <ref>
pnpm exec supabase db push          # applique supabase/migrations
psql "$DATABASE_URL" -f supabase/seed.sql   # démo uniquement
```

Sauvegardes : sauvegardes quotidiennes (plan payant) + PITR en production ; `supabase db dump`
avant toute migration ; restauration testée trimestriellement.

## Production (future)

`APP_ENV=production`, `DEMO_MODE=false`, drapeaux réels activés un par un après validation,
`ALLOW_INDEXING=true` seulement à l'ouverture officielle, `ENABLE_LAB` absent.

## Chargement initial de la démonstration distante (Vercel)

`scripts/db/seed-demo-remote.mjs` charge le catalogue observé et le stock **fictif** dans la base
de démonstration, une seule fois, **avant** `next build` (commande de build Vercel :
`node scripts/db/seed-demo-remote.mjs && next build`). Il ne fait rien sans
`SEED_DEMO_ON_BUILD=true`, refuse hors `DEMO_MODE=true` / `APP_ENV=preview`, et s'arrête si un
produit existe déjà. La connexion reste dans l'environnement Vercel. Les commandes fictives
(`30_demo_orders.sql`) ne sont pas chargées (elles exigent le propriétaire des tables).
Vérifié en local sur une base vide : empreintes produits/prix identiques à la base de référence.
Retirer `SEED_DEMO_ON_BUILD` après le premier chargement.

## Site public (D-060, 2026-12-11)

Variables Vercel (production) : `APP_ENV=production`, `DEMO_MODE=false`,
`ALLOW_INDEXING=true`, `RATE_LIMIT_USE_DATABASE=true`, `ENABLE_REAL_ORDERS=false`,
`ENABLE_REAL_PAYMENTS=false`, `ENABLE_REAL_NOTIFICATIONS=false`, plus `DATABASE_URL`,
`ORDER_TOKEN_SECRET`, `SESSION_SECRET`, `NEXT_PUBLIC_SUPABASE_*`. Pas de Basic Auth.

Pour ouvrir les commandes : créer les comptes d'équipe (double authentification), saisir les
zones et tarifs dans la console, renseigner le numéro WhatsApp de réception, puis seulement
`ENABLE_REAL_ORDERS=true`. Domaine : ajouter le domaine au projet Vercel, puis CIS-TECH saisit
chez son registraire les enregistrements DNS indiqués par Vercel.
