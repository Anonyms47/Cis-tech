import { describe, expect, it } from "vitest";

import { editedFieldsText, observedFieldsText } from "@/features/catalog/provenance";

describe("provenance d'une fiche relevée", () => {
  it("présente tout comme relevé tant que rien n'est modifié", () => {
    expect(observedFieldsText([])).toBe("Nom, prix, description et photos relevés");
    expect(editedFieldsText([])).toBeNull();
  });

  it("ne présente plus comme relevé un champ modifié par l'équipe", () => {
    expect(observedFieldsText(["priceXOF"])).toBe("Nom, description et photos relevés");
    expect(observedFieldsText(["photos"])).toBe("Nom, prix et description relevés");
    expect(observedFieldsText(["name", "priceXOF", "description", "photos"])).toBe(
      "Plus aucun champ relevé n'est affiché tel quel",
    );
    expect(observedFieldsText(["name", "priceXOF", "description"])).toBe("Photos relevés");
  });

  it("cite les champs modifiés dans un ordre stable, sans doublon ni clé inconnue", () => {
    expect(editedFieldsText(["variants", "priceXOF", "priceXOF", "inconnu"])).toBe(
      "prix et variantes",
    );
    expect(editedFieldsText(["warranty", "name", "category"])).toBe("nom, catégorie et garantie");
    expect(editedFieldsText(["inconnu"])).toBeNull();
  });
});
