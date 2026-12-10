import { describe, expect, it } from "vitest";

import {
  createSessionToken,
  SESSION_TTL_SECONDS,
  verifySessionToken,
} from "@/server/auth/session-token";

const SECRET = "x".repeat(40);
const UID = "d0000000-0000-4000-8000-000000000001";
const NOW = 1_800_000_000;

describe("session d'équipe signée", () => {
  it("vérifie un jeton valide jusqu'à son expiration", () => {
    const token = createSessionToken(SECRET, UID, NOW);
    expect(verifySessionToken(SECRET, token, NOW + 10)).toBe(UID);
    expect(verifySessionToken(SECRET, token, NOW + SESSION_TTL_SECONDS)).toBeNull();
  });

  it("refuse un autre secret, une signature ou un contenu altéré", () => {
    const token = createSessionToken(SECRET, UID, NOW);
    expect(verifySessionToken("y".repeat(40), token, NOW)).toBeNull();
    const [body, sig] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({
        v: 1,
        uid: "d0000000-0000-4000-8000-000000000002",
        iat: NOW,
        exp: NOW + 999,
      }),
    ).toString("base64url");
    expect(verifySessionToken(SECRET, `${forged}.${sig}`, NOW)).toBeNull();
    expect(verifySessionToken(SECRET, `${body}.${sig}x`, NOW)).toBeNull();
    expect(verifySessionToken(SECRET, `${body}.${sig}.x`, NOW)).toBeNull();
    expect(verifySessionToken(SECRET, undefined, NOW)).toBeNull();
    expect(verifySessionToken(SECRET, "n'importe quoi", NOW)).toBeNull();
  });

  it("refuse un jeton émis dans le futur", () => {
    const token = createSessionToken(SECRET, UID, NOW + 3600);
    expect(verifySessionToken(SECRET, token, NOW)).toBeNull();
  });
});
