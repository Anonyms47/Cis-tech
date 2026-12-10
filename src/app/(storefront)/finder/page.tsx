import { ArrowRight, RotateCcw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ProductCard } from "@/components/commerce/product-card";
import { Container } from "@/components/layout/container";
import { Button, buttonStyles } from "@/components/ui/button";
import { catalogHref } from "@/features/catalog/query-params";
import {
  budgetPresets,
  NEEDS,
  PRIORITIES,
  recommend,
  type Recommendation,
} from "@/features/finder/engine";
import { finderHref, parseFinderParams, type FinderParams } from "@/features/finder/params";
import { devicesForNeed, needCandidates } from "@/features/finder/server/candidates";
import { formatXof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = {
  title: "Trouver ma tech",
  description:
    "Trois questions pour trouver l'accessoire adapté à ton besoin et à ton budget, parmi le catalogue CIS-TECH.",
};

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Step = "besoin" | "appareil" | "budget" | "priorite" | "resultats";

export default async function FinderPage({ searchParams }: PageProps) {
  const params = parseFinderParams(await searchParams);
  const need = NEEDS.find((n) => n.slug === params.need);
  const candidates = need ? await needCandidates(need.slug) : [];
  const devices = need ? await devicesForNeed(need.slug, candidates) : [];

  const device = devices.find((d) => d.device.slug === params.device);
  const askDevice = devices.length > 0;
  const step: Step = !need
    ? "besoin"
    : askDevice && params.device === undefined
      ? "appareil"
      : params.budget === undefined
        ? "budget"
        : params.priority === undefined
          ? "priorite"
          : "resultats";

  const scoped = device ? device.products : candidates;
  const steps: Step[] = askDevice
    ? ["besoin", "appareil", "budget", "priorite"]
    : ["besoin", "budget", "priorite"];
  const stepIndex = step === "resultats" ? steps.length : steps.indexOf(step);

  const result =
    step === "resultats" && need && params.priority
      ? recommend(scoped, {
          need: need.slug,
          budget: params.budget ?? null,
          priority: params.priority,
          deviceName: device?.device.name,
        })
      : null;

  return (
    <>
      <section data-surface="dark" className="bg-background text-fg">
        <Container className="flex flex-col gap-6 py-10 sm:py-16">
          <p className="flex items-center gap-3 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            <span aria-hidden="true" className="h-px w-8 bg-accent" />
            CIS Finder
          </p>
          <h1
            className={cn(
              "max-w-3xl font-display font-medium",
              step === "besoin" ? "text-4xl sm:text-5xl" : "text-3xl sm:text-4xl",
            )}
          >
            {step === "resultats"
              ? "Notre sélection pour toi."
              : "Trouve ta tech en quelques questions."}
          </h1>
          <p className="max-w-2xl text-fg-muted sm:text-lg">
            Des recommandations calculées à partir du catalogue réel : prix, catégorie,
            disponibilité et compatibilités déclarées. Aucune caractéristique inventée.
          </p>
          <Progress steps={steps.length} current={stepIndex} />
          <Answers params={params} needLabel={need?.label} deviceName={device?.device.name} />
        </Container>
      </section>

      <Container className="flex flex-col gap-10 py-10 sm:py-14">
        {step === "besoin" ? (
          <Question title="De quoi as-tu besoin ?">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {NEEDS.map((n) => (
                <Choice
                  key={n.slug}
                  href={finderHref({ need: n.slug })}
                  label={n.label}
                  hint={n.hint}
                />
              ))}
            </div>
          </Question>
        ) : null}

        {step === "appareil" && need ? (
          <Question
            title="Pour quel appareil ?"
            hint="Seuls les modèles proposés au choix sur le site officiel sont listés (déclaration du vendeur, non testée)."
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {devices.map(({ device: d, products }) => (
                <Choice
                  key={d.slug}
                  href={finderHref({ ...params, device: d.slug })}
                  label={d.name}
                  hint={`${products.length} produit${products.length > 1 ? "s" : ""} proposé${products.length > 1 ? "s" : ""}`}
                />
              ))}
              <Choice
                href={finderHref({ ...params, device: "autre" })}
                label="Un autre appareil"
                hint="Toute la gamme ; compatibilité à vérifier sur la fiche"
              />
            </div>
          </Question>
        ) : null}

        {step === "budget" && need ? (
          <Question
            title="Quel est ton budget maximum ?"
            hint="Les paliers suivent les prix réels de cette gamme."
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {budgetPresets(scoped).map((value) => (
                <Choice
                  key={value}
                  href={finderHref({ ...params, budget: value })}
                  label={`Jusqu'à ${formatXof(value)}`}
                />
              ))}
              <Choice href={finderHref({ ...params, budget: null })} label="Peu importe" />
            </div>
            <form method="get" action="/finder" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="besoin" value={need.slug} />
              {params.device ? <input type="hidden" name="appareil" value={params.device} /> : null}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="budget-libre" className="text-sm font-medium">
                  Ou indique un montant (F CFA)
                </label>
                <input
                  id="budget-libre"
                  name="budget"
                  inputMode="numeric"
                  pattern="[0-9 ]*"
                  placeholder="Ex. 12000"
                  maxLength={12}
                  className="h-11 w-48 rounded-md border border-line-strong bg-surface px-3 text-base"
                />
              </div>
              <Button type="submit" variant="secondary">
                Valider
              </Button>
            </form>
          </Question>
        ) : null}

        {step === "priorite" ? (
          <Question title="Qu'est-ce qui compte le plus ?">
            <div className="grid gap-3 sm:grid-cols-3">
              {PRIORITIES.map((p) => (
                <Choice
                  key={p.slug}
                  href={finderHref({ ...params, priority: p.slug })}
                  label={p.label}
                  hint={p.hint}
                />
              ))}
            </div>
          </Question>
        ) : null}

        {result && need ? (
          <section aria-labelledby="finder-results" className="flex flex-col gap-8">
            <h2 id="finder-results" className="sr-only">
              Recommandations
            </h2>
            {result.picks.length > 0 ? (
              <Picks items={result.picks} />
            ) : (
              <p className="chamfer bg-surface-muted p-6 text-fg-muted">
                Aucun produit disponible ne correspond à ce budget dans cette gamme.
              </p>
            )}

            {result.overBudget.length > 0 ? (
              params.showOverBudget ? (
                <div className="flex flex-col gap-5">
                  <h3 className="font-display text-xl font-semibold">Au-dessus de ton budget</h3>
                  <Picks items={result.overBudget} muted />
                </div>
              ) : (
                <div className="flex flex-col items-start gap-3 border-l-2 border-warning bg-surface-muted p-5">
                  <p className="text-sm">
                    {result.picks.length === 0
                      ? "Rien dans ton budget pour l'instant."
                      : "Peu de choix dans ton budget."}{" "}
                    Veux-tu voir {result.overBudget.length} option
                    {result.overBudget.length > 1 ? "s" : ""} un peu au-dessus ?
                  </p>
                  <Link
                    href={finderHref({ ...params, showOverBudget: true })}
                    className={buttonStyles({ variant: "secondary", size: "sm" })}
                  >
                    Oui, montre-les
                  </Link>
                </div>
              )
            ) : null}

            <div className="flex flex-wrap gap-3">
              <Link
                href={catalogHref({
                  universe: need.universe,
                  ...(params.budget ? { maxPrice: params.budget } : {}),
                  sort: "prix-croissant",
                })}
                className={buttonStyles({})}
              >
                Voir toute la gamme
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
              <Link href="/finder" className={buttonStyles({ variant: "secondary" })}>
                <RotateCcw aria-hidden="true" className="size-4" />
                Recommencer
              </Link>
            </div>
          </section>
        ) : null}
      </Container>
    </>
  );
}

function Progress({ steps, current }: { steps: number; current: number }) {
  return (
    <div className="flex items-center gap-3">
      <ol
        className="flex gap-1.5"
        aria-label={`Étape ${Math.min(current + 1, steps)} sur ${steps}`}
      >
        {Array.from({ length: steps }, (_, i) => (
          <li
            key={i}
            className={cn(
              "h-1 w-10 sm:w-14",
              i < current ? "bg-accent" : i === current ? "bg-fg" : "bg-line",
            )}
          />
        ))}
      </ol>
      <span className="text-sm text-fg-muted">
        {current >= steps ? "Terminé" : `Question ${current + 1} sur ${steps}`}
      </span>
    </div>
  );
}

function Answers({
  params,
  needLabel,
  deviceName,
}: {
  params: FinderParams;
  needLabel: string | undefined;
  deviceName: string | undefined;
}) {
  const chips: { label: string; href: string }[] = [];
  if (needLabel) chips.push({ label: needLabel, href: "/finder" });
  if (params.device)
    chips.push({ label: deviceName ?? "Autre appareil", href: finderHref({ need: params.need }) });
  if (params.budget !== undefined)
    chips.push({
      label: params.budget === null ? "Budget libre" : `≤ ${formatXof(params.budget)}`,
      href: finderHref({ need: params.need, device: params.device }),
    });
  if (params.priority)
    chips.push({
      label: PRIORITIES.find((p) => p.slug === params.priority)?.label ?? "",
      href: finderHref({ ...params, priority: undefined, showOverBudget: false }),
    });
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Tes réponses (modifiables)">
      {chips.map((chip) => (
        <li key={chip.label}>
          <Link
            href={chip.href}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-sm hover:border-fg"
          >
            {chip.label}
            <span className="text-fg-muted">· modifier</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Question({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="finder-question" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2
          id="finder-question"
          className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
        >
          {title}
        </h2>
        {hint ? <p className="max-w-2xl text-fg-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Choice({ href, label, hint }: { href: string; label: string; hint?: string }) {
  return (
    <Link
      href={href}
      className="chamfer group flex min-h-24 flex-col justify-between gap-3 bg-surface-muted p-5 transition-colors duration-150 hover:bg-interactive hover:text-on-interactive focus-visible:bg-interactive focus-visible:text-on-interactive"
    >
      <span className="font-display text-lg font-semibold">{label}</span>
      <span className="flex items-end justify-between gap-3 text-sm">
        <span className="text-fg-muted group-hover:text-on-interactive group-focus-visible:text-on-interactive">
          {hint ?? ""}
        </span>
        <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
      </span>
    </Link>
  );
}

function Picks({ items, muted = false }: { items: Recommendation[]; muted?: boolean }) {
  return (
    <ol
      className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3"
      data-testid={muted ? "finder-over-budget" : "finder-picks"}
    >
      {items.map(({ product, reasons }, index) => (
        <li key={product.id} className="flex flex-col gap-4">
          {!muted ? (
            <p className="text-xs font-semibold tracking-wide text-fg-muted uppercase">
              {index === 0 ? "Notre premier choix" : `Choix n° ${index + 1}`}
            </p>
          ) : null}
          <ProductCard
            product={product}
            priority={!muted && index === 0}
            sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
          />
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold">Pourquoi ce choix</p>
            <ul className="flex flex-col gap-1.5 text-sm text-fg-muted">
              {reasons.map((reason) => (
                <li key={reason} className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 size-1 shrink-0 rotate-45 bg-fg" />
                  {reason}
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}
