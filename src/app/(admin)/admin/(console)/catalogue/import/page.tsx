import { ArrowLeft, Download } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";

import {
  ImportApplyButton,
  ImportMappingForm,
  ImportUploadForm,
} from "@/components/admin/catalog/import-forms";
import { ForbiddenNotice, PageHeader, Panel } from "@/components/admin/ui";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { CLEAR_TOKEN, IMPORT_FIELD_INFO } from "@/features/catalog/import/format";
import type { PlanRow, RowAction } from "@/features/catalog/import/plan";
import {
  type ImportReport,
  listRecentImports,
  previewImport,
} from "@/features/catalog/import/server/import";
import { formatShortDateTime } from "@/lib/locale/dates";
import { cn } from "@/lib/utils/cn";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Importer le catalogue" };

type Search = Promise<{ lot?: string | string[]; vue?: string | string[] }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const ACTIONS: Record<RowAction, { label: string; plural: string; tone: BadgeTone }> = {
  create: { label: "Création", plural: "Créations", tone: "info" },
  update: { label: "Mise à jour", plural: "Mises à jour", tone: "success" },
  unchanged: { label: "Inchangée", plural: "Inchangées", tone: "neutral" },
  reject: { label: "Rejetée", plural: "Rejetées", tone: "danger" },
};

const VIEWS = [
  ["tout", "Toutes les lignes"],
  ["changements", "Créations et mises à jour"],
  ["rejets", "Rejets"],
] as const;
type View = (typeof VIEWS)[number][0];

function viewHref(lot: string, view: View): Route {
  return `/admin/catalogue/import?lot=${lot}${view === "tout" ? "" : `&vue=${view}`}` as Route;
}

function Counts({ counts }: { counts: Record<RowAction, number> }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {(Object.keys(ACTIONS) as RowAction[]).map((action) => (
        <div key={action} className="rounded-lg bg-surface-muted p-3">
          <dt className="text-sm text-fg-muted">{ACTIONS[action].plural}</dt>
          <dd className="font-display text-2xl font-medium text-fg">{counts[action]}</dd>
        </div>
      ))}
    </dl>
  );
}

function RowDetail({ row }: { row: PlanRow }) {
  return (
    <div className="flex flex-col gap-1">
      {row.errors.map((error, i) => (
        <p key={`e${i}`} className="text-sm font-medium text-danger">
          {error.field ? `${IMPORT_FIELD_INFO[error.field].label} : ` : ""}
          {error.message}
        </p>
      ))}
      {row.changes.map((change, i) => (
        <p key={`c${i}`} className="text-sm text-fg">
          <span className="text-fg-muted">{IMPORT_FIELD_INFO[change.field].label} : </span>
          {change.from === null ? null : (
            <>
              <span className="line-through decoration-1">{change.from}</span>
              {" → "}
            </>
          )}
          <span className="font-medium">{change.to ?? "retiré"}</span>
        </p>
      ))}
      {row.warnings.map((warning, i) => (
        <p key={`w${i}`} className="text-sm text-warning">
          {warning}
        </p>
      ))}
      {row.action === "unchanged" ? (
        <p className="text-sm text-fg-muted">Identique au catalogue.</p>
      ) : null}
    </div>
  );
}

