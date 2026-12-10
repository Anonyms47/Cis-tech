/**
 * Structure une description texte du site officiel SANS la réécrire : les lignes commençant
 * par une puce deviennent une liste, le reste reste en paragraphes, dans l'ordre d'origine.
 */
export type DescriptionBlock =
  { kind: "paragraph"; text: string } | { kind: "list"; items: string[] };

const BULLET = /^\s*[•·\-–*✓✔]\s*/;

export function parseDescription(text: string | null | undefined): DescriptionBlock[] {
  if (!text) return [];
  const blocks: DescriptionBlock[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (BULLET.test(raw)) {
      const item = line.replace(BULLET, "").trim();
      if (!item) continue;
      const last = blocks.at(-1);
      if (last?.kind === "list") last.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else {
      blocks.push({ kind: "paragraph", text: line });
    }
  }
  return blocks;
}

/** Premiers points clés (pour un aperçu) : les puces d'origine, sinon la première phrase. */
export function keyPoints(text: string | null | undefined, max = 3): string[] {
  const blocks = parseDescription(text);
  const bullets = blocks.flatMap((b) => (b.kind === "list" ? b.items : []));
  if (bullets.length > 0) return bullets.slice(0, max);
  const first = blocks.find((b) => b.kind === "paragraph");
  return first && first.kind === "paragraph" ? [first.text] : [];
}
