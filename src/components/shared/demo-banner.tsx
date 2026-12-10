import { SITE } from "@/config/site";

/**
 * Bandeau permanent identifiant la démonstration comme NON OFFICIELLE.
 * Rendu côté serveur, non masquable : il doit apparaître sur toutes les pages
 * tant que DEMO_MODE est actif.
 */
export function DemoBanner() {
  return (
    <div
      role="note"
      aria-label="Avertissement de démonstration"
      className="relative z-[var(--z-demo-banner)] bg-demo px-4 py-2 pt-[max(0.5rem,var(--safe-top))] text-center text-xs leading-snug text-on-demo sm:text-sm"
      data-testid="demo-banner"
    >
      <strong className="font-semibold">Démonstration non officielle.</strong>{" "}
      <span className="sm:hidden">
        Proposition Drifty, sans lien officiel avec CIS-TECH ; stocks et commandes simulés.
      </span>
      <span className="max-sm:hidden">{SITE.disclaimer}</span>
    </div>
  );
}
