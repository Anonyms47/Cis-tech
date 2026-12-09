import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DURATION, EASE } from "@/lib/motion/tokens";

/**
 * Contrastes WCAG 2.2 AA vérifiés DANS LEUR CONTEXTE D'UTILISATION : chaque rôle de texte
 * ou de composant est confronté à chaque fond sur lequel il peut apparaître, en surface
 * claire (interfaces commerciales) comme en surface sombre (sections éditoriales).
 * Les références `var(--…)` sont résolues ; la surface sombre hérite de `:root`.
 */
const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");

function declarations(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Bloc ${selector} introuvable`);
  const body = css.slice(start, css.indexOf("\n}", start));
  const map = new Map<string, string>();
  for (const match of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    if (match[1] && match[2]) map.set(match[1], match[2].trim());
  }
  return map;
}

const ROOT = declarations(":root");
const DARK = new Map([...ROOT, ...declarations('[data-surface="dark"]')]);
const CONTEXTS = { clair: ROOT, sombre: DARK } as const;

function resolve(tokens: Map<string, string>, name: string, depth = 0): string {
  const value = tokens.get(name);
  if (!value || depth > 10) throw new Error(`Token ${name} introuvable`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref?.[1]) return resolve(tokens, ref[1], depth + 1);
  if (!/^#[0-9a-f]{6}$/i.test(value))
    throw new Error(`${name} n'est pas une couleur hex : ${value}`);
  return value;
}

function luminance(color: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

const BACKGROUNDS = [
  "--color-background",
  "--color-surface",
  "--color-surface-muted",
  "--color-surface-raised",
];
/** Texte ordinaire : 4,5:1 sur tous les fonds. */
const TEXT_ROLES = [
  "--color-text",
  "--color-text-muted",
  "--color-text-subtle",
  "--color-link",
  "--color-success",
  "--color-danger",
  "--color-warning",
  "--color-info",
];
/** Composants d'interface et états (WCAG 1.4.11) : 3:1 sur tous les fonds. */
const UI_ROLES = ["--color-border-strong", "--color-focus-ring", "--color-accent"];
/** Paires premier plan / fond propres à un composant : 4,5:1. */
const PAIRS: [string, string][] = [
  ["--color-on-interactive", "--color-interactive"],
  ["--color-on-interactive", "--color-interactive-hover"],
  ["--color-on-interactive", "--color-interactive-active"],
  ["--color-on-accent", "--color-accent"],
  ["--color-on-accent", "--color-accent-hover"],
  ["--color-text-inverse", "--color-surface-inverse"],
  ["--color-success", "--color-success-bg"],
  ["--color-danger", "--color-danger-bg"],
  ["--color-warning", "--color-warning-bg"],
  ["--color-info", "--color-info-bg"],
  ["--color-demo-text", "--color-demo-bg"],
];

const cases: [string, string, string, number][] = [];
for (const context of Object.keys(CONTEXTS)) {
  for (const bg of BACKGROUNDS) {
    for (const fg of TEXT_ROLES) cases.push([context, fg, bg, 4.5]);
    for (const fg of UI_ROLES) cases.push([context, fg, bg, 3]);
  }
  for (const [fg, bg] of PAIRS) cases.push([context, fg, bg, 4.5]);
  // Désactivé : exempté par WCAG 1.4.3, mais exigence projet ≥ 3:1.
  cases.push([context, "--color-disabled-text", "--color-disabled-bg", 3]);
}

describe("contrastes WCAG 2.2 AA des tokens en contexte", () => {
  it.each(cases)("surface %s : %s sur %s ≥ %d:1", (context, fg, bg, min) => {
    const tokens = CONTEXTS[context as keyof typeof CONTEXTS];
    const ratio = contrast(resolve(tokens, fg), resolve(tokens, bg));
    expect(ratio, `${fg} / ${bg} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(min);
  });

  it("Titanium n'est jamais un rôle de texte en surface claire", () => {
    const titanium = resolve(ROOT, "--brand-titanium").toLowerCase();
    for (const role of TEXT_ROLES) expect(resolve(ROOT, role).toLowerCase()).not.toBe(titanium);
  });

  it("Signal Blue n'est pas utilisé comme texte en surface sombre (3,85:1)", () => {
    const blue = resolve(ROOT, "--brand-signal-blue").toLowerCase();
    for (const role of TEXT_ROLES) expect(resolve(DARK, role).toLowerCase()).not.toBe(blue);
  });

  it("la palette retenue est exacte", () => {
    expect(
      [
        "--brand-obsidian",
        "--brand-carbon",
        "--brand-white",
        "--brand-ice-silver",
        "--brand-titanium",
        "--brand-signal-blue",
      ].map((name) => resolve(ROOT, name).toUpperCase()),
    ).toEqual(["#08090B", "#14161A", "#FFFFFF", "#F3F5F7", "#969DA8", "#2563EB"]);
  });
});

describe("synchronisation CSS ↔ Motion", () => {
  it.each(Object.entries(DURATION))("durée %s identique", (name, seconds) => {
    const match = new RegExp(`--duration-${name}:\\s*(\\d+)ms`).exec(css);
    expect(Number(match?.[1])).toBe(Math.round(seconds * 1000));
  });

  it.each(Object.entries(EASE))("courbe %s identique", (name, curve) => {
    const match = new RegExp(`--ease-${name}:\\s*cubic-bezier\\(([^)]+)\\)`).exec(css);
    expect(match?.[1]?.split(",").map(Number)).toEqual([...curve]);
  });
});
