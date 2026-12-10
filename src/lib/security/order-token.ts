/**
 * Jeton de suivi de commande (sans compte).
 *
 * HMAC-SHA256(ORDER_TOKEN_SECRET, order_id), encodé en base64url, jamais stocké en base :
 * une fuite de la table `orders` ne donne aucun lien de suivi valide. Le suivi exige la
 * référence ET le jeton ; la comparaison se fait en temps constant.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function signOrderToken(secret: string, orderId: string): string {
  if (secret.length < 32) throw new Error("Secret de jeton trop court.");
  return createHmac("sha256", secret).update(`order:${orderId}`).digest("base64url");
}

export function isWellFormedOrderToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export function verifyOrderToken(secret: string, orderId: string, token: string): boolean {
  if (!isWellFormedOrderToken(token)) return false;
  const expected = Buffer.from(signOrderToken(secret, orderId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
