# SEO technique

**Indexation interdite durant la démonstration** (en-tête, meta, robots.txt). Elle ne pourra être
activée qu'en production, hors démo, par `ALLOW_INDEXING=true` (refusé sinon par le schéma).

## Prévu (architecture)

- Métadonnées dynamiques via `generateMetadata` (titre unique, description, canonique
  `alternates.canonical`, Open Graph, Twitter) — `metadataBase` déjà configuré.
- URLs propres en français : `/produits/[slug]`, `/categories/[slug]`, `/collections/[slug]`
  (slugs contraints en base).
- `sitemap.ts` dynamique (produits/catégories publiés) — **créé seulement quand l'indexation
  sera autorisée** ; `robots.ts` le référence déjà dans ce cas.
- Données structurées JSON-LD : `Organization`, `BreadcrumbList`, `Product` + `Offer`
  (`priceCurrency: XOF`, `availability` réelle). Rendu via un composant dédié sérialisant
  avec échappement de `<` (exception unique et revue à `react/no-danger`).
- **Jamais** d'avis, de notes, de prix, de stock ou d'indicateur de popularité fictifs publiés
  comme réels ; pas de balisage `AggregateRating` sans avis réels vérifiés.
