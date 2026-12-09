import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { MOTION_EASE } from '../lib/motion';
import { SJ_LOGO_URL, SJ_LOGO_FALLBACK_URL } from '../components/ui/BrandLogo';

type TransitionPhase = 'idle' | 'zooming' | 'logo' | 'revealing';

interface RippleBurst {
  id: number;
  x: number;
  y: number;
  size: number;
}

interface LoginTransitionContextValue {
  phase: TransitionPhase;
  isZoomingToLogin: boolean;
  isTransitioning: boolean;
  triggerLoginTransition: (event?: React.MouseEvent<HTMLElement>, targetPath?: string) => void;
}

const LoginTransitionContext = createContext<LoginTransitionContextValue>({
  phase: 'idle',
  isZoomingToLogin: false,
  isTransitioning: false,
  triggerLoginTransition: () => undefined,
});

export function LoginTransitionProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<TransitionPhase>('idle');
  const [imgStage, setImgStage] = useState<'primary' | 'fallback' | 'text'>('primary');
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  // Safety cleanup if user navigates away mid-transition
  useEffect(() => {
    if (location.pathname !== '/login' && location.pathname !== '/sign-in' && phase === 'revealing') {
      setPhase('idle');
    }
  }, [location.pathname, phase]);

  const triggerLoginTransition = useCallback(
    (event?: React.MouseEvent<HTMLElement>, targetPath = '/login') => {
      if (event) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
          return;
        }
        event.preventDefault();
      }

      if (location.pathname === '/login' || location.pathname === '/sign-in') {
        return;
      }

      if (prefersReducedMotion) {
        navigate(targetPath);
        return;
      }

      if (phase !== 'idle') return;
      clearTimers();

      setPhase('zooming');

      const t1 = window.setTimeout(() => {
        setPhase('logo');
        navigate(targetPath, { state: { fromCinematicClick: true } });
      }, 240);

      const t2 = window.setTimeout(() => {
        setPhase('revealing');
      }, 620);

      const t3 = window.setTimeout(() => {
        setPhase('idle');
      }, 940);

      timersRef.current = [t1, t2, t3];
    },
    [clearTimers, location.pathname, navigate, phase, prefersReducedMotion],
  );

  const isOverlayVisible = phase !== 'idle';
  const isZoomingToLogin = phase === 'zooming' || phase === 'logo';

  return (
    <LoginTransitionContext.Provider
      value={{
        phase,
        isZoomingToLogin,
        isTransitioning: phase !== 'idle',
        triggerLoginTransition,
      }}
    >
      {children}

      {/* Cinematic Login Transition Veil (Page zoom-out + Cosmic darken + SJ Logo 70%->100% + Rotating Gradient Ring) */}
      <AnimatePresence>
        {isOverlayVisible && (
          <motion.div
            key="sj-login-cinematic-overlay"
            initial={{ opacity: 0 }}
            animate={{
              opacity: phase === 'revealing' ? 0 : 1,
            }}
            exit={{ opacity: 0 }}
            transition={{
              duration: phase === 'revealing' ? 0.32 : 0.24,
              ease: MOTION_EASE.out,
            }}
            className="fixed inset-0 z-[90] pointer-events-none flex flex-col items-center justify-center overflow-hidden bg-[#070B18]/92 backdrop-blur-md"
            aria-hidden="true"
          >
            {/* Soft ambient decorative gradient glows */}
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: phase === 'revealing' ? 0 : 0.36, scale: 1.08 }}
              transition={{ duration: 0.55, ease: MOTION_EASE.out }}
              className="absolute w-[380px] h-[380px] rounded-full blur-3xl"
              style={{
                background:
                  'radial-gradient(circle, rgba(0,212,255,0.42) 0%, rgba(37,99,235,0.34) 42%, rgba(168,85,247,0.28) 72%, rgba(255,107,0,0.16) 90%, transparent 100%)',
              }}
            />

            {/* Centered SJ Logo scaling smoothly from 70% to 100% inside rotating gradient ring */}
            <motion.div
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{
                opacity: phase === 'revealing' ? 0 : 1,
                scale: phase === 'logo' || phase === 'revealing' ? 1 : 0.78,
              }}
              transition={{ duration: 0.38, ease: MOTION_EASE.out }}
              className="relative flex flex-col items-center"
            >
              <div className="relative w-28 h-28 flex items-center justify-center">
                {/* Rotating gradient circular ring */}
                <div
                  className="absolute inset-0 rounded-full p-[3px] animate-ring-spin"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #00D4FF, #2563EB, #A855F7, #FF6B00, rgba(255,255,255,0.08) 74%, #00D4FF)',
                  }}
                >
                  <div className="w-full h-full rounded-full bg-[#070B18]" />
                </div>

                {/* Inner ring glow + SJ Logo */}
                <div className="relative z-10 w-20 h-20 rounded-full bg-[#0B1128] border border-cyan-400/25 flex items-center justify-center shadow-[0_0_32px_rgba(37,99,235,0.42)]">
                  {imgStage !== 'text' ? (
                    <img
                      src={imgStage === 'primary' ? SJ_LOGO_URL : SJ_LOGO_FALLBACK_URL}
                      alt="SJ Academia One"
                      referrerPolicy="no-referrer"
                      onError={() => setImgStage((prev) => (prev === 'primary' ? 'fallback' : 'text'))}
                      className="w-14 h-14 object-contain drop-shadow-[0_6px_16px_rgba(0,212,255,0.34)]"
                      draggable={false}
                    />
                  ) : (
                    <span className="font-display text-2xl font-extrabold sj-spectrum-text tracking-tight">SJ</span>
                  )}
                </div>
              </div>

              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: phase === 'logo' ? 0.92 : 0, y: 0 }}
                transition={{ duration: 0.24, ease: MOTION_EASE.out }}
                className="mt-4 text-xs font-semibold tracking-wider uppercase text-cyan-200/90"
              >
                Opening Portal Access
              </motion.p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </LoginTransitionContext.Provider>
  );
}

