"use client";

import { useReducedMotion } from "motion/react";

import { Reveal } from "@/components/animations/reveal";

export function MotionDemo() {
  const reduced = useReducedMotion();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm" data-testid="reduced-motion-state">
        Préférence « réduire les animations » :{" "}
        <strong>{reduced ? "activée — animations neutralisées" : "désactivée"}</strong>
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 0.08, 0.16].map((delay, i) => (
          <Reveal
            key={delay}
            delay={delay}
            className="rounded-lg border border-line bg-surface p-6"
          >
            <p className="font-display text-xl font-semibold">Apparition {i + 1}</p>
            <p className="text-sm text-fg-muted">opacity + transform uniquement</p>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