function AppliedReport({ lot, report }: { lot: string; report: ImportReport }) {
  const created = report.created ?? [];
  return (
    <Panel title="Import appliqué">
      <div className="flex flex-col gap-4">
        <Counts counts={report.counts} />
        {created.length > 0 ? (
          <div>
            <h3 className="mb-2 text-sm font-medium text-fg">Produits créés (brouillons)</h3>
            <ul className="flex flex-col gap-1">
              {created.map((product) => (
                <li key={product.id}>
                  <Link
                    href={`/admin/catalogue/${product.id}` as Route}
                    className="text-sm font-medium text-interactive underline-offset-4 hover:underline"
                  >
                    {product.slug}
                  </Link>
                  <span className="text-sm text-fg-muted">
                    {" "}
                    · ligne{product.lines.length > 1 ? "s" : ""} {product.lines.join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div>
          <a
            href={`/admin/catalogue/import/${lot}/rapport`}
            download
            className={buttonStyles({ variant: "secondary" })}
          >
            <Download aria-hidden="true" className="size-4" />
            Télécharger le rapport (CSV)
          </a>
        </div>
      </div>
    </Panel>
  );
}

export default async function CatalogImportPage({ searchParams }: { searchParams: Search }) {
  const { session, allowed } = await staffPageAccess("catalog.write");
  if (!allowed) return <ForbiddenNotice what="l'import du catalogue" />;
  const raw = await searchParams;
  const lotParam = first(raw.lot) ?? "";
  const lot = UUID.test(lotParam) ? lotParam : null;
  const view: View = VIEWS.some(([key]) => key === first(raw.vue))
    ? (first(raw.vue) as View)
    : "tout";

  const back = (
    <Link
      href="/admin/catalogue"
      className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      Catalogue
    </Link>
  );

  if (!lot) {
    const recent = await listRecentImports(session.userId);
    return (
      <>
        <PageHeader
          title="Importer le catalogue"
          description="Créer ou mettre à jour des variantes depuis un fichier, avec aperçu avant toute modification."
          actions={back}
        />
        <div className="flex flex-col gap-6 px-4 sm:px-8">
          <Panel title="1. Préparer le fichier">
            <div className="flex flex-col gap-3 text-sm text-fg">
              <p>
                Une ligne par variante. Un <strong>SKU connu</strong> met la variante à jour ; un
                SKU vide ou inconnu la crée (nom du produit et prix obligatoires). Les produits
                créés restent en <strong>brouillon</strong>
                {session.source === "demo" ? " et sont fictifs [DÉMO]" : ""}.
              </p>
              <p>
                Une cellule vide ne change rien. Pour retirer un prix barré, écrivez{" "}
                <strong>{CLEAR_TOKEN}</strong>. Les coûts d&apos;achat ne s&apos;importent pas.
              </p>
              <div>
                <a
                  href="/admin/catalogue/import/modele"
                  download
                  className={buttonStyles({ variant: "secondary" })}
                >
                  <Download aria-hidden="true" className="size-4" />
                  Télécharger le modèle (CSV)
                </a>
              </div>
            </div>
          </Panel>
          <Panel title="2. Déposer le fichier">
            <ImportUploadForm />
          </Panel>
          {recent.length > 0 ? (
            <Panel title="Imports récents">
              <ul className="flex flex-col divide-y divide-line">
                {recent.map((batch) => (
                  <li key={batch.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                    <Link
                      href={`/admin/catalogue/import?lot=${batch.id}` as Route}
                      className="min-w-0 truncate text-sm font-medium text-interactive underline-offset-4 hover:underline"
                    >
                      {batch.fileName}
                    </Link>
                    <span className="text-sm text-fg-muted">
                      {batch.rowCount} ligne{batch.rowCount > 1 ? "s" : ""} ·{" "}
                      {formatShortDateTime(batch.createdAt)}
                    </span>
                    <Badge tone={batch.status === "applied" ? "success" : "neutral"}>
                      {batch.status === "applied" ? "Appliqué" : "En attente"}
                    </Badge>
                    {batch.isDemo ? <Badge tone="demo">[DÉMO]</Badge> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </>
    );
  }

  const preview = await previewImport(session.userId, lot);
  if (!preview) {
    return (
      <>
        <PageHeader title="Import introuvable" actions={back} />
        <p className="px-4 text-sm text-fg-muted sm:px-8">
          Cet import n&apos;existe pas ou a expiré (7 jours sans application).{" "}
          <Link href="/admin/catalogue/import" className="font-medium text-interactive underline">
            Déposer un nouveau fichier
          </Link>
        </p>
      </>
    );
  }
  const { batch, plan, hash } = preview;
  const description = `${batch.fileName} · ${batch.rowCount} ligne${batch.rowCount > 1 ? "s" : ""} · ${batch.fileKind.toUpperCase()}${batch.isDemo ? " · [DÉMO]" : ""}`;

  if (batch.status === "applied" || !plan || !hash) {
    return (
      <>
        <PageHeader title="Import du catalogue" description={description} actions={back} />
        <div className="flex flex-col gap-6 px-4 sm:px-8">
          {batch.report ? <AppliedReport lot={lot} report={batch.report} /> : null}
        </div>
      </>
    );
  }

  const rows = plan.rows.filter((row) =>
    view === "rejets"
      ? row.action === "reject"
      : view === "changements"
        ? row.action === "create" || row.action === "update"
        : true,
  );
  const mappedCount = Object.keys(batch.mapping).length;

  return (
    <>
      <PageHeader title="Aperçu de l'import" description={description} actions={back} />
      <div className="flex flex-col gap-6 px-4 sm:px-8">
        <Panel title="Colonnes du fichier">
          {mappedCount === 0 ? (
            <p role="alert" className="mb-4 text-sm font-medium text-danger">
              Aucune colonne reconnue : associez au moins le SKU ou le nom du produit et le prix.
            </p>
          ) : null}
          <ImportMappingForm batchId={batch.id} headers={batch.headers} mapping={batch.mapping} />
        </Panel>

        <Panel title="Résultat attendu">
          <div className="flex flex-col gap-4">
            <Counts counts={plan.counts} />
            <ImportApplyButton
              batchId={batch.id}
              hash={hash}
              creations={plan.counts.create}
              updates={plan.counts.update}
              rejects={plan.counts.reject}
            />
          </div>
        </Panel>

        <section aria-labelledby="lignes-import" className="flex flex-col gap-3">
          <h2 id="lignes-import" className="font-display text-lg font-medium text-fg">
            Lignes
          </h2>
          <nav aria-label="Filtrer les lignes" className="-mx-4 overflow-x-auto px-4">
            <ul className="flex w-max gap-2">
              {VIEWS.map(([key, label]) => (
                <li key={key}>
                  <Link
                    href={viewHref(lot, key)}
                    aria-current={view === key ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap",
                      view === key
                        ? "bg-interactive text-on-interactive"
                        : "bg-surface text-fg hover:bg-surface-muted",
                    )}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* Mobile : une carte par ligne, le détail reste lisible sans défilement horizontal. */}
          <ul className="flex flex-col gap-3 sm:hidden">
            {rows.length === 0 ? (
              <li className="rounded-xl bg-surface p-4 text-sm text-fg-muted">
                Aucune ligne dans cette vue.
              </li>
            ) : (
              rows.map((row) => (
                <li key={row.line} className="flex flex-col gap-2 rounded-xl bg-surface p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-fg-muted">Ligne {row.line}</span>
                    <Badge tone={ACTIONS[row.action].tone}>{ACTIONS[row.action].label}</Badge>
                  </div>
                  <div className="text-sm">
                    <p className="font-medium break-words text-fg">{row.sku ?? "SKU généré"}</p>
                    {row.product ? <p className="text-fg-muted">{row.product}</p> : null}
                  </div>
                  <RowDetail row={row} />
                </li>
              ))
            )}
          </ul>
          {/* Zone défilante sans lien : focalisable pour défiler au clavier (WCAG 2.1.1). */}
          <div
            role="region"
            aria-labelledby="lignes-import"
            tabIndex={0}
            className="relative hidden overflow-x-auto rounded-xl bg-surface sm:block"
          >
            <table className="w-full min-w-[40rem] text-left text-sm">
              <caption className="sr-only">Lignes du fichier et action prévue</caption>
              <thead className="border-b border-line text-fg-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Ligne
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Action
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Variante
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Détail
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-fg-muted">
                      Aucune ligne dans cette vue.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.line} className="align-top">
                      <td className="px-4 py-3 text-fg-muted tabular-nums">{row.line}</td>
                      <td className="px-4 py-3">
                        <Badge tone={ACTIONS[row.action].tone}>{ACTIONS[row.action].label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-fg">{row.sku ?? "SKU généré"}</p>
                        {row.product ? <p className="text-fg-muted">{row.product}</p> : null}
                      </td>
                      <td className="px-4 py-3">
                        <RowDetail row={row} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
