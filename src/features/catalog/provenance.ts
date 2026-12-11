/**
 * Mention de provenance d'une fiche relevée sur le site officiel. Un champ relevé puis
 * modifié par l'équipe (`products.staff_edited_fields`, D-049) n'est plus présenté comme
 * relevé : il est cité à part, comme modification de démonstration.
 */

const RELEVE_FIELDS: readonly (readonly [string, string])[] = [
  ["name", "nom"],
  ["priceXOF", "prix"],
  ["description", "description"],
];

const EDITED_LABELS: Record<string, string> = {
  name: "nom",
  priceXOF: "prix",
  description: "description",
  category: "catégorie",
  warranty: "garantie",
  variants: "variantes",
  brand: "marque",
  compatibility: "compatibilité",
  photos: "photos",
};

function frenchList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`;
}

/** « Nom, prix, description et photos relevés », moins les champs modifiés. */
export function observedFieldsText(edited: readonly string[]): string {
  const kept = RELEVE_FIELDS.filter(([key]) => !edited.includes(key)).map(([, label]) => label);
  const items = edited.includes("photos") ? kept : [...kept, "photos"];
  if (items.length === 0) return "Plus aucun champ relevé n'est affiché tel quel";
  const list = frenchList(items);
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} relevés`;
}

/** Champs modifiés par l'équipe, en clair, dans un ordre stable ; null s'il n'y en a pas. */
export function editedFieldsText(edited: readonly string[]): string | null {
  if (edited.length === 0) return null;
  const order = Object.keys(EDITED_LABELS);
  const known = [...new Set(edited)]
    .filter((key) => key in EDITED_LABELS)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return known.length === 0 ? null : frenchList(known.map((key) => EDITED_LABELS[key] ?? key));
}
