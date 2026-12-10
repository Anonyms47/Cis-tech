/**
 * Image de secours : la source officielle ne publie pas de photo exploitable pour ce produit.
 * Aucune image n'est inventée ni générée ; on affiche le nom sur la plaque, sobrement.
 */
export function ProductImageFallback({ name }: { name: string }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-8 text-fg-subtle">
        <path
          d="M7 2h10l5 5v10l-5 5H7l-5-5V7z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
        />
      </svg>
      <p className="text-xs text-fg-subtle">
        Photo non disponible
        <span className="sr-only"> pour {name}</span>
      </p>
    </div>
  );
}
