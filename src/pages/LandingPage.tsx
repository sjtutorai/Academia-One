import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Users,
  GraduationCap,
  CalendarClock,
  ClipboardCheck,
  BookOpenCheck,
  Layers,
  Award,
  BarChart3,
  Menu,
  X,
  ArrowRight,
  ChevronDown,
  Check,
  Mail,
  Phone,
  MapPin,
  Sparkles,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, generateId } from '../lib/firebase';
import { ROLE_HOME_ROUTES } from '../lib/permissions';
import {
  getStaggerContainerVariants,
  getStaggerItemVariants,
  MOTION_EASE,
  VIEWPORT_ONCE,
} from '../lib/motion';
import { useAuth } from '../contexts/AuthContext';
import { LoginTriggerButton } from '../contexts/LoginTransitionContext';
import { ThemeToggleButton, useTheme } from '../contexts/ThemeContext';
import { Button, useToast } from '../components/ui/Primitives';
import { BrandLogo, SJ_LOGO_URL } from '../components/ui/BrandLogo';
import { PWAInstallButton } from '../components/shared/PWAControls';
import { isValidPhoneDigits, sanitizePhoneDigits } from '../lib/schoolCodes';
import { WordRevealHeading, RevealBlock } from '../components/ui/MotionPrimitives';
import {
  AnimatedDashboardPreview,
  PlatformStatsBand,
  TestimonialsCarousel,
} from '../components/landing/LandingShowcaseSections';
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

