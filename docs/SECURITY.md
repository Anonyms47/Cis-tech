# Sécurité

Référentiel : OWASP Top 10 / ASVS (niveau 2 visé). Principe : **le serveur et la base décident**.

## Contrôles réellement en place (phase 0 + 0.1)

| Risque                       | Contrôle                                                                                                                                                       | Vérification                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Contrôle d'accès défaillant  | RLS sur toutes les tables, permissions en base, `requirePermission()` (getClaims + RPC)                                                                        | 41 assertions SQL                                            |
| Escalade de privilèges       | Pas d'auto-modification de `staff_members` ; `is_demo` / `user_id` client protégés                                                                             | Tests SQL                                                    |
| Manipulation des prix        | Aucune écriture client sur `orders` ; prix figés ; triggers d'immutabilité ; totaux contraints                                                                 | Tests SQL                                                    |
| Manipulation des quantités   | `quantity` 1–999, contrôles TS (`lineTotal`), réservation atomique                                                                                             | Tests unitaires + SQL + concurrence                          |
| Accès aux commandes d'autrui | RLS `owns_customer` / `owns_order`                                                                                                                             | Tests SQL                                                    |
| Fichiers malveillants        | Bucket : types MIME + 5 Mio ; écriture équipe uniquement ; chemins contraints                                                                                  | Test SQL (refus client)                                      |
| Injection SQL                | Client Supabase paramétré ; aucune concaténation SQL côté app ; `search_path=''`                                                                               | Revue                                                        |
| XSS                          | Échappement React ; `react/no-danger` en erreur ; **CSP à nonce** sans `unsafe-inline` pour les scripts ; SVG de marque inertes (ni script, ni lien, ni `on*`) | Lint + E2E (nonce sur chaque `<script>`) + tests unitaires   |
| CSRF                         | Server Actions Next (contrôle d'origine intégré) ; cookies Supabase `SameSite=Lax`                                                                             | Par conception                                               |
| Exposition de données        | `variant_costs` isolée ; disponibilité sans quantités ; `/api/health` réduit à `{status:"ok"}` en production ; erreurs génériques                              | Tests                                                        |
| Préproduction privée         | Basic Auth sur **tous** les chemins (y compris `_next/static`, `brand/`, favicons, optimiseur d'images, API)                                                   | E2E + sondes curl (401 anonyme)                              |
| Optimiseur d'images          | `images.localPatterns` limité à `/images/**` ; aucune source distante                                                                                          | Sondes curl (400 pour `brand/` et URL distante)              |
| Fuites de secrets            | Schéma env : clé secrète jamais `NEXT_PUBLIC_*` ; `server-only` ; ESLint `no-restricted-imports` ; `pnpm secrets:scan` ; gitleaks en CI                        | Tests + scan                                                 |
| Dépendances vulnérables      | `pnpm audit` (CI, niveau high) ; Dependabot                                                                                                                    | 0 vulnérabilité au 09/12/2026                                |
| Abus d'API                   | Limitation de débit **branchée** (`enforceRateLimit`, action du `/lab`) ; store Redis REST distribué ; politique en cas de panne par règle                     | Tests unitaires (faux Redis) + E2E (refus après 20 requêtes) |
| Journalisation               | Logger JSON avec expurgation (mots de passe, jetons, e-mail, téléphone, adresse)                                                                               | Tests                                                        |

## En-têtes HTTP

Statiques (`src/config/security-headers.ts`, via `next.config.ts`) : HSTS 2 ans (hors dev),
`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`
restrictive, `COOP same-origin`, `X-Robots-Tag` hors production indexable, `X-Powered-By` supprimé.

## Content Security Policy à nonce (D-007, Phase 0.1)

Générée **par requête** dans `src/proxy.ts` : nonce de 16 octets aléatoires (base64, format
vérifié), transmis à Next par l'en-tête de requête `x-nonce` et la CSP, que Next applique à ses
propres scripts.

```
script-src 'self' 'nonce-<aléatoire>' 'strict-dynamic'     (+ 'unsafe-eval' en dev uniquement)
style-src 'self' 'unsafe-inline'
default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; img-src 'self' data: blob: <supabase>; connect-src 'self' <supabase>;
upgrade-insecure-requests (hors dev)
```

Compatibilité vérifiée : build de production, les 15 balises `<script>` de la page portent le
nonce, nonce différent à chaque requête, aucune violation CSP en console dans les tests E2E.

Coût : toutes les pages deviennent dynamiques (`await connection()` dans le layout racine,
D-022), le nonce devant être unique. Mesure locale (build de production, 200 requêtes
séquentielles, médiane du temps de première réponse) :

| Page                                 | Avant (CSP statique)     | Après (nonce)            |
| ------------------------------------ | ------------------------ | ------------------------ |
| `/` (passée de statique à dynamique) | 3,0–3,3 ms (p95 5,1–5,6) | 5,3–5,6 ms (p95 8,1–8,5) |
| `/lab` (déjà dynamique)              | 10,3–11,2 ms             | 9,4–9,6 ms               |

Surcoût d'environ 2 ms par page en local, sans cache CDN des pages HTML. À réévaluer sur
l'hébergement réel ; les pages catalogue pourront mettre les **données** en cache même si le
HTML est rendu par requête.

## Limitation de débit distribuée (D-012, Phase 0.1)

- `src/lib/security/rate-limit.ts` : fenêtre fixe ; store mémoire (dev / test) ou
  **Redis REST** (`INCR` + `PEXPIRE NX` + `PTTL` en un pipeline, compatible avec les services
  Redis exposant l'API REST de type Upstash). Aucun service n'a été souscrit (aucune dépense).
- `src/server/security/rate-limit.ts` (`server-only`) : clé = règle + empreinte SHA-256 tronquée
  de l'IP (pas d'IP en clair dans le store ni dans les journaux).
- Politique de panne par règle : commande et authentification **refusent** si le store est
  indisponible ; contact, recherche et outil du laboratoire **laissent passer** (journalisé).
- Le schéma d'environnement **exige** `RATE_LIMIT_REDIS_REST_URL` (https) et `_TOKEN` en
  production et dès que `ENABLE_REAL_ORDERS` ou `ENABLE_REAL_PAYMENTS` est actif.

## Invariants du mode démonstration (rappel et ajouts)

Vérifiés au démarrage par le schéma Zod, côté serveur : `DEMO_MODE=true` interdit toute
opération réelle ; `DEMO_WHATSAPP_NUMBER` doit être au format E.164 ; en démonstration, le seul
destinataire WhatsApp possible est ce numéro de test (ou aucun : `resolveOrderWhatsAppNumber`).
Le numéro réel de CIS-TECH **n'est enregistré nulle part** dans le code ni la configuration ;
le schéma ne peut pas le reconnaître, c'est une règle d'exploitation (ne jamais le saisir ici) ; `ENABLE_LAB` interdit en production ; production indexable seulement
hors démonstration. Le scanner de secrets surveille désormais aussi `RATE_LIMIT_REDIS_REST_TOKEN`.

## Console d'équipe (phase 7, D-035 à D-037)

- **Connexion** : en démonstration, seuls les comptes `@demo.cis-tech.invalid` membres actifs
  sont résolus (`private.demo_staff_lookup`, `service_role` uniquement) ; mot de passe
  d'environnement `DEMO_STAFF_PASSWORD` comparé à temps constant ; message d'échec unique.
  Hors démonstration, l'identité vient de Supabase Auth (`getClaims`) avec **double
  authentification obligatoire** (D-058) : mot de passe (aal1) puis code TOTP d'une application
  d'authentification (aal2). Sans aal2, `identify()` renvoie null et toute page `/admin` redirige
  vers la connexion. Un compte sans ligne active dans `staff_members` est déconnecté dès le mot
  de passe, avec le même message d'échec. Inscription TOTP limitée (`staffMfa`, 8 / 15 min) ;
  QR code ré-encodé côté serveur (`toSvgDataUri`, toute autre forme refusée). Le proxy
  rafraîchit les cookies Supabase sur `/admin` (`getClaims`). Vérifié contre le vrai Supabase.
- **Session** : cookie `cis_staff_session` signé HMAC (`SESSION_SECRET`), HttpOnly,
  SameSite=Lax, `Secure` en HTTPS, 8 h. Le rôle n'est **pas** dans le cookie : il est relu par
  `public.staff_context()` à chaque requête (désactivation immédiate).
- **Limitation** : 20 tentatives / 15 min par adresse, 5 / 15 min par adresse + compte
  (pseudonymisé SHA-256), actions d'équipe 60 / min.
- **Autorisation** : garde de page (`staffPageAccess`), garde d'action (`requirePermission`),
  puis RLS et fonctions `SECURITY DEFINER` qui revérifient la permission en base.
- **Commandes** : aucun `UPDATE` direct (même `assigned_to`, D-046) ; toute transition passe par
  `order_transition` et toute affectation par `order_assign`, avec verrou de version ; notes
  internes et affectations dans le journal d'événements, jamais visibles du client.
- **Documents (D-048)** : lecture `orders.read`, émission et annulation `orders.manage` par
  fonctions contrôlées ; aucune écriture directe, contenu figé et non modifiable même par
  `service_role` ; PDF servi par une route privée (session d'équipe vérifiée, RLS,
  `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`, limitation de débit). Le PDF
  contient des données personnelles du client : il n'est jamais public ni mis en cache partagé.
- **Import du catalogue (D-051)** : Server Actions `catalog.write` + limitation de débit ; corps
  borné à 3 Mo (`serverActions.bodySizeLimit`), fichier à 2 Mo et 1 000 lignes ; extension et
  signature vérifiées ; archive XLSX inspectée sans décompression (plafond 25 Mo décompressé),
  cellules bornées (50 colonnes, 10 000 caractères, 3 M au total), caractères de contrôle refusés.
  Le contenu importé n'est jamais interprété comme une instruction ni rendu en HTML (texte React
  échappé). Aucune écriture avant confirmation ; confirmation liée à l'empreinte du plan affiché ;
  application par les fonctions contrôlées du catalogue (permissions et versions relues en base).
  Lots lisibles seulement avec `catalog.write` (RLS), aucune écriture directe. Rapport CSV servi par
  une route privée (`no-store`, `noindex`), formules neutralisées. Journal : compteurs seulement,
  jamais le contenu du fichier.
- **Export du catalogue (D-052)** : route privée (`catalog.read`, limitation de débit, `no-store`,
  `noindex`) ; coûts seulement avec `margins.view` et stock seulement avec `inventory.read`, décidés
  côté serveur et doublés par RLS ; formules neutralisées ; journal sans contenu ni filtres.
- **Photos produits (D-055)** : téléversement seulement (aucune URL distante, donc aucune SSRF) ; Server Action limitée (`staffUpload` : 20 envois par 10 min, refus si le store est indisponible), `catalog.write` exigée, corps limité à 9 Mo ; signature des octets vérifiée puis confirmée par le décodeur, SVG et animations refusés, bombe de pixels bornée (40 Mpx), **réencodage** WebP qui supprime EXIF/GPS et tout contenu actif ; nom de fichier jamais conservé ni journalisé ; droit d'usage confirmé obligatoire ; plus d'écriture directe sur `product_images` ni `media_objects` ; lecture par `/media/<uuid>.webp` sous RLS (brouillons réservés à `catalog.read`), `nosniff`, CSP `sandbox`, `no-store` pour l'équipe.
- **Compatibilité appareils (D-054)** : plus d'écriture directe sur `device_models` et `product_compatibility` (droits retirés à `anon` et `authenticated`) ; fonctions `catalog_*` exigeant `catalog.write` avec verrou de version ; déclarations relevées intouchables en démonstration ; vérifications fictives exclues du Finder et de la recherche par appareil ; lecture du mode (`catalog_edits_are_demo`) réservée à `catalog.read`.
- **Marques et codes-barres (D-053)** : plus d'écriture directe sur `brands` (droits retirés à `anon` et `authenticated`) ; création, renommage, désactivation et association par fonctions `catalog_*` exigeant `catalog.write`, avec verrou de version sur le produit ; GTIN validé (clé de contrôle) et unique en base ; Server Actions validées par Zod et limitées.
- **Recherche globale (D-050)** : Server Action limitée (`staffSearch`), validée par Zod, session relue en base ; chaque groupe de résultats exige sa permission de lecture et passe par RLS (une session falsifiée ne voit aucune commande, testé) ; raccourcis filtrés côté serveur ; terme recherché jamais journalisé.
- **Catalogue (D-049)** : aucune écriture directe sur produits, variantes et coûts (droits
  retirés à `anon` et `authenticated`) ; création, modification, publication, variantes et
  coûts par fonctions `catalog_*` avec verrou de version ; coût d'achat lisible et modifiable
  seulement avec `margins.view` ; création fictive tant que `catalog.real_edits_enabled` est
  faux ; un prix barré n'est accepté que s'il est supérieur au prix (pas de fausse promotion).
- **Stock** : `adjust_stock` exige `inventory.adjust`, un motif, une note, une clé
  d'idempotence, et refuse d'entamer le stock réservé.
- **Redirection après connexion** : chemins `/admin…` uniquement (pas de `//`, `\`,
  caractères de contrôle) — testé.
- **En-têtes** : `/admin` répond `X-Robots-Tag: noindex, nofollow` et
  `Cache-Control: private, no-store`.
- **CSRF** : Server Actions en POST avec contrôle d'origine de Next.js + cookie SameSite=Lax.
- Risque résiduel : MFA de l'équipe non mise en œuvre (exige Supabase Auth réel).

## HTTPS et en-têtes de transport (D-043)

- `Strict-Transport-Security` et `upgrade-insecure-requests` ne sont émis que si
  `NEXT_PUBLIC_APP_URL` est en `https:` ; le schéma d'environnement **refuse** une préproduction
  ou une production en HTTP hors `localhost`. La recette locale (build de production en
  `http://localhost`) n'en reçoit donc pas, ce que vérifie un test de bout en bout.
- Zod est configuré en mode `jitless` dans le navigateur : aucune tentative d'`eval` sous la CSP.
- gitleaks : les faux positifs sont déclarés un par un dans `.gitleaksignore` (empreinte exacte,
  justification) ; un vrai secret se révoque, il ne s'ignore pas.

## Risques résiduels

1. **`style-src 'unsafe-inline'`** conservé (styles injectés par Next et Motion). Risque faible
   (pas d'exécution de script) ; à retirer si les bibliothèques le permettent.
2. **Bucket `product-media` public** : une fois un vrai projet Supabase relié, les médias de
   démonstration y seront lisibles **sans passer par la Basic Auth**. Ne téléverser que des
   médias non confidentiels ; envisager un bucket privé avec URL signées pour la préproduction.
3. ~~Manifeste PWA en 401 en préproduction~~ **résolu (D-044, D-045)** : derrière la Basic Auth,
   le manifeste n'est plus déclaré (WebKit annule son chargement au lieu de répondre au défi) ;
   ailleurs, lien avec `crossorigin="use-credentials"`. Le fichier reste protégé.
4. **`x-forwarded-for`** : la clé de limitation de débit n'est fiable que derrière Vercel ou un
   proxy de confiance qui réécrit l'en-tête (D-023). À revoir si l'hébergement change.
5. **Fournisseur Redis non choisi** : en préproduction sans store, la limitation reste locale à
   chaque instance.
6. **Basic Auth** de préproduction : à doubler par la protection de déploiement de l'hébergeur.
7. **ESLint 9** hors support (outil de dev).
8. Rafraîchissement de session Supabase dans `proxy.ts` à ajouter avec l'authentification.
9. Tests RLS, stockage et concurrence réalisés sur PostgreSQL 16 avec un **stub** de Supabase.
   Depuis D-041, le schéma, les droits et un parcours de vente ont été vérifiés sur un **vrai
   projet Supabase**, et son API REST attaquée en visiteur (voir `docs/DATABASE_SCHEMA.md`) ;
   Auth réelle de bout en bout, stockage, concurrence via le pooler et restauration restent à faire.
10. **Fonctions `SECURITY DEFINER` exposées à `authenticated`** (alerte Supabase 0029) : voulu,
    chacune vérifie `private.has_permission` ; toute nouvelle fonction exposée doit faire de même
    et être couverte par un test négatif (D-042).
11. **Photos en base (D-055)** : adapté au volume d'une démonstration (2 Mo par fichier au plus,
    12 photos par produit) ; au-delà, prévoir Supabase Storage privé avec URL signées ou un CDN,
    et surveiller la taille de la base sur l'offre gratuite.
12. **Inscriptions publiques Supabase Auth ouvertes** (`disable_signup: false` sur le projet de
    démonstration) : un inconnu peut créer un compte, mais sans ligne dans `staff_members` il
    n'obtient aucun droit (RLS + `identify()`). À fermer dans les réglages Auth avant toute
    production ; les comptes d'équipe seront créés par invitation.
13. **Récupération en cas de perte du téléphone** : pas encore de codes de secours ; un
    propriétaire devra réinitialiser le facteur depuis le tableau de bord Supabase.

## Exigences pour les phases suivantes

- Toute Server Action / Route Handler : validation Zod, `requirePermission()` si admin,
  `requireRealOperation()` si effet réel, limitation de débit si sensible, erreurs `toPublicError`.
- Aucun mot de passe administrateur en dur : comptes créés via Supabase Auth, rôle attribué par
  un propriétaire (`users.manage`).
- Jamais de données clients réelles en démonstration.
- `createSupabaseAdminClient()` (clé secrète, contourne RLS) uniquement pour des traitements de
  confiance, jamais pour servir un utilisateur sans contrôle préalable.
