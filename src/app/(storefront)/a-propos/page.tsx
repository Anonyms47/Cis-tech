import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "@/components/layout/container";
import { getServerEnv } from "@/config/env.server";
import { SITE } from "@/config/site";
import {
  getCatalogObservedAt,
  listCollections,
  listProducts,
} from "@/features/catalog/server/catalog";
import { formatDate } from "@/lib/locale/dates";

export function generateMetadata(): Metadata {
  return getServerEnv().DEMO_MODE
    ? {
        title: "À propos et sources",
        description:
          "Ce qu'est cette démonstration, d'où viennent ses données et ce qui y est simulé.",
      }
    : {
        title: "À propos",
        description: `${SITE.brandName}, accessoires technologiques à Dakar.`,
      };
}

/** Version publique (hors démonstration) : les annonces de CIS-TECH, sans mention de source. */
function PublicAbout({ productCount }: { productCount: number }) {
  return (
    <>
      <section data-surface="dark" className="bg-background text-fg">
        <Container className="flex flex-col gap-6 py-12 sm:py-20">
          <p className="flex items-center gap-3 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            <span aria-hidden="true" className="h-px w-8 bg-accent" />À propos
          </p>
          <h1 className="max-w-3xl font-display text-4xl font-medium sm:text-5xl">
            {SITE.tagline}.
          </h1>
          <p className="max-w-2xl text-fg-muted sm:text-lg">
            {SITE.brandName} propose à Dakar une sélection de {productCount} accessoires
            technologiques : écouteurs et casques, batteries externes, chargeurs, lampes selfie,
            coques et gadgets.
          </p>
        </Container>
      </section>
      <Container className="flex flex-col gap-4 py-12 sm:py-16">
        <h2 className="font-display text-2xl font-semibold">Nos engagements</h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-fg-muted">
          {REPORTED_CLAIMS.map((claim) => (
            <li key={claim}>{claim}</li>
          ))}
        </ul>
        <p>
          <Link href="/boutique" className="font-semibold text-fg underline underline-offset-4">
            Découvrir la boutique
          </Link>
        </p>
      </Container>
    </>
  );
}

/** Annonces relevées sur le site officiel : reproduites comme annonces, jamais comme faits vérifiés. */
const REPORTED_CLAIMS = [
  "Livraison rapide et gratuite à Dakar",
  "Paiement à la livraison",
  "Commandes via WhatsApp",
  "Produits annoncés testés et vérifiés",
];

const SIMULATED = [
  "Les niveaux de stock (CIS-TECH n'en publie aucun) : marqués « stock simulé ».",
  "Les zones, frais et délais de livraison : marqués « [DÉMO] ».",
  "Les commandes : enregistrées comme fictives, transmises à personne.",
  "Le paiement à la livraison : aucun encaissement.",
  "Les messages WhatsApp : préparés et copiables, jamais envoyés à CIS-TECH.",
];

export default async function AboutPage() {
  const [observedAt, listing, collections] = await Promise.all([
    getCatalogObservedAt(),
    listProducts({}),
    listCollections(),
  ]);
  if (!getServerEnv().DEMO_MODE) return <PublicAbout productCount={listing.total} />;
  return (
    <>
      <section data-surface="dark" className="bg-background text-fg">
        <Container className="flex flex-col gap-6 py-12 sm:py-20">
          <p className="flex items-center gap-3 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            <span aria-hidden="true" className="h-px w-8 bg-accent" />À propos et sources
          </p>
          <h1 className="max-w-3xl font-display text-4xl font-medium sm:text-5xl">
            Une proposition, pas le site officiel.
          </h1>
          <p className="max-w-2xl text-fg-muted sm:text-lg">
            Ce site est une proposition de conception indépendante réalisée par Drifty pour
            CIS-TECH, boutique d&apos;accessoires technologiques à Dakar. Il n&apos;est ni approuvé
            ni exploité par CIS-TECH.
          </p>
        </Container>
      </section>

      <Container className="grid gap-12 py-12 sm:py-16 lg:grid-cols-2">
        <section aria-labelledby="reel" className="flex flex-col gap-4">
          <h2 id="reel" className="font-display text-2xl font-semibold">
            Ce qui vient du site officiel
          </h2>
          <p className="text-fg-muted">
            {listing.total} produits et {collections.length} collections ont été relevés en lecture
            seule sur les pages publiques de{" "}
            <a
              href={SITE.officialSiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-fg underline underline-offset-4"
            >
              cis-tech.store<span className="sr-only"> (nouvel onglet)</span>
            </a>
            {observedAt ? `, le ${formatDate(observedAt)}` : ""} : noms, prix en F CFA,
            descriptions, variantes, photos et catégories, avec leur source. Les prix ont pu changer
            depuis.
          </p>
          <p className="text-fg-muted">
            Aucune caractéristique technique n&apos;a été déduite d&apos;une photo. Les
            compatibilités affichées sont celles proposées au choix sur le site officiel
            (déclaration du vendeur, non testée).
          </p>
        </section>

        <section aria-labelledby="annonces" className="flex flex-col gap-4">
          <h2 id="annonces" className="font-display text-2xl font-semibold">
            Annoncé par CIS-TECH, à confirmer
          </h2>
          <ul className="flex flex-col gap-2">
            {REPORTED_CLAIMS.map((claim) => (
              <li key={claim} className="flex gap-3 border-b border-line pb-2">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rotate-45 bg-fg" />
                <span>
                  {claim}
                  <span className="text-fg-muted"> · annonce non vérifiée</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="simule" className="flex flex-col gap-4 lg:col-span-2">
          <h2 id="simule" className="font-display text-2xl font-semibold">
            Ce qui est simulé ici
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {SIMULATED.map((item) => (
              <li key={item} className="chamfer bg-surface-muted p-5 text-sm">
                {item}
              </li>
            ))}
          </ul>
          <p className="text-sm text-fg-muted">
            N&apos;indique jamais tes vraies coordonnées dans une commande de démonstration. Pour
            acheter un produit, adresse-toi directement à CIS-TECH via son{" "}
            <a
              href={SITE.officialSiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-fg underline underline-offset-4"
            >
              site officiel<span className="sr-only"> (nouvel onglet)</span>
            </a>
            .
          </p>
        </section>

        <p className="text-sm text-fg-muted lg:col-span-2">
          Tu as passé une commande de démonstration ?{" "}
          <Link href="/suivi" className="font-medium text-fg underline underline-offset-4">
            Suivre une commande
          </Link>
        </p>
      </Container>
    </>
  );
}
