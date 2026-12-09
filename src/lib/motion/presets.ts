import type { Transition, Variants } from "motion/react";

import { DURATION, EASE } from "./tokens";

/**
 * Presets réutilisables. Règles :
 *  - n'animer que `opacity` et `transform` (pas de propriétés déclenchant le layout) ;
 *  - distances courtes (≤ 24 px) pour limiter l'inconfort vestibulaire ;
 *  - `MotionConfig reducedMotion="user"` neutralise les transformations si l'utilisateur
 *    a demandé la réduction des animations (voir MotionProvider).
 */
export const transitions = {
  enter: { duration: DURATION.slow, ease: EASE.enter },
  exit: { duration: DURATION.fast, ease: EASE.exit },
  standard: { duration: DURATION.base, ease: EASE.standard },
} as const satisfies Record<string, Transition>;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: transitions.enter },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transitions.enter },
};

export const staggerChildren = (stagger = 0.06): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: stagger } },
});