export function useLoginTransition() {
  return useContext(LoginTransitionContext);
}

interface LoginTriggerButtonProps {
  children: React.ReactNode;
  className?: string;
  targetPath?: string;
  onBeforeNavigate?: () => void;
  variant?: 'link' | 'solid' | 'outline';
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Interactive Login / Sign In Trigger:
 * - Compresses slightly on click (scale: 0.96)
 * - Launches a spectrum gradient ripple from pointer coordinates
 * - Shows a compact loading spinner during transition
 * - Triggers the cinematic page zoom-out into /login
 */
export function LoginTriggerButton({
  children,
  className = '',
  targetPath = '/login',
  onBeforeNavigate,
  variant = 'link',
  size = 'md',
}: LoginTriggerButtonProps) {
  const { triggerLoginTransition, isTransitioning } = useLoginTransition();
  const prefersReducedMotion = useReducedMotion();
  const [ripples, setRipples] = useState<RippleBurst[]>([]);
  const [localSpin, setLocalSpin] = useState(false);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const sizePx = Math.max(rect.width, rect.height) * 2.1;
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    const id = Date.now();

    if (!prefersReducedMotion) {
      setRipples((prev) => [...prev.slice(-2), { id, x, y, size: sizePx }]);
      setLocalSpin(true);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 650);
      window.setTimeout(() => {
        setLocalSpin(false);
      }, 750);
    }

    onBeforeNavigate?.();
    triggerLoginTransition(e, targetPath);
  };

  const baseStyle =
    variant === 'solid'
      ? 'inline-flex items-center justify-center gap-2 font-medium rounded-lg bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600 text-white shadow-sm hover:shadow-md hover:shadow-blue-600/25'
      : variant === 'outline'
        ? 'inline-flex items-center justify-center gap-2 font-medium rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-blue-50/40 dark:hover:bg-slate-700/80 hover:border-blue-300 dark:hover:border-slate-600'
        : 'inline-flex items-center justify-center gap-1.5 font-medium rounded-lg px-2.5 py-1.5';

  const sizeStyle =
    variant === 'link'
      ? ''
      : size === 'sm'
        ? 'text-xs px-3 py-1.5 min-h-[34px]'
        : size === 'lg'
          ? 'text-sm px-6 py-3 min-h-[44px]'
          : 'text-sm px-4 py-2 min-h-[40px]';

  const showSpinner = localSpin || isTransitioning;

  return (
    <motion.a
      href={targetPath}
      onClick={handleClick}
      whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
      transition={{ duration: 0.16, ease: MOTION_EASE.out }}
      className={`relative overflow-hidden select-none whitespace-nowrap shrink-0 cursor-pointer transition-colors ${baseStyle} ${sizeStyle} ${className}`}
    >
      {/* Gradient Ripple Effect */}
      {ripples.map((r) => (
        <motion.span
          key={r.id}
          initial={{ opacity: 0.55, scale: 0 }}
          animate={{ opacity: 0, scale: 1 }}
          transition={{ duration: 0.56, ease: MOTION_EASE.out }}
          style={{
            left: r.x - r.size / 2,
            top: r.y - r.size / 2,
            width: r.size,
            height: r.size,
            background:
              'radial-gradient(circle, rgba(0,212,255,0.45) 0%, rgba(37,99,235,0.35) 36%, rgba(168,85,247,0.3) 68%, rgba(255,107,0,0.22) 100%)',
          }}
          className="absolute rounded-full pointer-events-none"
          aria-hidden="true"
        />
      ))}

      <span className="relative z-10 inline-flex items-center gap-1.5">
        <AnimatePresence mode="wait" initial={false}>
          {showSpinner && (
            <motion.span
              key="login-btn-spin"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.14 }}
              className="inline-flex"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            </motion.span>
          )}
        </AnimatePresence>
        <span>{children}</span>
      </span>
    </motion.a>
  );
}
