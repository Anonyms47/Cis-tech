/**
 * Tokens de mouvement côté JavaScript (Motion). Doivent rester synchronisés avec
 * les variables CSS de src/styles/tokens.css (vérifié par tests/unit/design-tokens.test.ts).
 * Durées en secondes (convention Motion).
 */
export const DURATION = {
  instant: 0.08,
  fast: 0.16,
  base: 0.24,
  slow: 0.4,
  slower: 0.64,
} as const;

export const EASE = {
  standard: [0.2, 0, 0, 1],
  enter: [0.05, 0.7, 0.1, 1],
  exit: [0.3, 0, 0.8, 0.15],
  emphasized: [0.2, 0, 0, 1.2],
} as const satisfies Record<string, readonly [number, number, number, number]>;
