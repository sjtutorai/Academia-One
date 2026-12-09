import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { MOTION_EASE } from '../../lib/motion';
import { SJ_LOGO_URL, SJ_LOGO_FALLBACK_URL } from './BrandLogo';

const PRELOADER_SESSION_KEY = 'sj_academia_preloader_shown_v1';

/**
 * Branded Initial Splash Screen (runs once per session on initial app load).
 * Displays SJ logo centered with animated circular gradient ring, rotating light highlight,
 * gradient wordmark reveal, and smooth spectrum progress bar before fading into the app.
 */
export function SJBrandPreloader() {
  const prefersReducedMotion = useReducedMotion();
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
      return !sessionStorage.getItem(PRELOADER_SESSION_KEY);
    } catch {
      return false;
    }
  });
  const [imgStage, setImgStage] = useState<'primary' | 'fallback' | 'text'>('primary');

  const dismiss = () => {
    try {
      sessionStorage.setItem(PRELOADER_SESSION_KEY, '1');
    } catch {
      // ignore storage failure
    }
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    if (prefersReducedMotion) {
      dismiss();
      return;
    }
    const timer = window.setTimeout(dismiss, 1150);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [visible, prefersReducedMotion]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="sj-brand-preloader"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.015 }}
          transition={{ duration: 0.36, ease: MOTION_EASE.out }}
          onClick={dismiss}
          role="status"
          aria-label="Loading SJ Academia One"
          className="fixed inset-0 z-[100] bg-[#070B18] text-white flex flex-col items-center justify-center px-6 select-none cursor-pointer"
        >
          {/* Ambient radial halo */}
          <div
            className="absolute w-72 h-72 rounded-full opacity-30 blur-3xl pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(0,212,255,0.45) 0%, rgba(168,85,247,0.3) 48%, rgba(255,107,0,0.18) 78%, transparent 100%)',
            }}
            aria-hidden="true"
          />

          <div className="relative flex flex-col items-center text-center">
            {/* Circular Gradient Ring + Rotating Light Sweep around Centered SJ Logo */}
            <motion.div
              initial={{ opacity: 0, scale: 0.86 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: MOTION_EASE.out }}
              className="relative w-28 h-28 flex items-center justify-center"
            >
              {/* Rotating gradient light ring */}
              <div
                className="absolute inset-0 rounded-full p-[2.5px] animate-ring-spin"
                style={{
                  background:
                    'conic-gradient(from 0deg, #00D4FF, #2563EB, #A855F7, #FF6B00, rgba(255,255,255,0.08) 72%, #00D4FF)',
                }}
                aria-hidden="true"
              >
                <div className="w-full h-full rounded-full bg-[#070B18]" />
              </div>

              {/* Inner subtle ring glow */}
              <div className="relative z-10 w-20 h-20 rounded-full bg-[#0B1128] border border-indigo-500/30 flex items-center justify-center shadow-[0_0_28px_rgba(37,99,235,0.35)]">
                {imgStage !== 'text' ? (
                  <motion.img
                    src={imgStage === 'primary' ? SJ_LOGO_URL : SJ_LOGO_FALLBACK_URL}
                    alt="SJ Academia One"
                    referrerPolicy="no-referrer"
                    onError={() => setImgStage((prev) => (prev === 'primary' ? 'fallback' : 'text'))}
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.42, delay: 0.08, ease: MOTION_EASE.out }}
                    className="w-14 h-14 object-contain drop-shadow-[0_4px_14px_rgba(0,212,255,0.32)]"
                    draggable={false}
                  />
                ) : (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, ease: MOTION_EASE.out }}
                    className="font-display text-2xl font-extrabold sj-spectrum-text tracking-tight"
                  >
                    SJ
                  </motion.span>
                )}
              </div>
            </motion.div>

            {/* Brand Title + Subtitle Gradient Reveal */}
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.16, ease: MOTION_EASE.out }}
              className="mt-6 text-2xl sm:text-3xl font-extrabold font-display tracking-tight"
            >
              <span className="sj-spectrum-text">SJ</span>{' '}
              <span className="text-white">Academia One</span>
            </motion.h2>

            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.28, ease: MOTION_EASE.out }}
              className="mt-1.5 text-xs sm:text-sm font-medium text-slate-300 tracking-wide"
            >
              Smart School Management System
            </motion.p>

            {/* Thin Animated Loading Progress Bar */}
            <div className="mt-6 w-52 h-1 rounded-full bg-slate-800/90 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.95, delay: 0.12, ease: MOTION_EASE.out }}
                className="h-full w-full origin-left sj-spectrum-bar rounded-full"
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
