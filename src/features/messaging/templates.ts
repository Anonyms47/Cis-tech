import data from "./message-templates.json";

/**
 * Moteur de modèles de messages (spécification 06) :
 * - variables obligatoires vérifiées (erreur explicite, jamais de trou dans le message) ;
 * - variable optionnelle absente → la ligne qui la porte est retirée ;
 * - aucune sortie ne contient `undefined`, `null` ni crochet de variable résiduel ;
 * - valeurs nettoyées (retours ligne et crochets neutralisés : pas d'injection de variable).
 * Source : `docs/master/data/message_templates.json` (copie vérifiée par test).
 */

export interface MessageTemplate {
  id: string;
  group: string;
  title: string;
  body: string;
  required_variables: string[];
  optional_variables: string[];
  external_send_allowed_in_demo: boolean;
  consent_required: boolean;
}

export const TEMPLATES: readonly MessageTemplate[] = data.templates as MessageTemplate[];

export class TemplateError extends Error {
  override name = "TemplateError";
}

export type TemplateValues = Record<string, string | number | null | undefined>;

const VARIABLE = /\[([a-z_]+)\]/g;

/** Variables autorisées à contenir plusieurs lignes (listes d'articles). */
const MULTILINE = new Set(["liste_des_articles", "selection_produits", "produits_comparaison"]);

function clean(name: string, value: string | number): string {
  const text = String(value).replace(/[[\]]/g, "");
  return MULTILINE.has(name) ? text.trim() : text.replace(/\s+/g, " ").trim();
}

export function getTemplate(id: string): MessageTemplate {
  const template = TEMPLATES.find((t) => t.id === id);
  if (!template) throw new TemplateError(`Modèle inconnu : ${id}`);
  return template;
}

export function renderTemplate(id: string, values: TemplateValues): string {
  const template = getTemplate(id);
  const present = (name: string) => {
    const v = values[name];
    return v !== undefined && v !== null && String(v).trim() !== "";
  };
  const missing = template.required_variables.filter((name) => !present(name));
  if (missing.length > 0) {
    throw new TemplateError(`Variables obligatoires manquantes (${id}) : ${missing.join(", ")}`);
  }
  const lines = template.body.split("\n").filter((line) => {
    const names = [...line.matchAll(VARIABLE)].map((m) => m[1] ?? "");
    return names.every((name) => present(name) || !template.optional_variables.includes(name));
  });
  const output = lines
    .join("\n")
    .replace(VARIABLE, (_, name: string) => {
      const value = values[name];
      if (value === undefined || value === null) {
        throw new TemplateError(`Variable non déclarée dans ${id} : ${name}`);
      }
      return clean(name, value);
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (/undefined|null|\[[a-z_]+\]/.test(output)) {
    throw new TemplateError(`Message invalide produit par ${id}.`);
  }
  return output;
}
