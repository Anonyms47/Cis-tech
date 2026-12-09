"use client";

import { m, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

import { transitions } from "@/lib/motion/presets";

interface RevealProps {
  children: ReactNode;
  /** `fade-up` (défaut) ou `fade` (sans déplacement). */
  effect?: "fade-up" | "fade";
  /** Délai en secondes. */
  delay?: number;
  className?: string;
}

/**
 * Apparition progressive à l'entrée dans le viewport (une seule fois).
 * Avec la réduction des animations, le contenu est affiché immédiatement.
 * Aucun décalage de mise en page : seuls opacity/transform sont animés.
 */
export function Reveal({ children, effect = "fade-up", delay = 0, className }: RevealProps) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return <div className={className}>{children}</div>;
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: effect === "fade" ? 0 : 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ ...transitions.enter, delay }}
    >
      {children}
    </m.div>
  );
}
