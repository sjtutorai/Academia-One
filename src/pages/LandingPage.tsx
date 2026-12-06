import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Building2,
  ShieldCheck,
  CalendarClock,
  ClipboardCheck,
  BookOpenCheck,
  BellRing,
  Menu,
  X,
  ArrowRight,
  ChevronDown,
  Check,
  Mail,
  Phone,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, generateId } from '../lib/firebase';
import { ROLE_HOME_ROUTES } from '../lib/permissions';
import {
  getStaggerContainerVariants,
  getStaggerItemVariants,
  MOTION_EASE,
} from '../lib/motion';
import { useAuth } from '../contexts/AuthContext';
import { ThemeToggleButton, useTheme } from '../contexts/ThemeContext';
import { Button, useToast } from '../components/ui/Primitives';
import { BrandLogo, SJ_LOGO_URL } from '../components/ui/BrandLogo';
import { PWAInstallButton } from '../components/shared/PWAControls';
import { isValidPhoneDigits, sanitizePhoneDigits } from '../lib/schoolCodes';
import type { PlatformSettings } from '../types/models';

const FAQS = [
  {
    q: 'Is SJ Academia One completely free for schools and institutes?',
    a: 'Yes. Every verified school or institute receives 100% free unlimited access to all campus role portals, attendance tracking, conflict-checked timetables, examinations, homework submissions, CSV imports, and analytics—with no paid tiers or hidden fees.',
  },
  {
    q: 'How does SJ Academia One isolate data between independent schools?',
    a: 'Every school-owned document—students, teachers, classes, timetables, exams, marks, homework, and announcements—carries an immutable schoolId tenant key. Firestore security rules validate the signed-in user profile against that schoolId on every read and write.',
  },
  {
    q: 'Why is there no role dropdown on the Sign In screen?',
    a: 'SJ Academia One uses a single unified login page with Username/Email and Password or Google Sign-In. After authentication, the platform resolves your verified role and school assignment from Firestore and automatically directs you to the authorized portal.',
  },
  {
    q: 'How do notifications and user preferences work?',
    a: 'Users receive real-time in-app alerts and optional Browser Push notifications for announcements, homework reminders, and published exams, with per-category controls in Notification Preferences.',
  },
];

