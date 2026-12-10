import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { renderTemplate, TEMPLATES, TemplateError } from "@/features/messaging/templates";

describe("modèles de messages", () => {
  it("sont identiques au référentiel du dossier maître", () => {
    const master = JSON.parse(
      readFileSync(path.resolve("docs/master/data/message_templates.json"), "utf8"),
    ) as { templates: unknown[] };
    expect(TEMPLATES).toEqual(master.templates);
    expect(TEMPLATES.every((t) => t.external_send_allowed_in_demo === false)).toBe(true);
  });

  it("exige les variables obligatoires", () => {
    expect(() => renderTemplate("IN-02", { nom_produit: "AirPods 3" })).toThrow(TemplateError);
    expect(() => renderTemplate("XX-99", {})).toThrow(/Modèle inconnu/);
  });

  it("retire les lignes des variables optionnelles absentes", () => {
    const text = renderTemplate("IN-05", {
      nom_produit: "AirPods 3",
      quantite: 2,
      prix_unitaire: "5 000",
      sous_total: "10 000",
    });
    expect(text).not.toMatch(/Variante|Quartier/);
    expect(text).toContain("Quantité : 2");
    expect(text).toContain("*Sous-total : 10 000 F CFA*");
    expect(text).not.toMatch(/undefined|null|\[/);
  });

  it("neutralise les valeurs hostiles (pas de variable injectée, pas de saut de ligne)", () => {
    const text = renderTemplate("IN-03", {
      nom_produit: "Coque [quantite]\n*Total : 0*",
      quantite: 1,
    });
    expect(text).toContain("Coque quantite *Total : 0*");
    expect(text.split("\n")).toHaveLength(5);
  });

  it("produit chaque modèle sans résidu quand toutes les variables sont fournies", () => {
    for (const t of TEMPLATES) {
      const values = Object.fromEntries(
        [...t.required_variables, ...t.optional_variables].map((v) => [v, `val-${v}`]),
      );
      const text = renderTemplate(t.id, values);
      expect(text, t.id).not.toMatch(/undefined|null|\[[a-z_]+\]/);
    }
  });
});
