import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Eye,
  EyeOff,
  Lock,
  ArrowLeft,
  ShieldAlert,
  CheckCircle2,
  Mail,
  RefreshCw,
  LogOut,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import {
  applyActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { ThemeToggleButton, useTheme } from '../contexts/ThemeContext';
import { ROLE_HOME_ROUTES, ROLE_LABELS } from '../lib/permissions';
import {
  getErrorShakeVariants,
  MOTION_EASE,
  MOTION_SPRING,
} from '../lib/motion';
import { Button, GoogleLogo, useToast } from '../components/ui/Primitives';
import { BrandLogo, SJ_LOGO_URL, SJ_LOGO_FALLBACK_URL } from '../components/ui/BrandLogo';
import type { PlatformUser } from '../types/models';

// ============================================================================
// Cinematic Unified Login Page (Email/Username + Password + Google SSO)
// ============================================================================
export function SignInPage() {
  const { signInUnified, signInGoogle } = useAuth();
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { pushToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const resolvePostLoginRoute = React.useCallback(
    (role: keyof typeof ROLE_HOME_ROUTES) => {
      const requestedFrom = (location.state as { from?: string } | null)?.from;
      const rolePrefix = `/${role.replace('_', '-')}/`;
      if (
        typeof requestedFrom === 'string' &&
        requestedFrom.startsWith(rolePrefix) &&
        !requestedFrom.includes('//')
      ) {
        return requestedFrom;
      }
      return ROLE_HOME_ROUTES[role];
    },
    [location.state],
  );

  const [searchParams] = useSearchParams();
  const passwordJustReset = searchParams.get('reset') === 'success';
  const cameFromCinematicClick = Boolean(
    (location.state as { fromCinematicClick?: boolean } | null)?.fromCinematicClick,
  );

  // Brief centered 70%->100% SJ logo & rotating ring beat when directly landing on /login
  const [entranceReady, setEntranceReady] = useState<boolean>(() =>
    Boolean(cameFromCinematicClick || passwordJustReset || prefersReducedMotion),
  );

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [focusedField, setFocusedField] = useState<'identifier' | 'password' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [needsEmailSetup, setNeedsEmailSetup] = useState(false);

  // Only populated AFTER genuine Firebase authentication & verification confirmation
  const [authSuccessUser, setAuthSuccessUser] = useState<PlatformUser | null>(null);
  const [logoImgStage, setLogoImgStage] = useState<'primary' | 'fallback' | 'text'>('primary');

  useEffect(() => {
    if (entranceReady) return;
    const t = window.setTimeout(() => setEntranceReady(true), 440);
    return () => window.clearTimeout(t);
  }, [entranceReady]);

  // Brief post-authentication welcome animation, then route cleanly to verified portal
  useEffect(() => {
    if (!authSuccessUser) return;
    const delay = prefersReducedMotion ? 0 : 720;
    const t = window.setTimeout(() => {
      navigate(resolvePostLoginRoute(authSuccessUser.role), { replace: true });
    }, delay);
    return () => window.clearTimeout(t);
  }, [authSuccessUser, navigate, prefersReducedMotion, resolvePostLoginRoute]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || googleSubmitting || authSuccessUser) return;
    setError('');
    setNeedsEmailSetup(false);
    if (!identifier.trim() || !password) {
      setError('Enter both your username or email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await signInUnified(identifier, password);
      if (!res.ok) {
        setError(res.error || 'Invalid credentials.');
        if (res.needsEmailAuthSetup) setNeedsEmailSetup(true);
        return;
      }
      if (res.profile) {
        if (res.needsEmailVerification) {
          pushToast('info', 'Please verify your email address before entering your portal.');
          navigate('/verify-email');
          return;
        }
        if (res.profile.status !== 'active') {
          navigate('/access-denied', {
            state: {
              reason: `Your account is currently ${res.profile.status}. Contact your school administrator or platform support.`,
            },
          });
          return;
        }
        if (res.profile.role !== 'main_head' && (!res.profile.schoolId || res.profile.schoolId === 'unassigned')) {
          pushToast('info', 'Email not yet linked to a school. Enter your School Code to apply.');
          navigate('/join-school');
          return;
        }
        pushToast('success', `Signed in as ${res.profile.displayName}`);
        setAuthSuccessUser(res.profile);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (submitting || googleSubmitting || authSuccessUser) return;
    setError('');
    setGoogleSubmitting(true);
    try {
      const res = await signInGoogle();
      if (!res.ok) {
        setError(res.error || 'Google sign-in could not complete.');
        return;
      }
      if (res.profile) {
        if (res.profile.status !== 'active') {
          navigate('/access-denied', {
            state: { reason: `Your account is currently ${res.profile.status}.` },
          });
          return;
        }
        if (res.profile.role !== 'main_head' && (!res.profile.schoolId || res.profile.schoolId === 'unassigned')) {
          pushToast('info', 'Email not yet linked to a school. Enter your School Code to apply.');
          navigate('/join-school');
          return;
        }
        pushToast('success', `Signed in as ${res.profile.displayName}`);
        setAuthSuccessUser(res.profile);
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const busy = submitting || googleSubmitting || Boolean(authSuccessUser);

  return (
    <div className="min-h-[100dvh] relative overflow-hidden bg-gradient-to-br from-[#F8FAFC] via-[#EEF2FF] to-[#E0F2FE] dark:from-[#070B18] dark:via-[#0F1838] dark:to-[#131032] animate-gradient-slow flex flex-col justify-center py-8 sm:py-12 px-4 sm:px-6 safe-top safe-bottom transition-colors duration-200">
      {/* Soft Background Decorative Gradient Effects */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.75, ease: MOTION_EASE.out }}
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="hidden sm:block absolute -top-28 -right-24 w-[420px] h-[420px] rounded-full opacity-25 dark:opacity-30 blur-3xl animate-orb-slow"
          style={{ background: 'radial-gradient(circle, rgba(0,212,255,0.42) 0%, transparent 70%)' }}
        />
        <div
          className="hidden sm:block absolute -bottom-28 -left-24 w-[420px] h-[420px] rounded-full opacity-20 dark:opacity-28 blur-3xl animate-orb-reverse"
          style={{ background: 'radial-gradient(circle, rgba(168,85,247,0.42) 0%, transparent 70%)' }}
        />
        <div
          className="hidden md:block absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] rounded-full opacity-15 dark:opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(255,107,0,0.22) 0%, transparent 65%)' }}
        />
      </motion.div>

      <div className="relative z-10 max-w-md w-full mx-auto">
        {!authSuccessUser && entranceReady && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: MOTION_EASE.out }}
            className="flex items-center justify-between mb-6"
          >
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to SJ Academia One
            </Link>
            <ThemeToggleButton variant="pill" />
          </motion.div>
        )}

        <AnimatePresence mode="wait">
          {/* Phase A: Centered 70% -> 100% SJ Logo + Rotating Ring Beat (direct /login arrival) */}
          {!entranceReady ? (
            <motion.div
              key="login-logo-centerpiece"
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.06 }}
              transition={{ duration: 0.34, ease: MOTION_EASE.out }}
              className="py-20 flex flex-col items-center justify-center text-center"
            >
              <div className="relative w-28 h-28 flex items-center justify-center">
                <div
                  className="absolute inset-0 rounded-full p-[3px] animate-ring-spin"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #00D4FF, #2563EB, #A855F7, #FF6B00, rgba(255,255,255,0.08) 74%, #00D4FF)',
                  }}
                >
                  <div className="w-full h-full rounded-full bg-slate-100 dark:bg-[#070B18]" />
                </div>
                <div className="relative z-10 w-20 h-20 rounded-full bg-white dark:bg-[#0B1128] border border-slate-200 dark:border-cyan-400/25 flex items-center justify-center shadow-lg">
                  {logoImgStage !== 'text' ? (
                    <img
                      src={logoImgStage === 'primary' ? SJ_LOGO_URL : SJ_LOGO_FALLBACK_URL}
                      alt="SJ Academia One"
                      referrerPolicy="no-referrer"
                      onError={() => setLogoImgStage((prev) => (prev === 'primary' ? 'fallback' : 'text'))}
                      className="w-14 h-14 object-contain"
                      draggable={false}
                    />
                  ) : (
                    <span className="font-display text-2xl font-extrabold sj-spectrum-text">SJ</span>
                  )}
                </div>
              </div>
              <p className="mt-4 text-xs font-semibold tracking-wider uppercase text-slate-600 dark:text-cyan-200">
                SJ Academia One
              </p>
            </motion.div>
          ) : authSuccessUser ? (
            /* Phase C: Post-Authentication Welcome Transition (ONLY after real Firebase confirmation) */
            <motion.div
              key="login-verified-welcome"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.36, ease: MOTION_EASE.out }}
              className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl p-8 sm:p-10 text-center"
            >
              <div className="h-1 w-full sj-spectrum-bar absolute top-0 left-0" />
              <div className="flex flex-col items-center">
                <motion.div
                  initial={prefersReducedMotion ? false : { scale: 0.82, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={prefersReducedMotion ? { duration: 0 } : MOTION_SPRING.smooth}
                  className="relative w-24 h-24 flex items-center justify-center"
                >
                  <div
                    className="absolute inset-0 rounded-full p-[2.5px] animate-ring-spin"
                    style={{
                      background:
                        'conic-gradient(from 0deg, #00D4FF, #2563EB, #A855F7, #FF6B00, rgba(255,255,255,0.08) 72%, #00D4FF)',
                    }}
                  >
                    <div className="w-full h-full rounded-full bg-white dark:bg-slate-900" />
                  </div>
                  <div className="relative z-10 w-[72px] h-[72px] rounded-full bg-white dark:bg-[#0B1128] flex items-center justify-center shadow-md">
                    {logoImgStage !== 'text' ? (
                      <img
                        src={logoImgStage === 'primary' ? SJ_LOGO_URL : SJ_LOGO_FALLBACK_URL}
                        alt="SJ Academia One"
                        referrerPolicy="no-referrer"
                        onError={() => setLogoImgStage((prev) => (prev === 'primary' ? 'fallback' : 'text'))}
                        className="w-12 h-12 object-contain"
                        draggable={false}
                      />
                    ) : (
                      <span className="font-display text-xl font-extrabold sj-spectrum-text">SJ</span>
                    )}
                  </div>
                </motion.div>

                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.12, ease: MOTION_EASE.out }}
                  className="mt-5"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                    Authentication Verified
                  </p>
                  <h1 className="text-2xl font-bold font-display text-[#0B1128] dark:text-white mt-1">
                    Welcome back, {authSuccessUser.displayName}
                  </h1>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                    Opening your {ROLE_LABELS[authSuccessUser.role]} dashboard…
                  </p>
                </motion.div>
              </div>
            </motion.div>
          ) : (
            /* Phase B: Unified Login Panel Emerging from Behind Logo */
            <motion.div
              key="login-panel-shell"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.91, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -8 }}
              transition={{ duration: 0.38, ease: MOTION_EASE.out }}
              className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl"
            >
              <div className="h-1 w-full sj-spectrum-bar" />
              <div className="p-6 sm:p-8">
                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, delay: 0.04, ease: MOTION_EASE.out }}
                  className="mb-6"
                >
                  <BrandLogo size="md" tone={isDark ? 'dark' : 'light'} />
                  <h1 className="text-xl sm:text-2xl font-bold font-display text-[#0B1128] dark:text-white mt-4">
                    Welcome Back
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Sign in with your email or username — verified accounts automatically open their assigned portal.
                  </p>
                </motion.div>

                {passwordJustReset && (
                  <div className="mb-4 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Your password has been reset successfully. Sign in below with your new password.</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {/* Sequential Input 1: Email / Username with Animated Focus Gradient Border */}
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.1, ease: MOTION_EASE.out }}
                  >
                    <label htmlFor="login-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Email or Username
                    </label>
                    <div className="relative rounded-lg p-[1.5px] transition-all duration-200">
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 rounded-lg sj-spectrum-bar transition-opacity duration-200 ${
                          focusedField === 'identifier' ? 'opacity-100' : 'opacity-0'
                        }`}
                      />
                      <input
                        id="login-id"
                        type="text"
                        autoComplete="username"
                        required
                        disabled={busy}
                        value={identifier}
                        onFocus={() => setFocusedField('identifier')}
                        onBlur={() => setFocusedField((prev) => (prev === 'identifier' ? null : prev))}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="Enter your email or username"
                        className={`relative z-10 w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-[6.5px] border transition-colors duration-200 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-800/60 ${
                          focusedField === 'identifier'
                            ? 'border-transparent'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      />
                    </div>
                  </motion.div>

                  {/* Sequential Input 2: Password with Animated Focus Gradient Border & Eye Transition */}
                  <motion.div
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: 0.16, ease: MOTION_EASE.out }}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="login-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Password
                      </label>
                      <Link
                        to="/forgot-password"
                        state={{ email: identifier.includes('@') ? identifier.trim() : '' }}
                        className="text-xs font-medium text-teal-700 dark:text-blue-400 hover:text-teal-800 dark:hover:text-blue-300 transition-colors"
                      >
                        Forgot Password?
                      </Link>
                    </div>
                    <div className="relative rounded-lg p-[1.5px] transition-all duration-200">
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 rounded-lg sj-spectrum-bar transition-opacity duration-200 ${
                          focusedField === 'password' ? 'opacity-100' : 'opacity-0'
                        }`}
                      />
                      <div className="relative z-10">
                        <input
                          id="login-pw"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          disabled={busy}
                          value={password}
                          onFocus={() => setFocusedField('password')}
                          onBlur={() => setFocusedField((prev) => (prev === 'password' ? null : prev))}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className={`w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-[6.5px] border transition-colors duration-200 focus:outline-none disabled:bg-slate-50 dark:disabled:bg-slate-800/60 ${
                            focusedField === 'password'
                              ? 'border-transparent'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.span
                              key={showPassword ? 'hide' : 'show'}
                              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.78, rotate: -10 }}
                              animate={{ opacity: 1, scale: 1, rotate: 0 }}
                              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.78, rotate: 10 }}
                              transition={{ duration: 0.15 }}
                              className="block"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </motion.span>
                          </AnimatePresence>
                        </button>
                      </div>
                    </div>
                  </motion.div>

                  <motion.label
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.25, delay: 0.22 }}
                    className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={rememberSession}
                      onChange={(e) => setRememberSession(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                    />
                    Keep session active on this trusted device (60 min idle timeout enforced)
                  </motion.label>

                  <AnimatePresence>
                    {error && (
                      <motion.div
                        key={error}
                        variants={getErrorShakeVariants(prefersReducedMotion)}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                        role="alert"
                        className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 leading-relaxed"
                      >
                        {error}
                        {needsEmailSetup && (
                          <p className="mt-2 text-slate-700 dark:text-slate-300">
                            Firebase Console path:{' '}
                            <span className="font-mono">Authentication → Sign-in method → Email/Password → Enable</span>
                          </p>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <motion.button
                    type="submit"
                    disabled={busy}
                    whileHover={busy || prefersReducedMotion ? undefined : { scale: 1.01, y: -1 }}
                    whileTap={busy || prefersReducedMotion ? undefined : { scale: 0.97 }}
                    transition={{ duration: 0.16, ease: MOTION_EASE.out }}
                    className="w-full min-h-[44px] px-5 py-2.5 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600 hover:from-cyan-400 hover:via-blue-500 hover:to-purple-500 shadow-md hover:shadow-lg hover:shadow-blue-600/25 transition-all duration-200 inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{submitting ? 'Signing in…' : 'Sign In'}</span>
                  </motion.button>
                </form>

                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-2.5 bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500">
                      or continue with verified SSO
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={handleGoogleSignIn}
                  loading={googleSubmitting}
                  disabled={busy}
                >
                  {!googleSubmitting && <GoogleLogo className="w-4 h-4 shrink-0" />}
                  {googleSubmitting ? 'Connecting to Google…' : 'Continue with Google'}
                </Button>

                <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  New user?{' '}
                  <Link
                    to="/signup"
                    className="font-semibold text-blue-600 dark:text-cyan-400 hover:text-blue-700 dark:hover:text-cyan-300 transition-colors"
                  >
                    Create an Email &amp; Password account
                  </Link>
                </p>
                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-3">
                    <Link
                      to="/register-school"
                      className="hover:text-green-700 dark:hover:text-emerald-400 font-medium transition-colors"
                    >
                      Register School
                    </Link>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <Link
                      to="/register-institute"
                      className="hover:text-blue-700 dark:hover:text-blue-400 font-medium transition-colors"
                    >
                      Register Institute
                    </Link>
                  </div>
                  <Link
                    to="/application-status"
                    className="hover:text-blue-700 dark:hover:text-cyan-400 font-medium transition-colors"
                  >
                    Track Application →
                  </Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ============================================================================
// Email & Password Registration Page
// ============================================================================
export function SignUpPage() {
  const { signUpEmailPassword, signInGoogle } = useAuth();
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [needsEmailSetup, setNeedsEmailSetup] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNeedsEmailSetup(false);
    if (displayName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (username.trim().length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await signUpEmailPassword({ displayName, username, email, password });
      if (!res.ok) {
        setError(res.error || 'Registration failed.');
        if (res.needsEmailAuthSetup) setNeedsEmailSetup(true);
        return;
      }
      if (res.profile) {
        const cleanCode = schoolCode.trim().toUpperCase().replace(/\s+/g, '');
        if (res.needsEmailVerification) {
          pushToast(
            'success',
            res.verificationEmailSent
              ? 'Account created! We sent a verification link to your email.'
              : 'Account created! Verify your email to continue.',
          );
          navigate(cleanCode ? `/verify-email?code=${encodeURIComponent(cleanCode)}` : '/verify-email');
          return;
        }
        if (res.profile.role !== 'main_head' && (!res.profile.schoolId || res.profile.schoolId === 'unassigned')) {
          pushToast(
            'success',
            cleanCode
              ? `Account created. Verifying access code ${cleanCode}…`
              : 'Account created. Enter your School Access Code to continue.',
          );
          navigate(cleanCode ? `/join-school?code=${encodeURIComponent(cleanCode)}` : '/join-school');
          return;
        }
        pushToast('success', `Account created & linked to your school as ${res.profile.role}.`);
        navigate(ROLE_HOME_ROUTES[res.profile.role]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-[#F8FAFC] via-[#EEF2FF] to-[#E0F2FE] dark:from-[#070B18] dark:via-[#0F1838] dark:to-[#131032] animate-gradient-slow flex flex-col justify-center py-8 sm:py-12 px-4 sm:px-6 safe-top safe-bottom">
      <div className="max-w-md w-full mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to SJ Academia One
        </Link>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.34, ease: MOTION_EASE.out }}
          className="bg-white border border-slate-200/90 rounded-xl overflow-hidden shadow-md"
        >
          <div className="h-1 w-full sj-spectrum-bar" />
          <div className="p-6 sm:p-8">
          <div className="mb-6">
            <BrandLogo size="md" />
            <h1 className="text-xl font-bold font-display text-[#0B1128] mt-4">Create your account</h1>
            <p className="text-sm text-slate-500 mt-1">
              Sign up with email and password. School administrators can link your account to your school roster.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Choose a username"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email address"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                School Access Code <span className="font-normal text-slate-400">(Optional — auto-detects school, role &amp; class)</span>
              </label>
              <input
                type="text"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                placeholder="Enter your school access code"
                className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Toggle password visibility"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Confirm Password</label>
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
                />
              </div>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  key={error}
                  variants={getErrorShakeVariants(prefersReducedMotion)}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed"
                >
                  {error}
                  {needsEmailSetup && (
                    <p className="mt-2 text-slate-700">
                      Open Firebase Console → <span className="font-mono">Authentication → Sign-in method → Email/Password</span> and toggle Enable. You may also sign in immediately with Google below.
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <Button type="submit" variant="primary" className="w-full" loading={submitting}>
              {submitting ? 'Creating account…' : 'Create Account'}
            </Button>
          </form>

          <div className="mt-4">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={async () => {
                const res = await signInGoogle();
                if (res.ok && res.profile) {
                  if (res.profile.role !== 'main_head' && (!res.profile.schoolId || res.profile.schoolId === 'unassigned')) {
                    const cleanCode = schoolCode.trim().toUpperCase().replace(/\s+/g, '');
                    pushToast('info', 'Enter your School Access Code to identify your school and role.');
                    navigate(cleanCode ? `/join-school?code=${encodeURIComponent(cleanCode)}` : '/join-school');
                    return;
                  }
                  navigate(ROLE_HOME_ROUTES[res.profile.role]);
                }
              }}
            >
              <GoogleLogo className="w-4 h-4 shrink-0" />
              Continue with Google
            </Button>
          </div>

          <p className="mt-6 text-center text-xs text-slate-500">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-blue-600 hover:text-blue-700 transition-colors">
              Sign In
            </Link>
          </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

// ============================================================================
// Email Verification Gate Page (/verify-email)
// ============================================================================
export function EmailVerificationPage() {
  const {
    firebaseUser,
    activeUser,
    emailVerified,
    needsEmailVerification,
    loading,
    checkEmailVerification,
    resendVerificationEmail,
    logout,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { pushToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const pendingCode = (searchParams.get('code') || '').trim().toUpperCase();
  const oobCode = searchParams.get('oobCode') || '';

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const [oobApplied, setOobApplied] = useState(false);

  const navigateAfterVerification = React.useCallback(
    (profileOverride?: typeof activeUser) => {
      const targetProfile = profileOverride || activeUser;
      if (!targetProfile) {
        navigate('/login', { replace: true });
        return;
      }
      if (targetProfile.role !== 'main_head' && (!targetProfile.schoolId || targetProfile.schoolId === 'unassigned')) {
        navigate(pendingCode ? `/join-school?code=${encodeURIComponent(pendingCode)}` : '/join-school', {
          replace: true,
        });
        return;
      }
      navigate(ROLE_HOME_ROUTES[targetProfile.role], { replace: true });
    },
    [activeUser, navigate, pendingCode],
  );

  // If opened directly from a Firebase verifyEmail link with ?oobCode=...
  useEffect(() => {
    if (!oobCode || oobApplied) return;
    let cancelled = false;
    setChecking(true);
    setError('');
    applyActionCode(auth, oobCode)
      .then(async () => {
        if (cancelled) return;
        setOobApplied(true);
        const verified = await checkEmailVerification();
        if (cancelled) return;
        setStatusMessage('Your email address has been verified.');
        pushToast('success', 'Email verified! Opening your workspace…');
        if (verified || auth.currentUser) {
          navigateAfterVerification();
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
          setError('This verification link has expired or was already used. Request a fresh link below.');
        } else {
          setError(err instanceof Error ? err.message : 'Unable to apply verification code.');
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [oobCode, oobApplied, checkEmailVerification, navigateAfterVerification, pushToast]);

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  // Auto-redirect once verified
  useEffect(() => {
    if (!loading && firebaseUser && emailVerified && !needsEmailVerification) {
      navigateAfterVerification();
    }
  }, [loading, firebaseUser, emailVerified, needsEmailVerification, navigateAfterVerification]);

  // Auto-check when user returns to this browser tab after clicking the link in their inbox
  useEffect(() => {
    if (!firebaseUser || emailVerified) return;
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        checkEmailVerification().then((verified) => {
          if (verified) {
            pushToast('success', 'Email verified successfully!');
            navigateAfterVerification();
          }
        });
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [firebaseUser, emailVerified, checkEmailVerification, navigateAfterVerification, pushToast]);

  const handleManualCheck = async () => {
    setError('');
    setStatusMessage('');
    setChecking(true);
    try {
      const verified = await checkEmailVerification();
      if (verified) {
        pushToast('success', 'Email verified! Redirecting now…');
        navigateAfterVerification();
      } else {
        setStatusMessage('Not verified yet. Open the verification email in your inbox or spam folder and click the link.');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setError('');
    setStatusMessage('');
    setResending(true);
    try {
      const res = await resendVerificationEmail();
      if (!res.ok) {
        setError(res.error || 'Unable to resend verification email right now.');
        return;
      }
      setCooldown(60);
      setStatusMessage('A fresh verification email has been sent. Check your inbox and spam/junk folder.');
      pushToast('success', 'Verification email sent.');
    } finally {
      setResending(false);
    }
  };

  if (!loading && !firebaseUser && !oobCode) {
    return (
      <div className="min-h-[100dvh] bg-gradient-to-br from-[#F8FAFC] via-[#EEF2FF] to-[#E6ECFA] flex items-center justify-center p-4 safe-top safe-bottom">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm text-center">
          <div className="h-1 w-full sj-spectrum-bar" />
          <div className="p-6 sm:p-8 space-y-4">
            <div className="flex justify-center">
              <BrandLogo size="sm" />
            </div>
            <h1 className="text-lg font-bold font-display text-[#0B1128]">Sign in to verify your email</h1>
            <p className="text-sm text-slate-500">
              Sign in with your Email &amp; Password credentials to check or resend your verification email.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Button variant="navy" onClick={() => navigate('/login')}>
                Go to Sign In
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-[#F8FAFC] via-[#EEF2FF] to-[#E6ECFA] flex flex-col justify-center py-8 sm:py-12 px-4 safe-top safe-bottom">
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.26, ease: MOTION_EASE.out }}
        className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm"
      >
        <div className="h-1 w-full sj-spectrum-bar" />
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo size="sm" />
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600">
              <Mail className="w-4 h-4" />
              Email Verification
            </span>
          </div>

          <div>
            <h1 className="text-xl font-bold font-display text-[#0B1128]">Verify your email address</h1>
            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-semibold text-slate-900">{firebaseUser?.email || activeUser?.email || 'your email'}</span>.
              Verify your email to unlock your SJ Academia One workspace.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2 leading-relaxed">
            <p className="font-semibold text-slate-800">Next steps:</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>Open your email inbox and click the SJ Academia One verification link.</li>
              <li>Check your Spam or Promotions folder if you do not see it within a minute.</li>
              <li>Return here and click <span className="font-semibold text-slate-800">I&apos;ve Verified My Email</span>.</li>
            </ol>
            {pendingCode && (
              <p className="pt-1 text-teal-800 font-medium">
                Saved School Access Code: <span className="font-mono font-bold">{pendingCode}</span> (will be applied automatically after verification).
              </p>
            )}
          </div>

          {statusMessage && (
            <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <Button
              type="button"
              variant="navy"
              className="w-full"
              loading={checking}
              onClick={handleManualCheck}
            >
              {!checking && <RefreshCw className="w-4 h-4" />}
              {checking ? 'Checking verification status…' : "I've Verified My Email"}
            </Button>

            <Button
              type="button"
              variant="secondary"
              className="w-full"
              loading={resending}
              disabled={cooldown > 0}
              onClick={handleResend}
            >
              <Mail className="w-4 h-4" />
              {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend Verification Email'}
            </Button>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Entered the wrong email?</span>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/signup', { replace: true });
              }}
              className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-red-600 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// ============================================================================
// Firebase Auth Email Action Handler (/auth/action)
// ============================================================================
export function FirebaseAuthActionPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const mode = searchParams.get('mode') || '';
  const oobCode = searchParams.get('oobCode') || '';

  useEffect(() => {
    if (mode === 'resetPassword' && oobCode) {
      navigate(`/reset-password?mode=resetPassword&oobCode=${encodeURIComponent(oobCode)}`, { replace: true });
      return;
    }
    if (mode === 'verifyEmail' && oobCode) {
      navigate(`/verify-email?mode=verifyEmail&oobCode=${encodeURIComponent(oobCode)}`, { replace: true });
      return;
    }
    navigate('/login', { replace: true });
  }, [mode, oobCode, navigate]);

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex flex-col items-center justify-center p-6">
      <div className="w-9 h-9 rounded-lg border-2 border-slate-200 border-t-[#0B1128] animate-spin" />
      <p className="text-xs font-medium text-slate-500 mt-4">Processing your secure link…</p>
    </div>
  );
}

// ============================================================================
// Forgot Password Page (Real Email Delivery + Error Feedback + Resend Cooldown)
// ============================================================================
export function ForgotPasswordPage() {
  const { requestPasswordRecovery, signInGoogle } = useAuth();
  const { isDark } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();
  const { pushToast } = useToast();

  const prefilledEmail =
    ((location.state as { email?: string } | null)?.email || searchParams.get('email') || '').trim();

  const [email, setEmail] = useState(prefilledEmail);
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const sendReset = async (targetEmail: string) => {
    setError('');
    setSubmitting(true);
    try {
      const res = await requestPasswordRecovery(targetEmail);
      if (!res.ok) {
        setError(res.error || 'Could not send password reset email.');
        return;
      }
      setSentTo(res.email || targetEmail.trim().toLowerCase());
      setCooldown(60);
      pushToast('success', 'Password reset email dispatched.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Enter your registered email address.');
      return;
    }
    await sendReset(email);
  };

  const handleGoogleRecoverySignIn = async () => {
    setError('');
    setGoogleSubmitting(true);
    try {
      const res = await signInGoogle();
      if (!res.ok) {
        setError(res.error || 'Google sign-in could not complete.');
        return;
      }
      if (res.profile) {
        if (res.profile.status !== 'active') {
          navigate('/access-denied', {
            state: { reason: `Your account is currently ${res.profile.status}.` },
          });
          return;
        }
        if (res.profile.role !== 'main_head' && (!res.profile.schoolId || res.profile.schoolId === 'unassigned')) {
          navigate('/join-school');
          return;
        }
        pushToast('success', `Signed in as ${res.profile.displayName}`);
        navigate(ROLE_HOME_ROUTES[res.profile.role], { replace: true });
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-[#F8FAFC] via-[#EEF2FF] to-[#E0F2FE] dark:from-[#070B18] dark:via-[#0F1838] dark:to-[#131032] animate-gradient-slow flex flex-col justify-center py-8 sm:py-12 px-4 safe-top safe-bottom">
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.34, ease: MOTION_EASE.out }}
        className="max-w-md w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-md"
      >
        <div className="h-1 w-full sj-spectrum-bar" />
        <div className="p-6 sm:p-8">
          <div className="flex items-center justify-between gap-3 mb-5">
            <BrandLogo size="sm" tone={isDark ? 'dark' : 'light'} />
            <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors">
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </Link>
          </div>
          <h1 className="text-xl font-bold font-display text-[#0B1128] dark:text-white">Reset your password</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Enter your registered email address and we will send you a secure password reset link.
          </p>

          {sentTo ? (
            <div className="mt-6 space-y-4">
              <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-950 dark:text-emerald-100 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Reset link requested</p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 mt-1 leading-relaxed">
                    If an Email &amp; Password account exists for <span className="font-semibold">{sentTo}</span>, a password reset link has been sent. Check your inbox and Spam/Junk folder.
                  </p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 mt-2 leading-relaxed">
                    Did you originally register with <span className="font-semibold">Google Sign-In</span>? Google-only accounts do not use a separate password—sign in with Google below.
                  </p>
                </div>
              </div>

              {error && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  loading={submitting}
                  disabled={cooldown > 0}
                  onClick={() => sendReset(sentTo)}
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend Email'}
                </Button>
                <Button
                  type="button"
                  variant="navy"
                  className="flex-1"
                  onClick={() => {
                    setSentTo('');
                    setError('');
                  }}
                >
                  Use Another Email
                </Button>
              </div>

              <Button
                type="button"
                variant="secondary"
                className="w-full"
                loading={googleSubmitting}
                onClick={handleGoogleRecoverySignIn}
              >
                {!googleSubmitting && <GoogleLogo className="w-4 h-4 shrink-0" />}
                Continue with Google Instead
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Registered Email Address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Enter your registered email address"
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
                />
              </div>

              {error && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 leading-relaxed">
                  {error}
                </div>
              )}

              <Button type="submit" variant="navy" className="w-full" loading={submitting}>
                {submitting ? 'Sending Reset Link…' : 'Send Password Reset Link'}
              </Button>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                <button
                  type="button"
                  disabled={googleSubmitting}
                  onClick={handleGoogleRecoverySignIn}
                  className="inline-flex items-center justify-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <GoogleLogo className="w-3.5 h-3.5 shrink-0" />
                  Signed up with Google? Continue with Google
                </button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ============================================================================
// Reset Password Screen (/reset-password)
// Supports BOTH email reset links (?oobCode=...) AND logged-in temporary password replacement
// ============================================================================
export function ResetPasswordPage() {
  const { replaceTemporaryPassword, activeUser, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { pushToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const oobCode = searchParams.get('oobCode') || '';
  const isEmailResetFlow = Boolean(oobCode);

  const [verifyingCode, setVerifyingCode] = useState(isEmailResetFlow);
  const [resetEmail, setResetEmail] = useState('');
  const [codeError, setCodeError] = useState('');
  const [resetComplete, setResetComplete] = useState(false);

  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!oobCode) return;
    let cancelled = false;
    setVerifyingCode(true);
    setCodeError('');
    verifyPasswordResetCode(auth, oobCode)
      .then((verifiedEmail) => {
        if (!cancelled) {
          setResetEmail(verifiedEmail);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
          setCodeError('This password reset link is invalid or has expired. Please request a fresh link.');
        } else {
          setCodeError(err instanceof Error ? err.message : 'Unable to validate reset link.');
        }
      })
      .finally(() => {
        if (!cancelled) setVerifyingCode(false);
      });
    return () => {
      cancelled = true;
    };
  }, [oobCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPw.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      if (isEmailResetFlow) {
        await confirmPasswordReset(auth, oobCode, newPw);
        setResetComplete(true);
        pushToast('success', 'Password reset successfully. Sign in with your new password.');
        return;
      }

      const res = await replaceTemporaryPassword(newPw);
      if (!res.ok) {
        setError(res.error || 'Could not update password.');
        return;
      }
      pushToast('success', 'Password updated securely.');
      if (activeUser) navigate(ROLE_HOME_ROUTES[activeUser.role]);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        setError('This reset link has expired. Request a new password reset link.');
      } else if (code === 'auth/weak-password') {
        setError('Please choose a stronger password (at least 8 characters with letters and numbers).');
      } else {
        setError(err instanceof Error ? err.message : 'Could not reset password.');
      }
    } finally {
      setSaving(false);
    }
  };

  const { isDark } = useTheme();
  const isUnauthenticatedWithoutCode = !isEmailResetFlow && !activeUser;

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-[#F8FAFC] via-[#EEF2FF] to-[#E0F2FE] dark:from-[#070B18] dark:via-[#0F1838] dark:to-[#131032] animate-gradient-slow flex items-center justify-center p-4 safe-top safe-bottom">
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.34, ease: MOTION_EASE.out }}
        className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-md"
      >
        <div className="h-1 w-full sj-spectrum-bar" />
        <div className="p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3 mb-4">
          <BrandLogo size="sm" tone={isDark ? 'dark' : 'light'} />
          <div className="flex items-center gap-1.5 text-cyan-600 dark:text-cyan-400">
            <Lock className="w-4 h-4" />
            <span className="text-xs font-semibold">Password Security</span>
          </div>
        </div>

        {verifyingCode ? (
          <div className="py-8 text-center space-y-3">
            <div className="w-8 h-8 rounded-lg border-2 border-slate-200 dark:border-slate-700 border-t-[#0B1128] dark:border-t-cyan-400 animate-spin mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">Verifying your password reset link…</p>
          </div>
        ) : codeError ? (
          <div className="space-y-4">
            <h1 className="text-xl font-bold font-display text-slate-900 dark:text-white">Reset link expired</h1>
            <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 leading-relaxed">
              {codeError}
            </div>
            <div className="flex items-center gap-3">
              <Button variant="navy" className="flex-1" onClick={() => navigate('/forgot-password')}>
                Request New Reset Link
              </Button>
              <Button variant="secondary" onClick={() => navigate('/login')}>
                Sign In
              </Button>
            </div>
          </div>
        ) : resetComplete ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-950 dark:text-emerald-100 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Password updated</p>
                <p className="text-xs text-emerald-800 dark:text-emerald-200 mt-1">
                  Your password for <span className="font-semibold">{resetEmail}</span> has been reset. You can now sign in with your new password.
                </p>
              </div>
            </div>
            <Button variant="navy" className="w-full" onClick={() => navigate('/login?reset=success', { replace: true })}>
              Continue to Sign In
            </Button>
          </div>
        ) : isUnauthenticatedWithoutCode ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-sm text-blue-950 dark:text-blue-100 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Ready to sign in</p>
                <p className="text-xs text-blue-800 dark:text-blue-200 mt-1 leading-relaxed">
                  If you just updated your password from the reset email link, sign in with your new password below. Otherwise, request a fresh password reset email.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button variant="navy" className="flex-1" onClick={() => navigate('/login', { replace: true })}>
                Continue to Sign In
              </Button>
              <Button variant="secondary" className="flex-1" onClick={() => navigate('/forgot-password')}>
                Send Reset Link
              </Button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-bold font-display text-[#0B1128] dark:text-white">
              {isEmailResetFlow ? 'Choose a new password' : 'Set your permanent password'}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {isEmailResetFlow
                ? `Enter a new password for ${resetEmail || 'your account'}.`
                : 'Temporary administrator-issued credentials must be replaced before accessing your dashboard.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">New Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Confirm New Password</label>
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg transition-all duration-150 focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
                />
              </div>
              {error && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300">
                  {error}
                </div>
              )}
              <div className="flex items-center gap-3 pt-2">
                {!isEmailResetFlow ? (
                  <Button type="button" variant="secondary" onClick={logout}>
                    Sign Out
                  </Button>
                ) : (
                  <Button type="button" variant="secondary" onClick={() => navigate('/login')}>
                    Cancel
                  </Button>
                )}
                <Button type="submit" variant="primary" className="flex-1" loading={saving}>
                  {saving ? 'Updating…' : 'Update Password'}
                </Button>
              </div>
            </form>
          </>
        )}
        </div>
      </motion.div>
    </div>
  );
}

// ============================================================================
// Unauthorized / Suspended Access Page
// ============================================================================
export function AccessDeniedPage({ reason }: { reason?: string }) {
  const { activeUser, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-6 safe-top safe-bottom">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="mb-4">
          <BrandLogo size="sm" />
        </div>
        <div className="flex items-center gap-3 text-red-700 mb-4">
          <ShieldAlert className="w-6 h-6" />
          <h1 className="text-lg font-bold font-display text-slate-900">Access Restricted</h1>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          {reason ||
            'You do not have permission to view this portal or cross-school resource. All access attempts are enforced by role and school tenant boundaries.'}
        </p>
        <div className="mt-6 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
          Need help restoring an inactive school account? Contact{' '}
          <span className="font-semibold text-slate-900">support@academiaone.edu</span>.
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {activeUser && activeUser.status === 'active' && (
            <Button variant="primary" onClick={() => navigate(ROLE_HOME_ROUTES[activeUser.role])}>
              Return to My Dashboard
            </Button>
          )}
          <Button variant="secondary" onClick={() => navigate('/')}>
            Public Home
          </Button>
          {activeUser && (
            <Button variant="ghost" onClick={logout}>
              Sign Out
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
