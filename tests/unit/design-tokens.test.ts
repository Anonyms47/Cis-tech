import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { DURATION, EASE } from "@/lib/motion/tokens";

const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");
const rootBlock = css.slice(css.indexOf(":root"), css.indexOf('[data-surface="dark"]'));

function hex(name: string): string {
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(rootBlock);
  if (!match?.[1]) throw new Error(`Token ${name} introuvable`);
  return match[1];
}

function luminance(color: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

describe("contrastes WCAG 2.2 AA des tokens", () => {
  const white = hex("--brand-paper");
  const ink = hex("--brand-ink");

  it.each([
    ["texte principal / fond", ink, white, 4.5],
    ["texte secondaire / fond", hex("--neutral-600"), white, 4.5],
    ["texte atténué / fond", hex("--neutral-500"), white, 4.5],
    ["texte secondaire / surface atténuée", hex("--neutral-600"), hex("--neutral-50"), 4.5],
    ["succès / fond", hex("--feedback-success-600"), white, 4.5],
    ["succès / fond succès", hex("--feedback-success-600"), hex("--feedback-success-50"), 4.5],
    ["erreur / fond", hex("--feedback-danger-600"), white, 4.5],
    ["erreur / fond erreur", hex("--feedback-danger-600"), hex("--feedback-danger-50"), 4.5],
    ["avertissement / fond", hex("--feedback-warning-700"), white, 4.5],
    [
      "avertissement / fond avert.",
      hex("--feedback-warning-700"),
      hex("--feedback-warning-50"),
      4.5,
    ],
    ["info / fond", hex("--feedback-info-600"), white, 4.5],
    ["bordure forte / fond (composant, 3:1)", hex("--neutral-400"), white, 3],
    ["sombre : texte secondaire", hex("--neutral-300"), ink, 4.5],
    ["sombre : texte atténué", hex("--neutral-400"), ink, 4.5],
    ["bandeau démo", ink, "#fff4c2", 4.5],
  ])("%s", (_label, fg, bg, min) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(min as number);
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