const FEATURE_CARDS = [
  {
    num: '01',
    icon: GraduationCap,
    bar: 'bg-gradient-to-r from-cyan-400 to-blue-600',
    iconColor: 'text-sky-600 dark:text-cyan-400',
    title: 'Student Management',
    body: 'Centralized student profiles, CSV bulk onboarding, guardian contacts, roll numbers, and strict school-scoped access.',
  },
  {
    num: '02',
    icon: Users,
    bar: 'bg-gradient-to-r from-blue-600 to-indigo-600',
    iconColor: 'text-blue-600 dark:text-blue-400',
    title: 'Teacher Management',
    body: 'Assign subjects, section ownership, and role access codes so faculty step straight into their assigned classes.',
  },
  {
    num: '03',
    icon: ClipboardCheck,
    bar: 'bg-gradient-to-r from-emerald-500 to-cyan-500',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    title: 'Attendance Management',
    body: 'Daily register drafting and submission with GPS campus verification, full audit logs, and real-time parent visibility.',
  },
  {
    num: '04',
    icon: Award,
    bar: 'bg-gradient-to-r from-purple-600 to-blue-600',
    iconColor: 'text-purple-600 dark:text-purple-400',
    title: 'Examination Management',
    body: 'Schedule multi-subject exams, enter bounded marks validated against max scores, and publish student report views.',
  },
  {
    num: '05',
    icon: BookOpenCheck,
    bar: 'bg-gradient-to-r from-amber-400 to-orange-500',
    iconColor: 'text-orange-600 dark:text-amber-400',
    title: 'Homework Management',
    body: 'Assign homework with reference attachments or blackboard images, collect student submissions, and send inline feedback.',
  },
  {
    num: '06',
    icon: Layers,
    bar: 'bg-gradient-to-r from-cyan-500 to-purple-600',
    iconColor: 'text-cyan-600 dark:text-cyan-400',
    title: 'Class Management',
    body: 'Organize grades, sections, campus rooms, and subject rosters cleanly with zero cross-school data overlap.',
  },
  {
    num: '07',
    icon: CalendarClock,
    bar: 'bg-gradient-to-r from-blue-600 to-purple-600',
    iconColor: 'text-indigo-600 dark:text-indigo-400',
    title: 'Timetable Management',
    body: 'Build conflict-checked weekly schedules from Period 1 onward with AI-assisted period balancing and Excel imports.',
  },
  {
    num: '08',
    icon: BarChart3,
    bar: 'bg-gradient-to-r from-purple-600 to-orange-500',
    iconColor: 'text-purple-600 dark:text-amber-400',
    title: 'Reports and Analytics',
    body: 'Track attendance trends, exam score distributions, coordinator alerts, and institutional readiness from one command hub.',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    bar: 'bg-cyan-500',
    badgeBg: 'from-cyan-500 to-blue-600',
    numColor: 'text-sky-600 dark:text-cyan-400',
    title: 'Register Your School',
    desc: 'Submit your School or Coaching Institute application free with GPS-verified campus coordinates and receive a trackable Application Number.',
  },
  {
    step: '02',
    bar: 'bg-blue-600',
    badgeBg: 'from-blue-600 to-indigo-600',
    numColor: 'text-blue-600 dark:text-blue-400',
    title: 'Configure Your Institution',
    desc: 'Once approved, receive dedicated Campus Access Codes and set up classrooms, sections, rooms, and exam structures in minutes.',
  },
  {
    step: '03',
    bar: 'bg-purple-600',
    badgeBg: 'from-purple-600 to-pink-600',
    numColor: 'text-purple-600 dark:text-purple-400',
    title: 'Add Teachers and Students',
    desc: 'Bulk-import student rosters via CSV or issue role access codes so faculty and learners connect to the right school automatically.',
  },
  {
    step: '04',
    bar: 'bg-gradient-to-r from-amber-400 to-orange-500',
    badgeBg: 'from-amber-400 to-orange-500',
    numColor: 'text-orange-600 dark:text-amber-400',
    title: 'Start Managing Your School',
    desc: 'Publish Period-1 timetables, record daily attendance, grade assessments, and share announcements across all four role portals.',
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

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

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
      {/* Sticky Top Navigation with Smooth Top Entrance & Scroll Glass Transition */}
      <motion.header
        initial={prefersReducedMotion ? false : { opacity: 0, y: -14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: MOTION_EASE.out }}
        className={`sticky top-0 z-40 transition-all duration-300 border-b safe-top ${
          scrolled
            ? 'bg-white/88 dark:bg-slate-900/88 backdrop-blur-md border-slate-200/90 dark:border-slate-800 py-3 shadow-sm'
            : 'bg-[#080D21]/92 backdrop-blur-sm border-indigo-950/70 py-4'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="shrink-0"
          >
            <Link
              to="/"
              className="whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity inline-flex"
            >
              <BrandLogo size="md" tone={scrolled && !isDark ? 'light' : 'dark'} />
            </Link>
          </motion.div>

          <nav
            aria-label="Primary Navigation"
            className={`hidden lg:flex items-center gap-6 text-sm font-medium ${
              scrolled ? 'text-slate-600 dark:text-slate-300' : 'text-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="nav-link-underline hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('portals')}
              className="nav-link-underline hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              For Schools
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="nav-link-underline hover:text-purple-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('testimonials')}
              className="nav-link-underline hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Testimonials
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('contact')}
              className="nav-link-underline hover:text-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Contact
            </button>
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
                <LoginTriggerButton
                  targetPath="/login"
                  variant="link"
                  className={`nav-link-underline text-sm font-medium transition-colors ${
                    scrolled ? 'text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  Sign In
                </LoginTriggerButton>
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
              <div className="flex flex-col gap-3 text-sm font-medium text-slate-700 dark:text-slate-200 items-start">
                <button type="button" onClick={() => scrollToSection('features')}>Features</button>
                <button type="button" onClick={() => scrollToSection('portals')}>For Schools</button>
                <button type="button" onClick={() => scrollToSection('how-it-works')}>How It Works</button>
                <button type="button" onClick={() => scrollToSection('testimonials')}>Testimonials</button>
                <button type="button" onClick={() => scrollToSection('faq')}>FAQ</button>
                <button type="button" onClick={() => scrollToSection('contact')}>Contact</button>
                <Link to="/application-status" onClick={() => setMobileMenuOpen(false)} className="text-teal-700 dark:text-blue-400">
                  Track Application Status
                </Link>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <PWAInstallButton variant="header" className="w-full" />
                <div className="flex items-center gap-3">
                  <LoginTriggerButton
                    targetPath="/login"
                    variant="outline"
                    size="md"
                    className="flex-1"
                    onBeforeNavigate={() => setMobileMenuOpen(false)}
                  >
                    Sign In
                  </LoginTriggerButton>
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
      </motion.header>

      {/* Hero Section: Cosmic Midnight Indigo with Animated Gradient Drift & Floating Particles */}
      <section className="bg-gradient-to-br from-[#080D21] via-[#0F1B46] to-[#1A1347] animate-gradient-slow text-white relative overflow-hidden">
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
        {/* Lightweight Decorative Floating Particles (GPU opacity/transform only, hidden on reduced motion/mobile) */}
        {!prefersReducedMotion && (
          <div className="hidden md:block pointer-events-none" aria-hidden="true">
            <span className="absolute top-20 left-[12%] w-2 h-2 rounded-full bg-cyan-400/50 animate-particle-float" />
            <span
              className="absolute top-44 left-[42%] w-1.5 h-1.5 rounded-full bg-purple-400/50 animate-particle-float"
              style={{ animationDelay: '1.6s' }}
            />
            <span
              className="absolute bottom-24 left-[24%] w-2.5 h-2.5 rounded-full bg-blue-400/40 animate-particle-float"
              style={{ animationDelay: '2.8s' }}
            />
            <span
              className="absolute top-32 right-[18%] w-2 h-2 rounded-full bg-amber-400/45 animate-particle-float"
              style={{ animationDelay: '0.9s' }}
            />
          </div>
        )}
        <div
          className="absolute inset-0 pointer-events-none opacity-15"
          style={{
            backgroundImage: 'radial-gradient(rgba(165,243,252,0.3) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />

        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 relative grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 max-w-4xl">
            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: MOTION_EASE.out }}
              className="text-xs font-semibold text-cyan-300 tracking-wide mb-3.5"
            >
              100% Free for Schools &amp; Institutes · Verified Onboarding · Strict Tenant Isolation
            </motion.p>

            <WordRevealHeading
              text="Transform Your School Management Experience"
              accentWords={['School', 'Management']}
              className="font-display font-bold tracking-tight text-white text-balance leading-[1.08]"
              style={{ fontSize: 'clamp(2.35rem, 4.3vw, 3.7rem)' }}
            />

            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.34, ease: MOTION_EASE.out }}
              className="mt-5 text-base sm:text-lg text-slate-200/95 leading-relaxed max-w-2xl"
            >
              One intelligent platform to manage students, teachers, academics and school operations effortlessly.
            </motion.p>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.48, ease: MOTION_EASE.out }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <Button
                variant="primary"
                size="lg"
                className="bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600 hover:from-cyan-400 hover:via-blue-500 hover:to-purple-500 border-0 shadow-lg hover:shadow-cyan-500/25 hover:scale-[1.02]"
                onClick={() => navigate(activeUser ? ROLE_HOME_ROUTES[activeUser.role] : '/register-school')}
              >
                {activeUser ? 'Open My Dashboard' : 'Get Started'}
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                size="lg"
                className="!bg-white/10 !text-white !border-cyan-300/40 hover:!bg-white/20 hover:scale-[1.02]"
                onClick={() => scrollToSection('features')}
              >
                Explore Features
              </Button>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.45, delay: 0.6 }}
              className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300"
            >
              <LoginTriggerButton
                targetPath="/login"
                variant="link"
                className="text-slate-200 hover:text-white font-medium transition-colors nav-link-underline !px-1 !py-0.5"
              >
                Sign In to Existing Portal
              </LoginTriggerButton>
              <span className="text-indigo-400/50" aria-hidden="true">·</span>
              <Link to="/register-institute" className="text-cyan-300 hover:text-cyan-200 font-medium transition-colors nav-link-underline">
                Register Coaching Institute
              </Link>
              <span className="text-indigo-400/50" aria-hidden="true">·</span>
              <Link to="/application-status" className="text-amber-300 hover:text-amber-200 font-medium transition-colors nav-link-underline">
                Track Application →
              </Link>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.66, ease: MOTION_EASE.out }}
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
          </div>

          {/* Hero SJ Brand Mark Showcase + Gently Floating Preview Cards */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, delay: 0.2, ease: MOTION_EASE.out }}
            className="hidden lg:flex lg:col-span-5 justify-center relative py-4"
          >
            {/* Floating top-left micro card */}
            <motion.div
              animate={prefersReducedMotion ? undefined : { y: [0, -7, 0] }}
              transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-2 left-2 z-10 rounded-xl bg-[#0B122C]/95 border border-cyan-400/35 px-3.5 py-2.5 shadow-xl backdrop-blur-md"
            >
              <p className="text-[10px] font-semibold text-cyan-300 uppercase tracking-wider">Period 1 Ready</p>
              <p className="text-xs font-bold text-white mt-0.5">AI Timetable Generator</p>
            </motion.div>

            {/* Center Brand Emblem Card */}
            <div className="w-full max-w-[330px] rounded-2xl bg-[#090E23]/90 border border-indigo-400/25 p-7 shadow-2xl relative overflow-hidden">
              <div className="h-1 w-full sj-spectrum-bar absolute top-0 left-0" aria-hidden="true" />
              <div className="flex flex-col items-center text-center pt-2">
                <motion.div
                  initial={prefersReducedMotion ? false : { scale: 0.86, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.6, delay: 0.28, ease: MOTION_EASE.out }}
                  className="w-40 h-40 flex items-center justify-center relative"
                >
                  <div
                    className="absolute inset-2 rounded-full bg-gradient-to-tr from-cyan-500/20 via-purple-500/15 to-amber-500/20 blur-xl"
                    aria-hidden="true"
                  />
                  <img
                    src={SJ_LOGO_URL}
                    alt="SJ Academia One emblem"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      if (e.currentTarget.dataset.fallbackApplied) return;
                      e.currentTarget.dataset.fallbackApplied = '1';
                      e.currentTarget.src = '/logo.png';
                    }}
                    className="relative w-full h-full object-contain drop-shadow-[0_12px_28px_rgba(0,212,255,0.3)]"
                  />
                </motion.div>
                <p className="mt-4 font-display text-lg font-bold text-white tracking-tight">SJ Academia One</p>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                  Smart School Management System for Schools &amp; Coaching Institutes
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

            {/* Floating bottom-right micro card */}
            <motion.div
              animate={prefersReducedMotion ? undefined : { y: [0, 7, 0] }}
              transition={{ duration: 6.2, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
              className="absolute -bottom-2 right-2 z-10 rounded-xl bg-[#0B122C]/95 border border-purple-400/35 px-3.5 py-2.5 shadow-xl backdrop-blur-md"
            >
              <p className="text-[10px] font-semibold text-purple-300 uppercase tracking-wider">Tenant Isolated</p>
              <p className="text-xs font-bold text-white mt-0.5">Strict Campus Security</p>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* Animated Dashboard Preview Section (KPI Count-ups, Trend Graph, Attendance Ring, Subject Bars) */}
      <AnimatedDashboardPreview />

      {/* 8 Core Management Features */}
      <section id="features" className="max-w-7xl mx-auto px-6 py-16">
        <RevealBlock direction="up" className="max-w-2xl">
          <p className="text-xs font-semibold text-sky-700 dark:text-cyan-400 tracking-wide">Platform Capabilities</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight text-balance">
            Eight integrated academic modules built for modern institutions
          </h2>
        </RevealBlock>

        <motion.div
          variants={getStaggerContainerVariants(prefersReducedMotion, 0.06)}
          initial="hidden"
          whileInView="visible"
          viewport={VIEWPORT_ONCE}
          className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {FEATURE_CARDS.map((f) => {
            const Icon = f.icon;
            return (
              <motion.div
                key={f.num}
                variants={getStaggerItemVariants(prefersReducedMotion, 14)}
                className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:border-blue-400/70 dark:hover:border-cyan-500/60 hover:shadow-md"
              >
                <div className={`h-1 w-full ${f.bar} transition-opacity duration-200 opacity-85 group-hover:opacity-100`} aria-hidden="true" />
                <div className="p-5">
                  <div className="flex items-center justify-between mb-3.5">
                    <span className="text-xs font-mono text-slate-400">{f.num}</span>
                    <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-3">
                      <Icon className={`w-5 h-5 ${f.iconColor}`} />
                    </div>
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
          <RevealBlock direction="up" className="flex flex-wrap items-end justify-between gap-4">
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
          </RevealBlock>

          <motion.div
            variants={getStaggerContainerVariants(prefersReducedMotion, 0.05)}
            initial="hidden"
            whileInView="visible"
            viewport={VIEWPORT_ONCE}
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
                className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-indigo-700 hover:bg-white dark:hover:bg-slate-800/90 hover:shadow-sm"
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

      {/* How It Works Section with Animated Connecting Line & Number Indicators */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-16">
        <RevealBlock direction="up" className="max-w-2xl">
          <p className="text-xs font-semibold text-orange-600 dark:text-amber-400 tracking-wide">How It Works</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight text-balance">
            From school registration to live classrooms in four structured steps
          </h2>
        </RevealBlock>

        <div className="relative mt-10">
          {/* Desktop Animated Connecting Gradient Line */}
          <div className="hidden md:block absolute top-6 left-[12%] right-[12%] h-0.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden" aria-hidden="true">
            <motion.div
              className="h-full w-full sj-spectrum-bar origin-left"
              initial={prefersReducedMotion ? { scaleX: 1 } : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.95, ease: MOTION_EASE.out }}
            />
          </div>

          <motion.div
            variants={getStaggerContainerVariants(prefersReducedMotion, 0.12)}
            initial="hidden"
            whileInView="visible"
            viewport={VIEWPORT_ONCE}
            className="grid md:grid-cols-4 gap-5 relative"
          >
            {HOW_IT_WORKS_STEPS.map((item, idx) => (
              <motion.div
                key={item.step}
                variants={getStaggerItemVariants(prefersReducedMotion, 14)}
                className="flex flex-col"
              >
                {/* Animated Number Indicator */}
                <div className="flex items-center gap-3 mb-4">
                  <motion.div
                    initial={prefersReducedMotion ? { scale: 1 } : { scale: 0.75, opacity: 0 }}
                    whileInView={{ scale: 1, opacity: 1 }}
                    viewport={VIEWPORT_ONCE}
                    transition={{
                      duration: 0.35,
                      delay: prefersReducedMotion ? 0 : 0.1 + idx * 0.12,
                      ease: MOTION_EASE.out,
                    }}
                    className={`w-12 h-12 rounded-xl bg-gradient-to-br ${item.badgeBg} text-white font-mono font-bold text-base flex items-center justify-center shadow-md ring-4 ring-[#F8FAFC] dark:ring-[#070B18] shrink-0`}
                  >
                    {item.step}
                  </motion.div>
                  <span className={`text-xs font-semibold uppercase tracking-wider ${item.numColor} md:hidden`}>
                    Step {item.step}
                  </span>
                </div>

                <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 dark:hover:border-indigo-700 hover:shadow-sm">
                  <div className={`h-1 w-full ${item.bar}`} aria-hidden="true" />
                  <div className="p-5">
                    <h3 className="text-base font-bold font-display text-[#0B1128] dark:text-white">{item.title}</h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Platform Architecture Statistics Band */}
      <PlatformStatsBand />

      {/* Interactive Testimonials Carousel */}
      <TestimonialsCarousel />

      {/* FAQ + School Registration Enquiry & Contact */}
      <section id="faq" className="bg-white dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 py-16">
        <RevealBlock direction="up" className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12 items-start">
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
        </RevealBlock>
      </section>

      {/* Premium Animated Footer */}
      <footer className="bg-[#0B1128] text-slate-300 border-t border-indigo-950 overflow-hidden">
        <div className="h-0.5 w-full sj-spectrum-bar" aria-hidden="true" />
        <RevealBlock direction="up" distance={12} className="max-w-7xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.5, ease: MOTION_EASE.out }}
          >
            <BrandLogo
              size="sm"
              tone="dark"
              subtitle="Smart School Management System · Strict Tenant Isolation"
            />
          </motion.div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <Link to="/register-school" className="nav-link-underline text-amber-300 hover:text-amber-200 font-medium transition-colors">Register School</Link>
            <Link to="/register-institute" className="nav-link-underline text-cyan-300 hover:text-cyan-200 font-medium transition-colors">Register Institute</Link>
            <Link to="/application-status" className="nav-link-underline hover:text-white transition-colors">Track Application</Link>
            <button type="button" onClick={() => scrollToSection('features')} className="nav-link-underline hover:text-white transition-colors cursor-pointer">Features</button>
            <LoginTriggerButton
              targetPath="/login"
              variant="link"
              className="nav-link-underline text-slate-300 hover:text-white transition-colors !px-1 !py-0.5"
            >
              Sign In
            </LoginTriggerButton>
            <Link to="/privacy" className="nav-link-underline hover:text-white transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="nav-link-underline hover:text-white transition-colors">Terms of Service</Link>
            <div className="flex items-center gap-2 pl-2 border-l border-indigo-900/80">
              <a
                href={`mailto:${settings.supportEmail || 'support@academiaone.edu'}`}
                aria-label="Email Support"
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-cyan-300 transition-all duration-200 hover:-translate-y-0.5 hover:scale-105"
              >
                <Mail className="w-3.5 h-3.5" />
              </a>
              <Link
                to="/privacy"
                aria-label="Campus Security Standards"
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-purple-300 transition-all duration-200 hover:-translate-y-0.5 hover:scale-105"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/application-status"
                aria-label="Track School Portal"
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-amber-300 transition-all duration-200 hover:-translate-y-0.5 hover:scale-105"
              >
                <Globe className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </RevealBlock>
      </footer>
    </div>
  );
}
