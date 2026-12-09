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
