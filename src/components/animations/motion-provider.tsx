"use client";

import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/**
 * Fournisseur global du système d'animations :
 *  - LazyMotion + `domAnimation` : charge uniquement les fonctionnalités nécessaires
 *    (composants `m.*`), ce qui réduit le JavaScript client ;
 *  - `strict` interdit l'usage accidentel des composants `motion.*` complets ;
 *  - `reducedMotion="user"` respecte `prefers-reduced-motion`.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
