/**
 * En-têtes de sécurité HTTP. Module PUR, consommé par `next.config.ts` et testé unitairement.
 *
 * CSP — décision D-007 (docs/DECISIONS.md) : politique statique compatible avec le rendu
 * statique / ISR de Next.js. `script-src` autorise 'unsafe-inline' car les scripts
 * d'hydratation de Next.js sont inline sans nonce. Le passage à une CSP à nonce
 * (rendu dynamique) est une décision ouverte pour la phase 1.
 */

export interface SecurityHeaderOptions {
  isDev: boolean;
  supabaseUrl?: string | undefined;
  allowIndexing: boolean;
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

export function buildContentSecurityPolicy({ isDev, supabaseUrl }: SecurityHeaderOptions): string {
  const supabase = supabaseOrigins(supabaseUrl);
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    // 'unsafe-eval' est nécessaire au rafraîchissement à chaud en développement uniquement.
    "script-src": ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])],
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
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

export function buildSecurityHeaders(options: SecurityHeaderOptions): HeaderEntry[] {
  const headers: HeaderEntry[] = [
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy(options) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  if (!options.isDev) {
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
