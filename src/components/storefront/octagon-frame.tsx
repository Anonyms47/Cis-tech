import { cn } from "@/lib/utils/cn";

/**
 * Contour octogonal décoratif (angles à 45°, même géométrie que le chanfrein `.chamfer`),
 * avec un nœud Signal Blue : rappel discret de l'emblème, sans le reproduire.
 */
export function OctagonFrame({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 125"
      preserveAspectRatio="none"
      className={cn("pointer-events-none", className)}
      fill="none"
    >
      <path
        d="M14 0.5H86L99.5 14V111L86 124.5H14L0.5 111V14Z"
        stroke="currentColor"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      <rect
        x="84.6"
        y="-1"
        width="3"
        height="3"
        transform="rotate(45 86 0.5)"
        className="fill-accent"
      />
    </svg>
  );
}
