# Performance

## Objectifs (à mesurer, aucun score inventé)

Lighthouse Performance / Accessibility / Best Practices ≥ 95, SEO = 100 sur les pages publiques
indexables ; LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 (75e percentile, mobile).
**Conditions de test à appliquer** : Lighthouse mobile (Moto G Power émulé, 4G lente,
CPU ×4), build de production, 3 exécutions, médiane. **Non mesuré en phase 0** (aucune page
commerciale) : à réaliser dès la phase 1.

## Mesures déjà en place

- Server Components par défaut ; `"use client"` limité (Motion, démos du lab).
- Motion via `LazyMotion` + `domAnimation` en mode `strict`.
- Polices auto-hébergées, préchargées, sous-ensemble latin, repli ajusté (CLS).
- `next/image` : AVIF puis WebP, tailles d'appareils adaptées aux mobiles, cache 30 jours,
  dimensions explicites obligatoires (`product_images.width/height` en base).
- Animations sur `opacity`/`transform` uniquement ; réduction des animations respectée.
- Pas de bibliothèque redondante ; GSAP non chargé.

## Budgets (provisoires)

| Ressource         | Budget (page catalogue, mobile) |
| ----------------- | ------------------------------- |
| JS initial (gzip) | ≤ 170 Ko                        |
| CSS (gzip)        | ≤ 30 Ko                         |
| Image LCP         | ≤ 120 Ko (AVIF)                 |
| Polices           | ≤ 2 fichiers préchargés         |

Analyse du bundle : `pnpm exec next experimental-analyze` (Turbopack, Next 16).
Le logo exploration (726 Ko PNG) n'est servi qu'au lab, via l'optimiseur.
