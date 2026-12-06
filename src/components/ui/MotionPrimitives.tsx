import React, { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import {
  getDirectionalRevealVariants,
  MOTION_DURATION,
  MOTION_EASE,
  VIEWPORT_ONCE,
} from '../../lib/motion';

/**
 * Animated numeric counter that smoothly eases from 0 -> target once visible.
 */
export function CountUpNumber({
  value,
  duration = 0.85,
  prefix = '',
  suffix = '',
  decimals = 0,
  className = '',
  inViewOnly = true,
}: {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
  inViewOnly?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const isInView = useInView(ref, { once: true, amount: 0.2 });
  const shouldStart = inViewOnly ? isInView : true;
  const [display, setDisplay] = useState(() => (prefersReducedMotion ? value : 0));

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplay(value);
      return;
    }
    if (!shouldStart) return;

    let rafId = 0;
    const startVal = 0;
    const startTime = performance.now();
    const ms = Math.max(200, duration * 1000);

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / ms);
      // easeOutExpo-like curve
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const next = startVal + (value - startVal) * eased;
      setDisplay(next);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration, shouldStart, prefersReducedMotion]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString();

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/**
 * Smooth GPU-composited progress bar using scaleX transform (0 -> value%).
 */
export function AnimatedProgressBar({
  percent,
  barClassName = 'sj-spectrum-bar',
  trackClassName = 'bg-slate-200 dark:bg-slate-800',
  heightClassName = 'h-1.5',
  delay = 0.08,
  inViewOnly = true,
}: {
  percent: number;
  barClassName?: string;
  trackClassName?: string;
  heightClassName?: string;
  delay?: number;
  inViewOnly?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div className={`w-full rounded-full overflow-hidden ${trackClassName} ${heightClassName}`}>
      <motion.div
        className={`h-full w-full origin-left rounded-full ${barClassName}`}
        initial={prefersReducedMotion ? { scaleX: clamped / 100 } : { scaleX: 0 }}
        {...(inViewOnly
          ? {
              whileInView: { scaleX: clamped / 100 },
              viewport: VIEWPORT_ONCE,
            }
          : { animate: { scaleX: clamped / 100 } })}
        transition={{
          duration: prefersReducedMotion ? 0 : 0.72,
          delay: prefersReducedMotion ? 0 : delay,
          ease: MOTION_EASE.out,
        }}
      />
    </div>
  );
}

/**
 * Animated circular progress ring (SVG pathLength) for Attendance & KPI gauges.
 */
export function AnimatedProgressRing({
  percent,
  size = 96,
  strokeWidth = 8,
  label,
  sublabel,
  strokeColor = '#2563EB',
  trackColorClass = 'stroke-slate-200 dark:stroke-slate-800',
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  strokeColor?: string;
  trackColorClass?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - clamped / 100);

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackColorClass}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={prefersReducedMotion ? { strokeDashoffset: targetOffset } : { strokeDashoffset: circumference }}
          whileInView={{ strokeDashoffset: targetOffset }}
          viewport={VIEWPORT_ONCE}
          transition={{ duration: prefersReducedMotion ? 0 : 0.9, ease: MOTION_EASE.out }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-sm font-bold font-display tabular-nums leading-none">
          {label ?? `${Math.round(clamped)}%`}
        </span>
        {sublabel && <span className="text-[10px] opacity-75 mt-0.5 leading-none">{sublabel}</span>}
      </div>
    </div>
  );
}

/**
 * Word-by-word animated headline reveal for Hero sections.
 */
export function WordRevealHeading({
  text,
  accentWords = [],
  className = '',
  style,
}: {
  text: string;
  accentWords?: string[];
  className?: string;
  style?: React.CSSProperties;
}) {
  const prefersReducedMotion = useReducedMotion();
  const words = text.split(' ');
  const accentSet = new Set(accentWords.map((w) => w.toLowerCase()));

  if (prefersReducedMotion) {
    return (
      <h1 className={className} style={style}>
        {text}
      </h1>
    );
  }

  return (
    <h1 className={className} style={style}>
      {words.map((word, idx) => {
        const clean = word.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        const isAccent = accentSet.has(clean);
        return (
          <motion.span
            key={`${word}-${idx}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.44,
              delay: 0.06 + idx * 0.065,
              ease: MOTION_EASE.out,
            }}
            className={`inline-block mr-[0.26em] last:mr-0 ${isAccent ? 'sj-spectrum-text' : ''}`}
          >
            {word}
          </motion.span>
        );
      })}
    </h1>
  );
}

/**
 * Scroll-triggered directional reveal wrapper.
 */
export function RevealBlock({
  children,
  direction = 'up',
  delay = 0,
  distance = 16,
  className = '',
}: {
  children: React.ReactNode;
  direction?: 'up' | 'down' | 'left' | 'right' | 'scale';
  delay?: number;
  distance?: number;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const variants = getDirectionalRevealVariants(direction, prefersReducedMotion, distance, delay);

  return (
    <motion.div
      variants={variants}
      initial="hidden"
      whileInView="visible"
      viewport={VIEWPORT_ONCE}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Interactive card surface with hover lift, soft shadow, and subtle gradient border accent.
 */
export function InteractiveCard({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  return (
    <motion.div
      whileHover={prefersReducedMotion ? undefined : { y: -3 }}
      transition={{ duration: MOTION_DURATION.button, ease: MOTION_EASE.out }}
      onClick={onClick}
      className={`group relative rounded-xl transition-shadow duration-200 hover:shadow-md ${className}`}
    >
      {children}
    </motion.div>
  );
}
