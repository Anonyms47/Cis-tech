/**
 * Jeton de session d'équipe (adaptateur de démonstration, D-028) — logique PURE, testée.
 * Format : base64url(JSON) + "." + HMAC-SHA256(SESSION_SECRET). Aucune donnée sensible
 * dans le jeton : l'identifiant et l'expiration. Le rôle et l'état actif sont relus en base
 * à chaque requête (désactivation immédiate).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_TTL_SECONDS = 8 * 60 * 60;

interface SessionPayload {
  v: 1;
  uid: string;
  iat: number;
  exp: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(`staff-session:${body}`).digest("base64url");
}

export function createSessionToken(secret: string, userId: string, nowSeconds: number): string {
  if (secret.length < 32) throw new Error("Secret de session trop court.");
  if (!UUID.test(userId)) throw new Error("Identifiant invalide.");
  const payload: SessionPayload = {
    v: 1,
    uid: userId,
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(secret, body)}`;
}

/** Renvoie l'identifiant si le jeton est authentique et non expiré ; null sinon. */
export function verifySessionToken(
  secret: string,
  token: string | undefined,
  nowSeconds: number,
): string | null {
  if (!token || token.length > 512) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as Partial<SessionPayload>;
    if (payload.v !== 1 || typeof payload.uid !== "string" || !UUID.test(payload.uid)) return null;
    if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) return null;
    if (typeof payload.iat !== "number" || payload.iat > nowSeconds + 60) return null;
    return payload.uid;
  } catch {
    return null;
  }
}
