/**
 * En-têtes de sécurité HTTP. Module PUR (aucune dépendance serveur), testé unitairement.
 *
 * CSP — décision D-007 (Phase 0.1) : politique À NONCE générée à chaque requête par
 * `src/proxy.ts`. `script-src` n'autorise plus 'unsafe-inline' : seuls les scripts portant
 * le nonce de la requête (Next.js l'applique automatiquement à ses propres scripts) et ceux
 * qu'ils chargent ('strict-dynamic') s'exécutent. Contrepartie : rendu dynamique de toutes
 * les pages (mesures dans docs/SECURITY.md).
 *
 * `style-src` conserve 'unsafe-inline' : React et Motion produisent des attributs `style`
 * (CSP ne permet pas de nonce sur un attribut). Risque résiduel documenté.
 *
 * Les autres en-têtes sont statiques et servis par `next.config.ts`.
 */

export interface SecurityHeaderOptions {
  isDev: boolean;
  /**
   * Application servie en HTTPS (URL publique en `https:`). HSTS et `upgrade-insecure-requests`
   * n'ont de sens qu'en HTTPS : WebKit applique ce dernier même à `http://localhost`, ce qui
   * casse un serveur local de recette. Le schéma d'environnement impose HTTPS hors localhost.
   */
  httpsOnly: boolean;
  supabaseUrl?: string | undefined;
  allowIndexing: boolean;
}

export interface CspOptions {
  isDev: boolean;
  /** Voir `SecurityHeaderOptions.httpsOnly`. */
  httpsOnly: boolean;
  supabaseUrl?: string | undefined;
  /** Nonce de la requête (base64, ≥ 128 bits d'aléa). */
  nonce: string;
}

/** Nonce cryptographiquement aléatoire (128 bits), compatible Edge et Node.js. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

export interface HeaderEntry {
  key: string;
  value: string;
}

function supabaseOrigins(supabaseUrl: string | undefined): { http: string[]; ws: string[] } {
  if (!supabaseUrl) return { http: [], ws: [] };
  const origin = new URL(supabaseUrl).origin;
  return { http: [origin], ws: [origin.replace(/^http/, "ws")] };
}

export function buildContentSecurityPolicy({
  isDev,
  httpsOnly,
  supabaseUrl,
  nonce,
}: CspOptions): string {
  if (!/^[A-Za-z0-9+/]{22}==$/.test(nonce)) throw new Error("Nonce CSP invalide.");
  const supabase = supabaseOrigins(supabaseUrl);
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    // 'unsafe-eval' est nécessaire au rafraîchissement à chaud en développement uniquement.
    // 'self' n'est conservé que pour les navigateurs CSP 2 (ignoré avec 'strict-dynamic').
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(isDev ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...supabase.http],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...supabase.http, ...supabase.ws, ...(isDev ? ["ws:"] : [])],
    "media-src": ["'self'", ...supabase.http],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "frame-src": ["'none'"],
  };
  const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`);
  if (!isDev && httpsOnly) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

/** En-têtes statiques (la CSP, dépendante de la requête, est ajoutée par le proxy). */
export function buildSecurityHeaders(options: SecurityHeaderOptions): HeaderEntry[] {
  const headers: HeaderEntry[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  if (!options.isDev && options.httpsOnly) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    });
  }
  if (!options.allowIndexing) {
    // robots.txt n'empêche pas l'indexation d'URL découvertes ailleurs : en-tête explicite.
    headers.push({ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" });
  }
  return headers;
}
