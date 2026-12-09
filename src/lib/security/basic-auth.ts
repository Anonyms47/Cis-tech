/**
 * Contrôle d'accès HTTP Basic pour les déploiements privés (préproduction / démonstration).
 * Module pur, sans dépendance à un runtime précis, testé unitairement.
 *
 * Ce mécanisme complète (et ne remplace pas) la protection de déploiement de l'hébergeur.
 */

/** Comparaison en temps constant de deux chaînes (évite les attaques temporelles). */
export function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  const length = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < length; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

export interface BasicCredentials {
  user: string;
  password: string;
}

export function parseBasicAuthHeader(header: string | null): BasicCredentials | null {
  if (!header) return null;
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/.exec(header.trim());
  if (!match?.[1]) return null;
  let decoded: string;
  try {
    decoded = atob(match[1]);
  } catch {
    return null;
  }
  const separator = decoded.indexOf(":");
  if (separator < 0) return null;
  return { user: decoded.slice(0, separator), password: decoded.slice(separator + 1) };
}

export function isAuthorized(header: string | null, expected: BasicCredentials): boolean {
  const provided = parseBasicAuthHeader(header);
  if (!provided) return false;
  // Les deux comparaisons sont toujours évaluées.
  const userOk = timingSafeEqual(provided.user, expected.user);
  const passwordOk = timingSafeEqual(provided.password, expected.password);
  return userOk && passwordOk;
}
