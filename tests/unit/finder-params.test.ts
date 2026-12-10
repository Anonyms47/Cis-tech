import { describe, expect, it } from "vitest";

import { finderHref, parseFinderParams } from "@/features/finder/params";

describe("paramètres du Finder", () => {
  it("lit des réponses valides et reconstruit la même URL", () => {
    const params = parseFinderParams({
      besoin: "audio",
      budget: "15000",
      priorite: "equilibre",
      horsbudget: "1",
    });
    expect(params).toEqual({
      need: "audio",
      device: undefined,
      budget: 15000,
      priority: "equilibre",
      showOverBudget: true,
    });
    expect(finderHref(params)).toBe(
      "/finder?besoin=audio&budget=15000&priorite=equilibre&horsbudget=1",
    );
    expect(parseFinderParams({ budget: "libre" }).budget).toBeNull();
  });

  it("ignore les valeurs invalides ou hostiles", () => {
    const params = parseFinderParams({
      besoin: "<script>",
      appareil: "../../etc",
      budget: "-5",
      priorite: ["prix", "premium"],
    });
    expect(params).toEqual({
      need: undefined,
      device: undefined,
      budget: undefined,
      priority: undefined,
      showOverBudget: false,
    });
    expect(parseFinderParams({ budget: "12.5" }).budget).toBeUndefined();
    expect(parseFinderParams({ budget: "99999999999" }).budget).toBeUndefined();
  });
});
