# CLAUDE.md — Règles permanentes du projet CIS-TECH « The Next Experience »

Projet Drifty : plateforme e-commerce pour CIS-TECH (Dakar). Proposition indépendante à
l'origine ; le 2026-12-11, Drifty a indiqué que CIS-TECH l'a confirmée et a demandé la mise en
ligne publique sans mode démonstration (D-060). Langue : français. Devise : XOF (F CFA, entiers). Fuseau : Africa/Dakar.

## Interdits absolus

- Ne jamais modifier le site officiel de CIS-TECH, son hébergement, ses DNS ou ses systèmes ;
  ne jamais tenter d'accéder à leur administration ni y connecter un service.
- Ne jamais passer de commande réelle, contacter un client ou un responsable de CIS-TECH.
- Ne jamais déployer publiquement sans autorisation explicite (accordée par Drifty le 2026-12-11, D-060).
- Ne jamais activer commandes, paiements ou notifications réels (`ENABLE_REAL_*`) sans
  compte d'équipe, numéro de réception et accord écrit.
- Ne jamais exposer de secret (pas de clé dans le code, les logs, les messages d'erreur,
  ni dans une variable `NEXT_PUBLIC_*`). La clé `SUPABASE_SECRET_KEY` reste serveur.
- Ne jamais créer de faux avis clients ; ne jamais inventer prix, stocks, caractéristiques
  ou règles commerciales. Toute donnée fictive est explicitement identifiée (`is_demo`, « [DÉMO] »).
- Ne jamais utiliser de données clients réelles en démonstration.
- Ne jamais désactiver RLS ou un contrôle (lint, test, CI) pour « faire marcher » quelque chose.

## Marque

- Respecter l'identité graphique originale (`brand-source/original-pack/Reference`).
- N'afficher le logo que via `<Logo>` (variante ou contexte) ; toute ressource non validée doit être
  identifiée comme telle. `03-embleme-noir` (hexagone) est **rejeté**. Originaux en lecture seule.
- Les valeurs graphiques non validées restent marquées « provisoire ».
- Système de marque : une seule géométrie de référence (`scripts/brand/build_brand_marks.py`) ;
  ne jamais éditer les SVG générés à la main ni créer une variante hors de ce script.
  Reconstruction vectorielle **non officielle** tant que CIS-TECH ne l'a pas approuvée.
- Palette : Obsidian, Carbon, Pure White, Ice Silver, Titanium, Signal Blue. **Titanium jamais
  en texte sur fond clair ; Signal Blue jamais en texte sur fond sombre** (tests de contraste).
  La piste marine/cyan reste une exploration : aucun token ne l'utilise.
- Polices : Space Grotesk (titres), Manrope (interface) ; IBM Plex Mono seulement si justifiée.

## Code

- TypeScript strict maintenu : pas de `any`, `@ts-ignore`, `eslint-disable` abusif ni test exclu.
- Toute logique sensible (prix, totaux, stock, permissions, mode démo) est appliquée côté
  serveur et en base. Server Actions et Route Handlers : validation Zod + `requirePermission()`
  si administration, `requireRealOperation()` si effet réel, `enforceRateLimit()` si sensible,
  erreurs via `toPublicError`.
- CSP à nonce : aucun script inline sans nonce ; ne jamais réintroduire `'unsafe-inline'` pour
  les scripts.
- Montants : `Xof` (entiers) via `src/lib/commerce/money.ts` ; jamais de flottant ni de cast numeric→bigint.
- Variables d'environnement lues uniquement via `src/config/env.*`.
- Composants : tokens sémantiques uniquement (pas de couleurs en dur), accessibles WCAG 2.2 AA,
  mobile d'abord, cibles tactiles ≥ 44 px.
- Animations : presets de `src/lib/motion`, `opacity`/`transform` uniquement, `prefers-reduced-motion`
  respecté ; ne jamais sacrifier l'ergonomie aux animations ; GSAP seulement si justifié.
- Éviter les dépendances inutiles (justifier chaque ajout dans `docs/TECH_STACK.md`) ;
  préserver les performances (Server Components par défaut) ; éviter les designs génériques.
- Migrations SQL : nouvelles migrations horodatées (ne jamais réécrire une migration appliquée),
  RLS activée sur toute table, tests dans `tests/db/`.

## Méthode

- Tester toute fonctionnalité développée (`pnpm check`, `pnpm test:db`, `pnpm test:e2e`).
- Corriger la cause des problèmes plutôt que masquer les symptômes.
- Ne jamais prétendre avoir terminé une tâche non vérifiée ; signaler ce qui n'a pas pu être testé.
- Documenter les décisions importantes dans `docs/DECISIONS.md`.
- Ne pas dépasser le périmètre de la phase en cours ; s'arrêter pour validation en fin de phase.
- Préserver la séparation démonstration / production (`docs/DEMO_MODE.md`).