export default function LandingPage() {
  const { activeUser } = useAuth();
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [settings, setSettings] = useState<Partial<PlatformSettings>>({
    platformName: 'SJ Academia One',
    supportEmail: 'support@academiaone.edu',
    supportPhone: '+1 (800) 555-0199',
    allowPublicRegistration: true,
  });

  // School Registration / Enquiry Form State
  const [enquiry, setEnquiry] = useState({
    schoolName: '',
    contactName: '',
    email: '',
    phone: '',
    estimatedStudents: '350',
    message: '',
  });
  const [submittingEnquiry, setSubmittingEnquiry] = useState(false);
  const [enquirySubmitted, setEnquirySubmitted] = useState(false);
  const [enquiryError, setEnquiryError] = useState('');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    getDoc(doc(db, 'platformSettings', 'global'))
      .then((snap) => {
        if (snap.exists()) setSettings(snap.data() as PlatformSettings);
      })
      .catch(() => undefined);
  }, []);

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnquiryError('');
    if (enquiry.schoolName.trim().length < 2 || enquiry.contactName.trim().length < 2) {
      setEnquiryError('Please provide both your school name and primary contact name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enquiry.email.trim())) {
      setEnquiryError('Please enter a valid work email address.');
      return;
    }
    if (enquiry.phone.trim() && !isValidPhoneDigits(enquiry.phone.trim())) {
      setEnquiryError('Phone number must contain only 10 to 15 numeric digits.');
      return;
    }
    setSubmittingEnquiry(true);
    try {
      const id = generateId('enq');
      await setDoc(doc(db, 'schoolEnquiries', id), {
        id,
        schoolName: enquiry.schoolName.trim().slice(0, 140),
        contactName: enquiry.contactName.trim().slice(0, 120),
        email: enquiry.email.trim().toLowerCase().slice(0, 160),
        phone: sanitizePhoneDigits(enquiry.phone),
        estimatedStudents: Number(enquiry.estimatedStudents) || 0,
        message: enquiry.message.trim().slice(0, 1000),
        status: 'new',
        createdAt: serverTimestamp(),
      });
      setEnquirySubmitted(true);
      setEnquiry({ schoolName: '', contactName: '', email: '', phone: '', estimatedStudents: '350', message: '' });
      pushToast('success', 'School enquiry submitted. The platform team will follow up shortly.');
    } catch {
      setEnquiryError('Could not submit your enquiry right now. Please email support directly.');
    } finally {
      setSubmittingEnquiry(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFC] dark:bg-[#070B18] text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Sticky Top Navigation */}
      <header
        className={`sticky top-0 z-40 transition-all duration-200 border-b safe-top ${
          scrolled
            ? 'bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-slate-200 dark:border-slate-800 py-3 shadow-xs'
            : 'bg-[#0B1128] border-indigo-950 py-4'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <Link
            to="/"
            className="whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
          >
            <BrandLogo size="md" tone={scrolled && !isDark ? 'light' : 'dark'} />
          </Link>

          <nav
            aria-label="Primary Navigation"
            className={`hidden lg:flex items-center gap-7 text-sm font-medium ${
              scrolled ? 'text-slate-600 dark:text-slate-300' : 'text-slate-200'
            }`}
          >
            <a href="#features" className="nav-link-underline hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#portals" className="nav-link-underline hover:text-blue-400 transition-colors whitespace-nowrap shrink-0">
              For Schools
            </a>
            <a href="#how-it-works" className="nav-link-underline hover:text-purple-400 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#contact" className="nav-link-underline hover:text-amber-400 transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <ThemeToggleButton variant={scrolled ? 'icon' : 'dark-surface'} />
            <PWAInstallButton
              variant="compact"
              className={scrolled ? '' : '!bg-indigo-900/70 !text-white !border-indigo-700 hover:!bg-indigo-800'}
            />
            {activeUser ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(ROLE_HOME_ROUTES[activeUser.role])}
              >
                Open Dashboard
              </Button>
            ) : (
              <>
                <Link
                  to="/application-status"
                  className={`nav-link-underline text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    scrolled ? 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Track Application
                </Link>
                <Link
                  to="/login"
                  className={`nav-link-underline text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    scrolled ? 'text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  Sign In
                </Link>
                <Link
                  to="/register-institute"
                  className={`nav-link-underline text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    scrolled ? 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white' : 'text-cyan-200 hover:text-white'
                  }`}
                >
                  Register Institute
                </Link>
                <Button variant="primary" size="sm" onClick={() => navigate('/register-school')}>
                  Register School Free
                </Button>
              </>
            )}
          </div>

          <div className="flex lg:hidden items-center gap-2">
            <ThemeToggleButton variant={scrolled ? 'icon' : 'dark-surface'} />
            <PWAInstallButton
              variant="compact"
              className={scrolled ? '' : '!bg-indigo-900/70 !text-white !border-indigo-700 hover:!bg-indigo-800'}
            />
            <button
              type="button"
              className={`p-2 rounded-lg transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center ${scrolled ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800' : 'text-white hover:bg-indigo-900/60'}`}
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Responsive Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: MOTION_EASE.out }}
              className="lg:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-6 py-5 space-y-4 shadow-md"
            >
              <div className="flex flex-col gap-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
                <a href="#portals" onClick={() => setMobileMenuOpen(false)}>For Schools</a>
                <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How It Works</a>
                <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a>
                <a href="#contact" onClick={() => setMobileMenuOpen(false)}>Contact</a>
                <Link to="/application-status" onClick={() => setMobileMenuOpen(false)} className="text-teal-700 dark:text-blue-400">
                  Track Application Status
                </Link>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <PWAInstallButton variant="header" className="w-full" />
                <div className="flex items-center gap-3">
                  <Button variant="secondary" className="flex-1" onClick={() => navigate('/login')}>
                    Sign In
                  </Button>
                  <Button variant="primary" className="flex-1" onClick={() => navigate('/register-school')}>
                    Register School
                  </Button>
                </div>
                <Button variant="secondary" className="w-full" onClick={() => navigate('/register-institute')}>
                  Register Institute Free
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Hero Section: Cosmic Midnight Indigo with SJ Ribbon Spectrum Ambient Orbs & Emblem Showcase */}
      <section className="bg-gradient-to-br from-[#080D21] via-[#0E1638] to-[#16204E] text-white relative overflow-hidden">
        <div
          className="hidden md:block absolute -top-24 -right-12 w-[460px] h-[460px] rounded-full pointer-events-none opacity-25 blur-3xl animate-orb-slow"
          style={{ background: 'radial-gradient(circle, #FF6B00 0%, transparent 70%)' }}
          aria-hidden="true"
        />
        <div
          className="hidden md:block absolute top-1/4 right-1/4 w-[320px] h-[320px] rounded-full pointer-events-none opacity-25 blur-3xl animate-orb-reverse"
          style={{ background: 'radial-gradient(circle, #A855F7 0%, transparent 70%)' }}
          aria-hidden="true"
        />
        <div
          className="hidden md:block absolute -bottom-24 left-1/3 w-[360px] h-[360px] rounded-full pointer-events-none opacity-20 blur-3xl animate-orb-slow"
          style={{ background: 'radial-gradient(circle, #2563EB 0%, transparent 70%)' }}
          aria-hidden="true"
        />
        <div
          className="hidden md:block absolute -bottom-28 -left-24 w-[440px] h-[440px] rounded-full pointer-events-none opacity-25 blur-3xl animate-orb-reverse"
          style={{ background: 'radial-gradient(circle, #00D4FF 0%, transparent 70%)' }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 pointer-events-none opacity-15"
          style={{
            backgroundImage: 'radial-gradient(rgba(165,243,252,0.3) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />

        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 relative grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <motion.div
            variants={getStaggerContainerVariants(prefersReducedMotion, 0.08)}
            initial="hidden"
            animate="visible"
            className="lg:col-span-8 max-w-4xl"
          >
            <motion.p
              variants={getStaggerItemVariants(prefersReducedMotion, 10)}
              className="text-xs font-semibold text-cyan-300 tracking-wide mb-3.5"
            >
              100% Free for Schools &amp; Institutes · Verified Onboarding · Strict Tenant Isolation
            </motion.p>
            <motion.h1
              variants={getStaggerItemVariants(prefersReducedMotion, 14)}
              className="font-display font-bold tracking-tight text-white text-balance leading-[1.08]"
              style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.65rem)' }}
            >
              One unified platform connecting institutional leadership, teachers, and students.
            </motion.h1>
            <motion.p
              variants={getStaggerItemVariants(prefersReducedMotion, 12)}
              className="mt-5 text-base sm:text-lg text-slate-200/90 leading-relaxed max-w-2xl"
            >
              Register your school or institute completely free, receive dedicated role-specific Campus Access Codes upon
              verification, and run conflict-checked timetables, attendance, exams, and homework across dedicated portals.
            </motion.p>
            <motion.div
              variants={getStaggerItemVariants(prefersReducedMotion, 10)}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <Button variant="primary" size="lg" onClick={() => navigate('/register-school')}>
                Register Your School Free
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="!bg-white/10 !text-white !border-cyan-300/40 hover:!bg-white/20"
                onClick={() => navigate('/register-institute')}
              >
                Register as an Institute
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="!bg-transparent !text-white !border-indigo-300/40 hover:!bg-white/10"
                onClick={() => navigate(activeUser ? ROLE_HOME_ROUTES[activeUser.role] : '/login')}
              >
                {activeUser ? 'Go to My Portal' : 'Sign In'}
              </Button>
              <Link
                to="/application-status"
                className="inline-flex items-center justify-center px-3 py-3 text-sm font-medium text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap"
              >
                Track Application →
              </Link>
            </motion.div>
            <motion.div
              variants={getStaggerItemVariants(prefersReducedMotion, 10)}
              className="mt-10 pt-8 border-t border-indigo-400/25 grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-2xl"
            >
              <div>
                <p className="text-xl font-bold font-display tabular-nums text-cyan-300">4 Campus Portals</p>
                <p className="text-xs text-slate-300 mt-1">Email &amp; Google auto-routing</p>
              </div>
              <div>
                <p className="text-xl font-bold font-display tabular-nums text-purple-300">100% Free</p>
                <p className="text-xs text-slate-300 mt-1">Schools &amp; Institutes included</p>
              </div>
              <div>
                <p className="text-xl font-bold font-display tabular-nums text-amber-300">Role Access Codes</p>
                <p className="text-xs text-slate-300 mt-1">Auto-identifies campus, role &amp; class</p>
              </div>
            </motion.div>
          </motion.div>

          {/* Hero SJ Brand Mark Showcase */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.35, ease: MOTION_EASE.out }}
            className="hidden lg:flex lg:col-span-4 justify-center"
          >
            <div className="w-full max-w-[320px] rounded-2xl bg-[#090E23]/85 border border-indigo-400/25 p-7 shadow-2xl relative overflow-hidden">
              <div className="h-1 w-full sj-spectrum-bar absolute top-0 left-0" aria-hidden="true" />
              <div className="flex flex-col items-center text-center pt-2">
                <div className="w-40 h-40 flex items-center justify-center">
                  <img
                    src={SJ_LOGO_URL}
                    alt="SJ Academia One emblem"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain drop-shadow-[0_12px_28px_rgba(0,212,255,0.28)]"
                  />
                </div>
                <p className="mt-4 font-display text-lg font-bold text-white tracking-tight">SJ Academia One</p>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  Unified multi-tenant campus OS for Schools &amp; Coaching Institutes
                </p>
                <div className="mt-5 w-full pt-4 border-t border-indigo-400/20 grid grid-cols-2 gap-3 text-left text-xs">
                  <div>
                    <p className="text-cyan-300 font-semibold">AI Timetables</p>
                    <p className="text-slate-400 mt-0.5">Conflict-free slots</p>
                  </div>
                  <div>
                    <p className="text-amber-300 font-semibold">Geo Attendance</p>
                    <p className="text-slate-400 mt-0.5">Live campus verify</p>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="features" className="max-w-7xl mx-auto px-6 py-16">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-sky-700 dark:text-cyan-400 tracking-wide">Platform Capabilities</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight text-balance">
            Structured school administration without fragmented spreadsheets
          </h2>
        </div>

        <motion.div
          variants={getStaggerContainerVariants(prefersReducedMotion, 0.06)}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mt-10 grid md:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {[
            {
              num: '01',
              icon: Building2,
              bar: 'bg-cyan-500',
              iconColor: 'text-sky-600 dark:text-cyan-400',
              title: 'Multi-School Tenant Isolation',
              body: 'Every class, roster, attendance sheet, and result carries an enforced schoolId key verified in Firestore security rules.',
            },
            {
              num: '02',
              icon: ShieldCheck,
              bar: 'bg-blue-600',
              iconColor: 'text-blue-600 dark:text-blue-400',
              title: 'Unified Role-Free Sign-In',
              body: 'One login form for every user. Credentials automatically resolve role, school scope, and forced password resets.',
            },
            {
              num: '03',
              icon: CalendarClock,
              bar: 'bg-purple-600',
              iconColor: 'text-purple-600 dark:text-purple-400',
              title: 'Conflict-Checked Timetables & Rooms',
              body: 'Detect teacher, class, and room double-bookings plus room capacity conflicts before publishing schedules.',
            },
            {
              num: '04',
              icon: ClipboardCheck,
              bar: 'bg-gradient-to-r from-amber-400 to-orange-500',
              iconColor: 'text-orange-600 dark:text-amber-400',
              title: 'Audited Attendance & Bounded Marks',
              body: 'Teachers draft and submit daily attendance with change histories and enter exam marks validated against max marks.',
            },
            {
              num: '05',
              icon: BookOpenCheck,
              bar: 'bg-cyan-500',
              iconColor: 'text-sky-600 dark:text-cyan-400',
              title: 'Homework, Submissions & CSV Bulk Ops',
              body: 'Import students via validated CSV templates, assign homework, collect files, and return inline teacher feedback.',
            },
            {
              num: '06',
              icon: BellRing,
              bar: 'bg-purple-600',
              iconColor: 'text-purple-600 dark:text-purple-400',
              title: 'Push & In-App Notification Engine',
              body: 'Real-time alerts for announcements, homework reminders, and published exams with per-user preference controls.',
            },
          ].map((f) => {
            const Icon = f.icon;
            return (
              <motion.div
                key={f.num}
                variants={getStaggerItemVariants(prefersReducedMotion, 12)}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-indigo-700 hover:shadow-sm"
              >
                <div className={`h-1 w-full ${f.bar}`} aria-hidden="true" />
                <div className="p-5">
                  <div className="flex items-center justify-between mb-3.5">
                    <span className="text-xs font-mono text-slate-400">{f.num}</span>
                    <Icon className={`w-5 h-5 ${f.iconColor}`} />
                  </div>
                  <h3 className="text-base font-bold font-display text-[#0B1128] dark:text-white">{f.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{f.body}</p>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      </section>

      {/* Role-Based Portals + Free Forever Banner */}
      <section id="portals" className="bg-white dark:bg-slate-900/60 border-y border-slate-200 dark:border-slate-800 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-purple-700 dark:text-purple-400 tracking-wide">Role-Based Portals</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight text-balance">
                Least-privilege workspaces tailored to every school role
              </h2>
            </div>
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-50 dark:bg-indigo-950/60 border border-blue-200 dark:border-indigo-800 text-xs font-semibold text-[#0B1128] dark:text-cyan-200">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-cyan-400 shrink-0" />
              100% Free Unlimited Access for Every School
            </div>
          </div>

          <motion.div
            variants={getStaggerContainerVariants(prefersReducedMotion, 0.05)}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            className="mt-10 grid md:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            {[
              {
                role: 'Principal',
                scope: 'Campus Administration',
                bar: 'bg-purple-600',
                accent: 'text-purple-700 dark:text-purple-400',
                check: 'text-purple-600 dark:text-purple-400',
                items: ['GPS campus address setup', 'Coordinators, teachers & CSV', 'Classes, rooms & timetables', 'Exams, notices & reports'],
              },
              {
                role: 'Coordinator',
                scope: 'Assigned Classes',
                bar: 'bg-gradient-to-r from-amber-400 to-orange-500',
                accent: 'text-orange-700 dark:text-amber-400',
                check: 'text-orange-600 dark:text-amber-400',
                items: ['Monitor attendance alerts', 'Review class timetables', 'Coordinate exam dates', 'Flag issues for Principal'],
              },
              {
                role: 'Teacher',
                scope: 'Assigned Subjects',
                bar: 'bg-cyan-500',
                accent: 'text-sky-700 dark:text-cyan-400',
                check: 'text-sky-600 dark:text-cyan-400',
                items: ['Daily classes & agenda', 'Draft/submit attendance', 'Homework & marks entry', 'Upload learning materials'],
              },
              {
                role: 'Student',
                scope: 'Personal Portal',
                bar: 'bg-blue-600',
                accent: 'text-blue-700 dark:text-blue-400',
                check: 'text-blue-600 dark:text-blue-400',
                items: ['Weekly class timetable', 'Online homework upload', 'Published exam results', 'Attendance & resources'],
              },
            ].map((p) => (
              <motion.div
                key={p.role}
                variants={getStaggerItemVariants(prefersReducedMotion, 10)}
                className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:border-blue-200 dark:hover:border-indigo-700 hover:bg-white dark:hover:bg-slate-800/90 hover:shadow-xs"
              >
                <div className={`h-1 w-full ${p.bar}`} aria-hidden="true" />
                <div className="p-5 flex flex-col flex-1">
                  <p className={`text-xs font-semibold ${p.accent}`}>{p.scope}</p>
                  <h3 className="text-base font-bold font-display text-[#0B1128] dark:text-white mt-1">{p.role}</h3>
                  <ul className="mt-3.5 space-y-2 text-xs text-slate-600 dark:text-slate-300 flex-1">
                    {p.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className={`w-3.5 h-3.5 ${p.check} shrink-0 mt-0.5`} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* How Onboarding Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-16">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-orange-600 dark:text-amber-400 tracking-wide">Onboarding Workflow</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight text-balance">
            From school registration to live classrooms in four structured steps
          </h2>
        </div>

        <motion.div
          variants={getStaggerContainerVariants(prefersReducedMotion, 0.06)}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mt-10 grid md:grid-cols-4 gap-5"
        >
          {[
            { step: '01', bar: 'bg-cyan-500', numColor: 'text-sky-600 dark:text-cyan-400', title: 'Free 6-Step Application', desc: 'Submit School or Institute details, GPS-verified campus address, Principal, and academic structure to receive a trackable Application Number.' },
            { step: '02', bar: 'bg-blue-600', numColor: 'text-blue-600 dark:text-blue-400', title: 'Platform Verification', desc: 'Our verification team approves your institution and auto-issues a unique Access Code while enabling Principal Email & Google login.' },
            { step: '03', bar: 'bg-purple-600', numColor: 'text-purple-600 dark:text-purple-400', title: 'Post-Approval Setup', desc: 'Principal configures classes, sections, campus rooms, and pre-registers staff & student email IDs.' },
            { step: '04', bar: 'bg-gradient-to-r from-amber-400 to-orange-500', numColor: 'text-orange-600 dark:text-amber-400', title: 'Smart Member Access', desc: 'Registered emails enter directly on sign-in; members enter their role access code to auto-identify school, role & class.' },
          ].map((item) => (
            <motion.div
              key={item.step}
              variants={getStaggerItemVariants(prefersReducedMotion, 10)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-all duration-200 hover:border-blue-200 dark:hover:border-indigo-700 hover:shadow-sm"
            >
              <div className={`h-1 w-full ${item.bar}`} aria-hidden="true" />
              <div className="p-5">
                <p className={`text-2xl font-bold font-mono tabular-nums ${item.numColor}`}>{item.step}</p>
                <h3 className="mt-2.5 text-base font-bold font-display text-[#0B1128] dark:text-white">{item.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* FAQ + School Registration Enquiry & Contact */}
      <section id="faq" className="bg-white dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 py-16">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12 items-start">
          {/* FAQ Column */}
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold text-sky-700 dark:text-cyan-400 tracking-wide">Frequently Asked Questions</p>
            <h2 className="mt-2 text-2xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight">
              Security, access &amp; onboarding answers
            </h2>
            <div className="mt-5 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {FAQS.map((item, idx) => (
                <div key={item.q} className="py-3.5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                        openFaq === idx ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {openFaq === idx && (
                      <motion.p
                        initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={prefersReducedMotion ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: MOTION_EASE.out }}
                        className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed overflow-hidden"
                      >
                        {item.a}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </div>
              ))}
            </div>

            <div className="mt-6 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-sky-600 dark:text-cyan-400" />
                <span>{settings.supportEmail || 'support@academiaone.edu'}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>{settings.supportPhone || '+1 (800) 555-0199'}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <MapPin className="w-4 h-4 text-orange-600 dark:text-amber-400" />
                <span>Multi-Region Cloud Platform · 100% Free for Schools</span>
              </div>
            </div>
          </div>

          {/* School Registration Enquiry Form */}
          <div id="contact" className="lg:col-span-7 bg-[#F8FAFC] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="h-1 w-full sj-spectrum-bar" aria-hidden="true" />
            <div className="p-7">
            <h3 className="text-xl font-bold font-display text-[#0B1128] dark:text-white">
              School &amp; Institute Onboarding Enquiry
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Have questions before submitting your free school or institute application? Send a message directly to our onboarding team.
            </p>

            {settings.allowPublicRegistration === false ? (
              <div className="mt-6 p-5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-600 dark:text-slate-300">
                Public onboarding self-enquiries are currently paused by the platform administrator. Please contact{' '}
                <span className="font-semibold text-slate-900 dark:text-white">{settings.supportEmail}</span> directly.
              </div>
            ) : enquirySubmitted ? (
              <div className="mt-6 p-6 bg-green-50 dark:bg-emerald-950/40 border border-green-200 dark:border-emerald-800 rounded-lg">
                <p className="text-sm font-semibold text-green-900 dark:text-emerald-200">Enquiry received</p>
                <p className="text-sm text-green-800 dark:text-emerald-300 mt-1">
                  Thank you. Your onboarding enquiry has been logged for review by the platform administration team.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={() => setEnquirySubmitted(false)}
                >
                  Submit Another Enquiry
                </Button>
              </div>
            ) : (
              <form onSubmit={handleEnquirySubmit} className="mt-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">School Name *</label>
                    <input
                      type="text"
                      required
                      value={enquiry.schoolName}
                      onChange={(e) => setEnquiry({ ...enquiry, schoolName: e.target.value })}
                      placeholder="Enter school name"
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Contact Person *</label>
                    <input
                      type="text"
                      required
                      value={enquiry.contactName}
                      onChange={(e) => setEnquiry({ ...enquiry, contactName: e.target.value })}
                      placeholder="Enter contact person name"
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Official Email *</label>
                    <input
                      type="email"
                      required
                      value={enquiry.email}
                      onChange={(e) => setEnquiry({ ...enquiry, email: e.target.value })}
                      placeholder="Enter official email"
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Phone (Numbers only)</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={15}
                      value={enquiry.phone}
                      onChange={(e) => setEnquiry({ ...enquiry, phone: sanitizePhoneDigits(e.target.value) })}
                      placeholder="Enter phone number"
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums transition-colors focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Est. Students</label>
                    <input
                      type="number"
                      min={10}
                      max={20000}
                      value={enquiry.estimatedStudents}
                      onChange={(e) => setEnquiry({ ...enquiry, estimatedStudents: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg tabular-nums transition-colors focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Academic Requirements</label>
                  <textarea
                    rows={3}
                    value={enquiry.message}
                    onChange={(e) => setEnquiry({ ...enquiry, message: e.target.value })}
                    placeholder="Share grade levels, target start semester, or migration needs..."
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
                  />
                </div>

                {enquiryError && <p className="text-xs text-red-600 dark:text-red-400">{enquiryError}</p>}

                <div className="flex items-center justify-end">
                  <Button type="submit" variant="navy" loading={submittingEnquiry}>
                    {submittingEnquiry ? 'Submitting…' : 'Submit School Enquiry'}
                  </Button>
                </div>
              </form>
            )}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-[#0B1128] text-slate-300 border-t border-indigo-950">
        <div className="h-0.5 w-full sj-spectrum-bar" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <BrandLogo
              size="sm"
              tone="dark"
              subtitle="Free Multi-School Management Platform · Strict Tenant Isolation"
            />
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <Link to="/register-school" className="text-amber-300 hover:text-amber-200 font-medium transition-colors">Register School</Link>
            <Link to="/register-institute" className="text-cyan-300 hover:text-cyan-200 font-medium transition-colors">Register Institute</Link>
            <Link to="/application-status" className="hover:text-white transition-colors">Track Application</Link>
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <Link to="/login" className="hover:text-white transition-colors">Sign In</Link>
            <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
