import { describe, expect, it } from "vitest";

import { keyPoints, parseDescription } from "@/features/catalog/description";

describe("description produit (texte source, jamais réécrit)", () => {
  const source =
    "Écouteurs sans fil nouvelle génération.\n• Son spatial & audio adaptatif\n• Ajustement   confortable\n\nQualité premium !";

  it("sépare paragraphes et puces dans l'ordre d'origine", () => {
    expect(parseDescription(source)).toEqual([
      { kind: "paragraph", text: "Écouteurs sans fil nouvelle génération." },
      { kind: "list", items: ["Son spatial & audio adaptatif", "Ajustement confortable"] },
      { kind: "paragraph", text: "Qualité premium !" },
    ]);
  });

  it("gère l'absence de description", () => {
    expect(parseDescription(null)).toEqual([]);
    expect(keyPoints(undefined)).toEqual([]);
  });

  it("extrait les points clés (puces, sinon première phrase)", () => {
    expect(keyPoints(source, 1)).toEqual(["Son spatial & audio adaptatif"]);
    expect(keyPoints("Une seule phrase.")).toEqual(["Une seule phrase."]);
  });
});
