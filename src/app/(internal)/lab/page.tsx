import { Check, ChevronRight, Headphones, Search, ShieldCheck, Truck } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { Logo } from "@/components/brand/logo";
import { BRAND_MARKS } from "@/components/brand/brand-marks.generated";
import { Price } from "@/components/commerce/price";
import { Container } from "@/components/layout/container";
import { Section } from "@/components/layout/section";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { isIndexingAllowed, isLabEnabled, isSupabaseConfigured } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";
import { toXof } from "@/lib/commerce/money";
import { formatDateTime } from "@/lib/locale/dates";

import { InteractionDemo } from "./interaction-demo";
import { MotionDemo } from "./motion-demo";
import { MotionProvider } from "@/components/animations/motion-provider";

export const metadata: Metadata = {
  title: "Laboratoire technique",
  robots: { index: false, follow: false },
};

// Rendu à la demande : l'autorisation est évaluée à chaque requête.
export const dynamic = "force-dynamic";

const SWATCHES = [
  ["--brand-obsidian", "Obsidian"],
  ["--brand-carbon", "Carbon"],
  ["--brand-white", "Pure White"],
  ["--brand-ice-silver", "Ice Silver"],
  ["--brand-titanium", "Titanium"],
  ["--brand-signal-blue", "Signal Blue"],
  ["--brand-signal-blue-light", "Signal Blue clair (dérivé)"],
  ["--neutral-500", "Neutre 500"],
  ["--neutral-600", "Neutre 600"],
  ["--neutral-700", "Neutre 700"],
  ["--feedback-success-600", "Succès"],
  ["--feedback-danger-600", "Erreur"],
  ["--feedback-warning-700", "Avertissement"],
  ["--brand-exploration-navy", "Marine (exploration)"],
  ["--brand-exploration-cyan", "Cyan (exploration)"],
] as const;

const TYPE_SCALE = ["5xl", "4xl", "3xl", "2xl", "xl", "lg", "base", "sm", "xs"] as const;

function LabSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-6 border-t border-line py-12">
      <h2 id={id} className="text-2xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function LabPage() {
  const env = getServerEnv();
  if (!isLabEnabled(env)) notFound();

  const status: [string, string][] = [
    ["Environnement", env.APP_ENV],
    ["Mode démonstration", env.DEMO_MODE ? "actif" : "inactif"],
    ["Commandes réelles", env.ENABLE_REAL_ORDERS ? "autorisées" : "bloquées (serveur)"],
    ["Paiements réels", env.ENABLE_REAL_PAYMENTS ? "autorisés" : "bloqués (serveur)"],
    ["Notifications réelles", env.ENABLE_REAL_NOTIFICATIONS ? "autorisées" : "bloquées (serveur)"],
    ["Indexation", isIndexingAllowed(env) ? "autorisée" : "interdite (noindex)"],
    ["Supabase", isSupabaseConfigured(env) ? "configuré" : "non configuré"],
    ["Rendu serveur", formatDateTime(new Date()) + " (Africa/Dakar)"],
  ];

  return (
    <main id="contenu" tabIndex={-1}>
      <Container className="py-12">
        <header className="flex flex-col gap-4">
          <Badge tone="warning" className="self-start">
            Page interne temporaire — non commerciale
          </Badge>
          <h1 className="text-4xl font-semibold">Laboratoire technique</h1>
          <p className="max-w-[var(--container-prose)] text-fg-muted">
            Vérification de l&apos;environnement et des fondations du design system. Toutes les
            valeurs graphiques sont <strong>provisoires</strong> tant qu&apos;elles ne sont pas
            validées.
          </p>
        </header>

        <LabSection id="lab-env" title="État de l'environnement">
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2" data-testid="env-status">
            {status.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b border-line py-2">
                <dt className="text-fg-muted">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        </LabSection>

        <LabSection
          id="lab-logos"
          title="Système de marque (reconstruction vectorielle provisoire)"
        >
          <p className="max-w-[var(--container-prose)] text-sm text-fg-muted">
            Toutes les déclinaisons dérivent d&apos;une géométrie unique et héritent de la couleur
            de texte de leur surface. Non approuvées par CIS-TECH.
          </p>
          <div className="grid gap-6 lg:grid-cols-2">
            {(["light", "dark"] as const).map((tone) => (
              <div
                key={tone}
                {...(tone === "dark" ? { "data-surface": "dark" } : {})}
                className="flex min-w-0 flex-col items-center gap-8 rounded-lg border border-line p-6 sm:p-8"
                data-testid={`brand-${tone}`}
              >
                <Logo variant="full-signature" height={150} />
                <Logo context="header-desktop" />
                {/* Rangée repliable : sur 393 px (iPhone), elle débordait de 19 px sous WebKit. */}
                <div className="flex flex-wrap items-end justify-center gap-6 sm:gap-8">
                  <Logo variant="compact" height={96} />
                  <Logo context="loader" />
                  <Logo variant="symbol" height={32} />
                  <Logo variant="symbol" height={20} />
                </div>
              </div>
            ))}
          </div>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {Object.entries(BRAND_MARKS).map(([id, mark]) => (
              <li key={id} className="flex justify-between gap-4 border-b border-line py-1.5">
                <span>
                  {mark.label} <code className="text-fg-subtle">{mark.viewBox}</code>
                </span>
                <Badge tone="neutral">{mark.status}</Badge>
              </li>
            ))}
          </ul>
        </LabSection>

        <LabSection id="lab-type" title="Typographie">
          <p className="text-sm text-fg-muted">
            Titres : Space Grotesk · Interface : Manrope (SIL OFL 1.1)
          </p>
          <div className="flex flex-col gap-3">
            {TYPE_SCALE.map((step) => (
              <p
                key={step}
                className="truncate font-display"
                style={{ fontSize: `var(--text-${step})` }}
              >
                <span className="mr-4 font-sans text-xs text-fg-subtle">{step}</span>
                Écouteurs, batteries & chargeurs — à portée de main
              </p>
            ))}
            <p className="max-w-[var(--container-prose)]">
              Texte courant Inter : livraison à Dakar, paiement à la livraison, assistance WhatsApp.
              Caractères spéciaux : é è ê à ç ô œ « » — 1 250 000 F CFA.
            </p>
          </div>
        </LabSection>

        <LabSection id="lab-colors" title="Tokens de couleur">
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {SWATCHES.map(([token, label]) => (
              <li key={token} className="flex flex-col gap-2">
                <span
                  className="h-16 rounded-md border border-line"
                  style={{ backgroundColor: `var(${token})` }}
                  aria-hidden="true"
                />
                <span className="text-sm font-medium">{label}</span>
                <code className="text-xs text-fg-muted">{token}</code>
              </li>
            ))}
          </ul>
        </LabSection>

        <LabSection id="lab-components" title="Composants de base">
          <InteractionDemo />
          <div className="flex flex-wrap gap-2">
            <Badge>Neutre</Badge>
            <Badge tone="inverse">Nouveau</Badge>
            <Badge tone="success">En stock</Badge>
            <Badge tone="warning">Stock limité</Badge>
            <Badge tone="danger">Rupture</Badge>
            <Badge tone="info">Info</Badge>
            <Badge tone="demo">Démo</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Price amount={toXof(12500)} fictitious />
            <Price amount={toXof(9900)} compareAt={toXof(14900)} fictitious />
          </div>
          <div className="grid max-w-md gap-3">
            <Skeleton className="aspect-[4/3] w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </LabSection>

        <LabSection id="lab-icons" title="Iconographie (Lucide)">
          <ul className="flex flex-wrap gap-6 text-fg" aria-label="Icônes">
            {[Search, Truck, ShieldCheck, Headphones, Check, ChevronRight].map((Icon) => (
              <li key={Icon.displayName}>
                <Icon aria-hidden="true" className="size-6" strokeWidth={1.75} />
              </li>
            ))}
          </ul>
        </LabSection>

        <LabSection id="lab-motion" title="Mouvement">
          <MotionProvider>
            <MotionDemo />
          </MotionProvider>
        </LabSection>

        <LabSection id="lab-responsive" title="Responsive">
          <p className="font-medium" data-testid="breakpoint">
            Point de rupture actif : <span className="sm:hidden">base (&lt; 640 px)</span>
            <span className="hidden sm:inline md:hidden">sm</span>
            <span className="hidden md:inline lg:hidden">md</span>
            <span className="hidden lg:inline xl:hidden">lg</span>
            <span className="hidden xl:inline 2xl:hidden">xl</span>
            <span className="hidden 2xl:inline">2xl</span>
          </p>
        </LabSection>
      </Container>
      <Section surface="dark">
        <Container className="flex flex-col items-start gap-4">
          <h2 className="text-3xl font-semibold">Surface sombre</h2>
          <p className="text-fg-muted">
            Les tokens sémantiques basculent via data-surface=&quot;dark&quot;.
          </p>
          <Logo context="footer" />
        </Container>
      </Section>
    </main>
  );
}
