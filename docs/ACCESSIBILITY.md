# Accessibilité — objectif WCAG 2.2 AA

Un bon score Lighthouse **n'est pas** une preuve de conformité : audits manuels (clavier,
lecteurs d'écran NVDA / VoiceOver / TalkBack) requis avant mise en ligne.

## En place

- `lang="fr"`, lien d'évitement, cible `#contenu` focalisable.
- Focus visible global (`:focus-visible`, contour 2 px, décalage 3 px), adapté au fond sombre.
- Contrastes vérifiés par test pour 15 paires de tokens (1 défaut détecté et corrigé).
- Champs : libellé associé, aide + erreur via `aria-describedby`, `aria-invalid`, `role="alert"`.
- Boutons icônes : libellé obligatoire par le type ; boutons à état : `aria-pressed`, `aria-busy`.
- Cibles tactiles ≥ 44 px (`h-11`, `.tap-target`).
- Prix barré annoncé (« Prix précédent »), prix fictifs signalés en texte.
- Réduction des animations : CSS + Motion + test E2E.
- axe-core (WCAG 2.0/2.1/2.2 A et AA) dans les E2E : 0 violation sur les pages existantes.
- ESLint `jsx-a11y` (via eslint-config-next) + `no-autofocus`.

## À faire avec les fonctionnalités

Gestion du focus dans Dialog/Drawer (piège, restitution), annonces de panier (`aria-live`),
filtres accessibles, carrousels contrôlables et sans défilement automatique, textes alternatifs
produits rédigés (champ `alt_text` obligatoire en base), tests lecteurs d'écran.
