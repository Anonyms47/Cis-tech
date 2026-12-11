import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { SITE } from "@/config/site";
import { getCatalogObservedAt, getCategoryTree } from "@/features/catalog/server/catalog";
import { formatDate } from "@/lib/locale/dates";

export async function SiteFooter({ demo }: { demo: boolean }) {
  const [tree, observedAt] = await Promise.all([getCategoryTree(), getCatalogObservedAt()]);
  return (
    <footer data-surface="dark" className="bg-background pb-24 text-fg md:pb-0">
      <div className="mx-auto grid max-w-[var(--container-max)] gap-12 px-[var(--gutter)] py-16 md:grid-cols-[1.2fr_2fr]">
        <div className="flex flex-col gap-6">
          <Logo variant="full-signature" height={128} />
          <p className="max-w-sm text-sm text-fg-muted">
            {demo ? SITE.disclaimer : `${SITE.tagline}. Accessoires tech à Dakar.`}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          <div>
            <h2 className="mb-4 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              Boutique
            </h2>
            <ul className="flex flex-col gap-2 text-sm">
              {tree.map((u) => (
                <li key={u.slug}>
                  <Link
                    href={`/boutique?univers=${u.slug}`}
                    className="text-fg-muted hover:text-fg"
                  >
                    {u.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/collections" className="text-fg-muted hover:text-fg">
                  Collections
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="mb-4 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              Services
            </h2>
            <ul className="flex flex-col gap-2 text-sm">
              <li>
                <Link href="/finder" className="text-fg-muted hover:text-fg">
                  Trouver ma tech
                </Link>
              </li>
              <li>
                <Link href="/favoris" className="text-fg-muted hover:text-fg">
                  Favoris
                </Link>
              </li>
              <li>
                <Link href="/suivi" className="text-fg-muted hover:text-fg">
                  Suivre une commande
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="mb-4 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              {demo ? "Cette démonstration" : "CIS-TECH"}
            </h2>
            <ul className="flex flex-col gap-2 text-sm">
              <li>
                <Link href="/a-propos" className="text-fg-muted hover:text-fg">
                  {demo ? "À propos et sources" : "À propos"}
                </Link>
              </li>
              {demo ? (
                <li>
                  <a
                    href={SITE.officialSiteUrl}
                    rel="noopener noreferrer external"
                    target="_blank"
                    className="text-fg-muted hover:text-fg"
                  >
                    Site officiel CIS-TECH<span className="sr-only"> (nouvel onglet)</span> ↗
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-[var(--container-max)] flex-col gap-2 px-[var(--gutter)] py-6 text-xs text-fg-subtle sm:flex-row sm:justify-between">
          {demo ? (
            <p>
              {observedAt
                ? `Catalogue et prix relevés sur le site public de CIS-TECH le ${formatDate(observedAt)}.`
                : "Catalogue non relevé."}{" "}
              Stocks, livraisons et commandes simulés.
            </p>
          ) : (
            <p>
              © {new Date().getFullYear()} {SITE.brandName}. Prix en F CFA.
            </p>
          )}
          {demo ? <p>Conception : {SITE.agency}</p> : null}
        </div>
      </div>
    </footer>
  );
}
