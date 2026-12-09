/** Lien d'évitement : premier élément focalisable, visible au focus clavier. */
export function SkipLink({ targetId = "contenu" }: { targetId?: string }) {
  return (
    <a
      href={`#${targetId}`}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-toast)] focus:rounded-md focus:bg-interactive focus:px-4 focus:py-3 focus:text-on-interactive"
    >
      Aller au contenu principal
    </a>
  );
}
