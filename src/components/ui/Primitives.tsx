import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Info,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import {
  getModalBackdropVariants,
  getModalDialogVariants,
  getToastVariants,
  MOTION_DURATION,
  MOTION_EASE,
} from '../../lib/motion';
import { AnimatedProgressBar, CountUpNumber } from './MotionPrimitives';

// ============================================================================
// Toast Feedback System (Animated Slide/Fade + Longer Error Persistence)
// ============================================================================
interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

const ToastContext = createContext<{
  pushToast: (type: ToastItem['type'], message: string) => void;
}>({ pushToast: () => undefined });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const prefersReducedMotion = useReducedMotion();
  const toastVariants = getToastVariants(prefersReducedMotion);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    const duration = type === 'error' ? 7500 : type === 'warning' ? 6000 : 4500;
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-5 right-3 sm:right-5 z-50 flex flex-col gap-2.5 max-w-md w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2.5rem)] pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              variants={toastVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              role={t.type === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto flex items-start gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg rounded-xl px-4 py-3 text-sm text-slate-800 dark:text-slate-100"
            >
              {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />}
              {t.type === 'error' && <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />}
              {t.type === 'warning' && <AlertTriangle className="w-4 h-4 text-yellow-600 dark:text-yellow-400 shrink-0 mt-0.5" />}
              {t.type === 'info' && <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />}
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded transition-colors cursor-pointer"
                aria-label="Dismiss message"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// ============================================================================
// Official 4-Color Google "G" Mark (Blue, Red, Yellow, Green)
// ============================================================================
export function GoogleLogo({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

// ============================================================================
// Buttons (Micro-interaction Hover Lift/Scale, Click Compression, Spinner)
// ============================================================================
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'navy' | 'secondary' | 'danger' | 'success' | 'warning' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-all duration-200 ease-out hover:-translate-y-[1px] active:scale-[0.97] active:translate-y-0 disabled:hover:translate-y-0 disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer';
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-blue-600 text-white hover:bg-blue-700 hover:shadow-md hover:shadow-blue-600/20',
    navy: 'bg-[#0B1128] dark:bg-blue-600 text-white hover:bg-[#131D42] dark:hover:bg-blue-500 hover:shadow-md',
    secondary:
      'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-blue-50/40 dark:hover:bg-slate-700/80 hover:border-blue-300 dark:hover:border-slate-600 hover:shadow-xs',
    danger: 'bg-red-600 text-white hover:bg-red-700 hover:shadow-md hover:shadow-red-600/20',
    success: 'bg-green-600 text-white hover:bg-green-700 hover:shadow-md hover:shadow-green-600/20',
    warning: 'bg-amber-400 text-slate-950 hover:bg-amber-500 hover:shadow-md',
    ghost: 'text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-cyan-300 hover:bg-blue-50/70 dark:hover:bg-slate-800',
  };
  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'text-xs px-3 py-1.5 min-h-[34px]',
    md: 'text-sm px-4 py-2 min-h-[40px]',
    lg: 'text-sm px-6 py-3 min-h-[44px]',
  };
  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

// ============================================================================
// Semantic Status Indicator (Zero-Pill Text Discipline with Explicit Label)
// ============================================================================
export function StatusText({ status }: { status: string }) {
  const normalized = (status || '').toLowerCase();
  let color = 'text-slate-600 dark:text-slate-400';
  if (['active', 'published', 'present', 'completed', 'paid_manual', 'converted', 'approved'].includes(normalized)) {
    color = 'text-green-700 dark:text-green-400';
  } else if (
    [
      'trial',
      'late',
      'half_day',
      'draft',
      'pending',
      'under_review',
      'more_info_required',
      'grace_readonly',
      'needs_correction',
      'maintenance',
      'on_leave',
      'contacted',
      'scheduled',
      'teacher_pending',
      'coordinator_pending',
      'principal_pending',
    ].includes(normalized)
  ) {
    color = 'text-amber-700 dark:text-amber-400';
  } else if (
    ['suspended', 'expired', 'absent', 'overdue', 'cancelled', 'withdrawn', 'rejected', 'inactive', 'archived', 'dismissed'].includes(
      normalized,
    )
  ) {
    color = 'text-red-700 dark:text-red-400';
  } else if (['reviewed', 'submitted', 'promoted', 'transferred', 'new'].includes(normalized)) {
    color = 'text-blue-700 dark:text-cyan-400';
  }

  const label = status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return <span className={`text-xs font-semibold tracking-tight transition-colors duration-200 ${color}`}>{label}</span>;
}

// ============================================================================
// Single-Elevation Metric Card (Count-Up + Hover Elevation + Spectrum Accent)
// ============================================================================
export function StatCard({
  label,
  value,
  subtext,
  tone = 'default',
  progressPct,
  delayIndex = 0,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'default' | 'blue' | 'cyan' | 'violet' | 'sunset' | 'green' | 'yellow' | 'red' | 'teal' | 'amber';
  progressPct?: number;
  delayIndex?: number;
}) {
  const prefersReducedMotion = useReducedMotion();

  const valColor =
    tone === 'blue'
      ? 'text-blue-700 dark:text-blue-400'
      : tone === 'cyan' || tone === 'teal'
        ? 'text-sky-700 dark:text-cyan-400'
        : tone === 'violet'
          ? 'text-purple-700 dark:text-purple-400'
          : tone === 'sunset' || tone === 'yellow' || tone === 'amber'
            ? 'text-amber-700 dark:text-amber-400'
            : tone === 'green'
              ? 'text-green-700 dark:text-emerald-400'
              : tone === 'red'
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-[#0B1128] dark:text-slate-100';

  const topAccent =
    tone === 'blue'
      ? 'bg-blue-600'
      : tone === 'cyan' || tone === 'teal'
        ? 'bg-cyan-500'
        : tone === 'violet'
          ? 'bg-purple-600'
          : tone === 'sunset' || tone === 'yellow' || tone === 'amber'
            ? 'bg-gradient-to-r from-amber-400 to-orange-500'
            : tone === 'green'
              ? 'bg-green-600'
              : tone === 'red'
                ? 'bg-rose-600'
                : 'bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600';

  const numericMatch = typeof value === 'string' ? value.match(/^(\d+(?:\.\d+)?)(%?)$/) : null;
  const renderedValue =
    typeof value === 'number' ? (
      <CountUpNumber value={value} inViewOnly={false} duration={0.75} />
    ) : numericMatch ? (
      <CountUpNumber
        value={Number(numericMatch[1])}
        suffix={numericMatch[2]}
        decimals={numericMatch[1].includes('.') ? 1 : 0}
        inViewOnly={false}
        duration={0.75}
      />
    ) : (
      value
    );

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={prefersReducedMotion ? undefined : { y: -2 }}
      transition={{
        duration: prefersReducedMotion ? 0.1 : MOTION_DURATION.card,
        delay: prefersReducedMotion ? 0 : Math.min(delayIndex, 8) * 0.045,
        ease: MOTION_EASE.out,
      }}
      className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:border-blue-300 dark:hover:border-cyan-500/40 hover:shadow-md"
    >
      <div className={`h-1 w-full transition-opacity duration-200 group-hover:opacity-100 opacity-90 ${topAccent}`} aria-hidden="true" />
      <div className="p-5 flex flex-col justify-between gap-2 flex-1">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <p className={`text-2xl font-bold font-display tabular-nums tracking-tight ${valColor}`}>
          {renderedValue}
        </p>
        {typeof progressPct === 'number' && (
          <div className="pt-1">
            <AnimatedProgressBar
              percent={progressPct}
              barClassName={topAccent}
              heightClassName="h-1"
              inViewOnly={false}
            />
          </div>
        )}
        {subtext && <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{subtext}</p>}
      </div>
    </motion.div>
  );
}

// ============================================================================
// Modal & Confirmation Dialog (Backdrop Blur + Fade + Scale + Focus Return)
// ============================================================================
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    // Focus dialog once on initial open only; never steal focus on parent re-renders
    const timer = window.setTimeout(() => {
      if (dialogRef.current && !dialogRef.current.contains(document.activeElement)) {
        dialogRef.current.focus();
      }
    }, 30);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      previousFocusRef.current?.focus?.();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={getModalBackdropVariants(prefersReducedMotion)}
          initial="initial"
          animate="animate"
          exit="exit"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            variants={getModalDialogVariants(prefersReducedMotion)}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl shadow-2xl w-full ${maxWidth} max-h-[92dvh] sm:max-h-[90dvh] flex flex-col focus:outline-none safe-bottom text-slate-900 dark:text-slate-100`}
          >
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="min-w-0">
                <h2 id="modal-title" className="text-base font-bold font-display text-slate-900 dark:text-white">
                  {title}
                </h2>
                {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 -mr-1.5 -mt-1"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto touch-scroll">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  warning,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  warning?: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
      {warning && (
        <div className="mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/80 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
          {warning}
        </div>
      )}
      <div className="mt-6 flex items-center justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
          {busy ? 'Processing…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

// ============================================================================
// Loading Skeletons & Empty State
// ============================================================================
export function SkeletonCardGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/2" />
          <div className="h-7 bg-slate-200/70 dark:bg-slate-700 rounded w-2/5" />
          <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden animate-pulse">
      <div className="h-10 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800" />
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-4 px-5 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, c) => (
              <div key={c} className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-3/4" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-12 text-center">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button variant="primary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Pagination Controls
// ============================================================================
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (next: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-4 pt-4 text-xs text-slate-500 dark:text-slate-400">
      <span className="tabular-nums">
        Page {page} of {totalPages} · {totalItems} records
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Previous
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}
