import type { Transition, Variants } from 'motion/react';

/**
 * Shared SJ Academia One Global Motion System
 * Durations: Micro 150-250ms | Buttons 200-300ms | Cards 300-500ms | Pages 300-450ms | Hero 600-1000ms
 * Strictly animates GPU-composited transform, opacity, filter, and SVG pathLength properties.
 */
export const MOTION_DURATION = {
  micro: 0.18,
  button: 0.22,
  standard: 0.32,
  card: 0.38,
  dialog: 0.28,
  page: 0.34,
  hero: 0.72,
} as const;

export const MOTION_EASE = {
  out: [0.16, 1, 0.3, 1] as const,
  in: [0.4, 0, 1, 1] as const,
  inOut: [0.4, 0, 0.2, 1] as const,
};

export const MOTION_SPRING = {
  smooth: { type: 'spring' as const, stiffness: 320, damping: 28, mass: 0.85 },
  snappy: { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.75 },
};

export const MOTION_DISTANCE = {
  subtle: 8,
  normal: 12,
  reveal: 18,
  stepX: 18,
} as const;

export const MOTION_STAGGER = {
  fast: 0.045,
  card: 0.065,
  hero: 0.085,
} as const;

export const TRANSITION_MICRO: Transition = {
  duration: MOTION_DURATION.micro,
  ease: MOTION_EASE.out,
};

export const TRANSITION_STANDARD: Transition = {
  duration: MOTION_DURATION.standard,
  ease: MOTION_EASE.out,
};

export const TRANSITION_DIALOG: Transition = {
  duration: MOTION_DURATION.dialog,
  ease: MOTION_EASE.out,
};

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.14,
} as const;

export function getPageEntranceVariants(reducedMotion: boolean | null): Variants {
  return {
    initial: reducedMotion ? { opacity: 0 } : { opacity: 0, y: MOTION_DISTANCE.subtle },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: reducedMotion ? 0.12 : MOTION_DURATION.page, ease: MOTION_EASE.out },
    },
    exit: reducedMotion
      ? { opacity: 0, transition: { duration: 0.08 } }
      : { opacity: 0, y: -6, transition: { duration: 0.16, ease: MOTION_EASE.in } },
  };
}

export function getModalBackdropVariants(reducedMotion: boolean | null): Variants {
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { duration: reducedMotion ? 0.1 : 0.22, ease: MOTION_EASE.out } },
    exit: { opacity: 0, transition: { duration: reducedMotion ? 0.08 : 0.18, ease: MOTION_EASE.in } },
  };
}

export function getModalDialogVariants(reducedMotion: boolean | null): Variants {
  return {
    initial: reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: { duration: reducedMotion ? 0.1 : MOTION_DURATION.dialog, ease: MOTION_EASE.out },
    },
    exit: reducedMotion
      ? { opacity: 0, transition: { duration: 0.08 } }
      : { opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.18, ease: MOTION_EASE.in } },
  };
}

export function getDrawerVariants(reducedMotion: boolean | null): Variants {
  return {
    initial: reducedMotion ? { opacity: 0 } : { x: '-100%', opacity: 0.9 },
    animate: {
      x: 0,
      opacity: 1,
      transition: { duration: reducedMotion ? 0.12 : 0.28, ease: MOTION_EASE.out },
    },
    exit: reducedMotion
      ? { opacity: 0, transition: { duration: 0.08 } }
      : { x: '-100%', opacity: 0.9, transition: { duration: 0.2, ease: MOTION_EASE.in } },
  };
}

export function getDropdownVariants(reducedMotion: boolean | null): Variants {
  return {
    initial: reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: -4 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: { duration: reducedMotion ? 0.08 : 0.18, ease: MOTION_EASE.out },
    },
    exit: reducedMotion
      ? { opacity: 0, transition: { duration: 0.08 } }
      : { opacity: 0, scale: 0.96, y: -4, transition: { duration: 0.13, ease: MOTION_EASE.in } },
  };
}

export function getToastVariants(reducedMotion: boolean | null): Variants {
  return {
    initial: reducedMotion ? { opacity: 0 } : { opacity: 0, x: 18, scale: 0.97 },
    animate: {
      opacity: 1,
      x: 0,
      scale: 1,
      transition: { duration: reducedMotion ? 0.1 : 0.24, ease: MOTION_EASE.out },
    },
    exit: reducedMotion
      ? { opacity: 0, transition: { duration: 0.08 } }
      : { opacity: 0, x: 22, transition: { duration: 0.18, ease: MOTION_EASE.in } },
  };
}

export function getWizardStepVariants(direction: number, reducedMotion: boolean | null): Variants {
  const offset = direction >= 0 ? MOTION_DISTANCE.stepX : -MOTION_DISTANCE.stepX;
  return {
    initial: reducedMotion ? { opacity: 0 } : { opacity: 0, x: offset },
    animate: {
      opacity: 1,
      x: 0,
      transition: { duration: reducedMotion ? 0.1 : 0.26, ease: MOTION_EASE.out },
    },
    exit: reducedMotion
      ? { opacity: 0, transition: { duration: 0.08 } }
      : { opacity: 0, x: -offset * 0.65, transition: { duration: 0.16, ease: MOTION_EASE.in } },
  };
}

export function getStaggerContainerVariants(
  reducedMotion: boolean | null,
  stagger: number = MOTION_STAGGER.card,
  delayChildren = 0,
): Variants {
  return {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: reducedMotion ? 0 : stagger,
        delayChildren: reducedMotion ? 0 : delayChildren,
      },
    },
  };
}

export function getStaggerItemVariants(
  reducedMotion: boolean | null,
  rise: number = MOTION_DISTANCE.reveal,
): Variants {
  return {
    hidden: reducedMotion ? { opacity: 0 } : { opacity: 0, y: rise },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: reducedMotion ? 0.12 : MOTION_DURATION.card, ease: MOTION_EASE.out },
    },
  };
}

export function getDirectionalRevealVariants(
  direction: 'up' | 'down' | 'left' | 'right' | 'scale',
  reducedMotion: boolean | null,
  distance = 18,
  delay = 0,
): Variants {
  if (reducedMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: { duration: 0.12 } },
    };
  }

  const hiddenState =
    direction === 'up'
      ? { opacity: 0, y: distance }
      : direction === 'down'
        ? { opacity: 0, y: -distance }
        : direction === 'left'
          ? { opacity: 0, x: distance }
          : direction === 'right'
            ? { opacity: 0, x: -distance }
            : { opacity: 0, scale: 0.95 };

  return {
    hidden: hiddenState,
    visible: {
      opacity: 1,
      x: 0,
      y: 0,
      scale: 1,
      transition: {
        duration: MOTION_DURATION.card,
        delay,
        ease: MOTION_EASE.out,
      },
    },
  };
}

export function getErrorShakeVariants(reducedMotion: boolean | null): Variants {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.12 } },
      exit: { opacity: 0, transition: { duration: 0.08 } },
    };
  }
  return {
    initial: { opacity: 0, y: -4, x: 0 },
    animate: {
      opacity: 1,
      y: 0,
      x: [0, -6, 6, -4, 4, 0],
      transition: {
        opacity: { duration: 0.18, ease: MOTION_EASE.out },
        y: { duration: 0.18, ease: MOTION_EASE.out },
        x: { duration: 0.36, ease: 'easeInOut' },
      },
    },
    exit: { opacity: 0, y: -4, transition: { duration: 0.14, ease: MOTION_EASE.in } },
  };
}
