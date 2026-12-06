import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Users,
  GraduationCap,
  CalendarCheck,
  BookOpen,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Quote,
} from 'lucide-react';
import {
  getStaggerContainerVariants,
  getStaggerItemVariants,
  MOTION_EASE,
  VIEWPORT_ONCE,
} from '../../lib/motion';
import {
  AnimatedProgressBar,
  AnimatedProgressRing,
  CountUpNumber,
  RevealBlock,
} from '../ui/MotionPrimitives';

const SAMPLE_PERFORMANCE_POINTS = [
  { term: 'Term 1', score: 78 },
  { term: 'Unit 2', score: 82 },
  { term: 'Midterm', score: 85 },
  { term: 'Unit 4', score: 89 },
  { term: 'Finals', score: 93 },
];

const SAMPLE_SUBJECTS = [
  { name: 'Mathematics & STEM', pct: 91, bar: 'bg-gradient-to-r from-cyan-500 to-blue-600' },
  { name: 'Physical Sciences', pct: 88, bar: 'bg-gradient-to-r from-blue-600 to-purple-600' },
  { name: 'Languages & Literature', pct: 94, bar: 'bg-gradient-to-r from-purple-600 to-orange-500' },
  { name: 'Computer Science', pct: 96, bar: 'bg-gradient-to-r from-amber-400 to-orange-500' },
];

/**
 * Interactive Sample School Dashboard Preview
 * Animates counts, SVG trend path drawing, circular attendance ring, and subject bars when scrolled into view.
 */
export function AnimatedDashboardPreview() {
  const prefersReducedMotion = useReducedMotion();

  // Build SVG polyline path across 360x120 viewBox
  const width = 360;
  const height = 112;
  const padX = 18;
  const padY = 14;
  const minScore = 70;
  const maxScore = 100;

  const coords = SAMPLE_PERFORMANCE_POINTS.map((pt, idx) => {
    const x = padX + (idx / (SAMPLE_PERFORMANCE_POINTS.length - 1)) * (width - padX * 2);
    const y =
      height - padY - ((pt.score - minScore) / (maxScore - minScore)) * (height - padY * 2);
    return { ...pt, x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - 6} L ${coords[0].x.toFixed(1)} ${height - 6} Z`;

  return (
    <section className="max-w-7xl mx-auto px-6 py-16">
      <RevealBlock direction="up" className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-blue-600 dark:text-cyan-400 tracking-wide">
            Live Workspace Preview
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight text-balance">
            Real-time campus visibility built for leadership, faculty, and families
          </h2>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          Illustrative sample metrics · Actual portals sync live via Firestore
        </span>
      </RevealBlock>

      <RevealBlock direction="scale">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-lg">
          <div className="h-1 w-full sj-spectrum-bar" aria-hidden="true" />

          {/* Window Chrome Bar */}
          <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-semibold">
              <span className="inline-block w-2 h-2 rounded-full bg-cyan-500" aria-hidden="true" />
              SJ Academia One · Principal Command Overview (Sample)
            </div>
            <span className="font-mono text-[11px] text-slate-400 hidden sm:inline">
              Academic Year 2026–2027
            </span>
          </div>

          <div className="p-5 sm:p-7 space-y-6">
            {/* 4 Animated KPI Summary Cards */}
            <motion.div
              variants={getStaggerContainerVariants(prefersReducedMotion, 0.08)}
              initial="hidden"
              whileInView="visible"
              viewport={VIEWPORT_ONCE}
              className="grid grid-cols-2 lg:grid-cols-4 gap-4"
            >
              {[
                {
                  label: 'Total Students',
                  value: 1240,
                  suffix: '',
                  decimals: 0,
                  sub: 'Across Grades 1–12',
                  icon: GraduationCap,
                  tone: 'text-blue-600 dark:text-blue-400',
                  bar: 'bg-blue-600',
                },
                {
                  label: 'Total Teachers',
                  value: 68,
                  suffix: '',
                  decimals: 0,
                  sub: 'Subject & Class Leads',
                  icon: Users,
                  tone: 'text-sky-600 dark:text-cyan-400',
                  bar: 'bg-cyan-500',
                },
                {
                  label: 'Attendance',
                  value: 96.4,
                  suffix: '%',
                  decimals: 1,
                  sub: 'Daily register average',
                  icon: CalendarCheck,
                  tone: 'text-green-600 dark:text-emerald-400',
                  bar: 'bg-green-600',
                },
                {
                  label: 'Classes',
                  value: 36,
                  suffix: '',
                  decimals: 0,
                  sub: 'Sections & Smart Rooms',
                  icon: BookOpen,
                  tone: 'text-purple-600 dark:text-purple-400',
                  bar: 'bg-purple-600',
                },
              ].map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <motion.div
                    key={kpi.label}
                    variants={getStaggerItemVariants(prefersReducedMotion, 12)}
                    whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                    className="bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl p-4 transition-shadow duration-200 hover:shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</span>
                      <Icon className={`w-4 h-4 ${kpi.tone}`} />
                    </div>
                    <p className={`text-2xl font-bold font-display mt-2 ${kpi.tone}`}>
                      <CountUpNumber
                        value={kpi.value}
                        decimals={kpi.decimals}
                        suffix={kpi.suffix}
                        duration={0.95}
                      />
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{kpi.sub}</p>
                    <div className="mt-2.5">
                      <AnimatedProgressBar
                        percent={kpi.label === 'Attendance' ? 96.4 : 84}
                        barClassName={kpi.bar}
                        heightClassName="h-1"
                      />
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>

            {/* Academic Performance Trend Chart + Subject Progress + Attendance Gauge */}
            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              {/* Animated SVG Performance Graph */}
              <div className="lg:col-span-7 bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold font-display text-[#0B1128] dark:text-white flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                      Academic Performance Trend
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Sample school-wide average score progression across assessment terms
                    </p>
                  </div>
                  <span className="text-xs font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    +15% YoY
                  </span>
                </div>

                <div className="w-full overflow-hidden">
                  <svg
                    viewBox={`0 0 ${width} ${height + 18}`}
                    className="w-full h-36 sm:h-44 overflow-visible"
                    aria-label="Sample academic performance line chart"
                  >
                    <defs>
                      <linearGradient id="sjPreviewLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#00D4FF" />
                        <stop offset="35%" stopColor="#2563EB" />
                        <stop offset="70%" stopColor="#A855F7" />
                        <stop offset="100%" stopColor="#FF6B00" />
                      </linearGradient>
                      <linearGradient id="sjPreviewAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
                      </linearGradient>
                    </defs>

                    {/* Subtle horizontal grid lines */}
                    {[0.25, 0.5, 0.75].map((ratio) => {
                      const gy = height * ratio;
                      return (
                        <line
                          key={ratio}
                          x1={padX}
                          y1={gy}
                          x2={width - padX}
                          y2={gy}
                          className="stroke-slate-200 dark:stroke-slate-700"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                      );
                    })}

                    {/* Area fade under path */}
                    <motion.path
                      d={areaPath}
                      fill="url(#sjPreviewAreaGrad)"
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                      whileInView={{ opacity: 1 }}
                      viewport={VIEWPORT_ONCE}
                      transition={{ duration: 0.7, delay: 0.25, ease: MOTION_EASE.out }}
                    />

                    {/* Progressive pathLength stroke drawing */}
                    <motion.path
                      d={linePath}
                      fill="none"
                      stroke="url(#sjPreviewLineGrad)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                      whileInView={{ pathLength: 1 }}
                      viewport={VIEWPORT_ONCE}
                      transition={{ duration: 1.05, ease: MOTION_EASE.out }}
                    />

                    {/* Data points + X-axis labels */}
                    {coords.map((pt, idx) => (
                      <g key={pt.term}>
                        <motion.circle
                          cx={pt.x}
                          cy={pt.y}
                          r="4.2"
                          className="fill-white dark:fill-slate-900 stroke-blue-600 dark:stroke-cyan-400"
                          strokeWidth="2.4"
                          initial={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0 }}
                          whileInView={{ opacity: 1, scale: 1 }}
                          viewport={VIEWPORT_ONCE}
                          transition={{
                            duration: 0.24,
                            delay: prefersReducedMotion ? 0 : 0.25 + idx * 0.14,
                            ease: MOTION_EASE.out,
                          }}
                        />
                        <text
                          x={pt.x}
                          y={height + 12}
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 text-[10px] font-medium"
                        >
                          {pt.term}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </div>

              {/* Subject Mastery Bars + Attendance Ring */}
              <div className="lg:col-span-5 bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold font-display text-[#0B1128] dark:text-white">
                      Academic &amp; Attendance Snapshot
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Department pass completion &amp; daily attendance rate
                    </p>
                  </div>
                  <AnimatedProgressRing
                    percent={96.4}
                    size={72}
                    strokeWidth={7}
                    label="96%"
                    sublabel="Present"
                    strokeColor="#06B6D4"
                  />
                </div>

                <div className="space-y-3">
                  {SAMPLE_SUBJECTS.map((subj, idx) => (
                    <div key={subj.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">{subj.name}</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                          <CountUpNumber value={subj.pct} suffix="%" duration={0.85} />
                        </span>
                      </div>
                      <AnimatedProgressBar
                        percent={subj.pct}
                        barClassName={subj.bar}
                        delay={0.1 + idx * 0.08}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </RevealBlock>
    </section>
  );
}

/**
 * Platform Capabilities & Architecture Statistics Band
 */
export function PlatformStatsBand() {
  const prefersReducedMotion = useReducedMotion();

  const items = [
    {
      value: 4,
      suffix: '',
      title: 'Smart School Administration',
      desc: 'Dedicated portals for Principal, Coordinator, Teacher, and Student workflows',
      color: 'text-cyan-300',
    },
    {
      value: 6,
      suffix: ' Steps',
      title: 'Digital Academic Management',
      desc: 'Structured school verification and automated Campus Access Code provisioning',
      color: 'text-blue-300',
    },
    {
      value: 100,
      suffix: '%',
      title: 'Centralised School Information',
      desc: 'Strict tenant isolation across rosters, attendance, exams, and results',
      color: 'text-purple-300',
    },
    {
      value: 0,
      prefix: '$',
      suffix: '',
      title: 'Connected School Community',
      desc: 'Completely free unlimited access for verified schools and coaching institutes',
      color: 'text-amber-300',
    },
  ];

  return (
    <section id="statistics" className="bg-gradient-to-r from-[#080D21] via-[#0E1638] to-[#131D42] text-white border-y border-indigo-950 py-14">
      <div className="max-w-7xl mx-auto px-6">
        <motion.div
          variants={getStaggerContainerVariants(prefersReducedMotion, 0.08)}
          initial="hidden"
          whileInView="visible"
          viewport={VIEWPORT_ONCE}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6"
        >
          {items.map((item) => (
            <motion.div
              key={item.title}
              variants={getStaggerItemVariants(prefersReducedMotion, 14)}
              className="rounded-xl bg-white/5 border border-indigo-400/20 p-5"
            >
              <p className={`text-3xl font-extrabold font-display tabular-nums ${item.color}`}>
                <CountUpNumber
                  value={item.value}
                  prefix={item.prefix || ''}
                  suffix={item.suffix}
                  duration={0.9}
                />
              </p>
              <h3 className="mt-2 text-sm font-bold text-white">{item.title}</h3>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">{item.desc}</p>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

const TESTIMONIALS = [
  {
    quote:
      'Replacing three separate spreadsheets with SJ Academia One gave our coordinators instant timetable conflict checks and cut daily attendance reconciliation down to minutes.',
    author: 'Dr. Meera Kulkarni',
    role: 'Academic Principal',
    institution: 'Sample Institution Feedback · K-12 Campus',
  },
  {
    quote:
      'Role-specific access codes made onboarding 45 faculty members and 900 students straightforward. Everyone signs into one page and lands directly in their authorized workspace.',
    author: 'Rajeshwar Nair',
    role: 'School Administrator',
    institution: 'Sample Institution Feedback · Senior Secondary School',
  },
  {
    quote:
      'Publishing homework with blackboard photos, marking attendance in class, and entering bounded exam scores from one clean dashboard saves hours every week.',
    author: 'Ananya Deshmukh',
    role: 'Senior Science Teacher',
    institution: 'Sample Institution Feedback · Science Faculty',
  },
];

/**
 * Interactive Testimonials Carousel (Auto-rotate with pause on hover, arrow & dot navigation)
 */
export function TestimonialsCarousel() {
  const prefersReducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setDirection(1);
      setIndex((i) => (i + 1) % TESTIMONIALS.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused]);

  const goTo = (nextIdx: number, dir: number) => {
    setDirection(dir);
    setIndex((nextIdx + TESTIMONIALS.length) % TESTIMONIALS.length);
  };

  const current = TESTIMONIALS[index];

  return (
    <section id="testimonials" className="max-w-7xl mx-auto px-6 py-16">
      <RevealBlock direction="up" className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-purple-700 dark:text-purple-400 tracking-wide">
            Educator Perspectives
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold font-display text-[#0B1128] dark:text-white tracking-tight text-balance">
            Designed around real school administration workflows
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goTo(index - 1, -1)}
            aria-label="Previous testimonial"
            className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-cyan-400 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1, 1)}
            aria-label="Next testimonial"
            className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-cyan-400 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </RevealBlock>

      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs"
      >
        <div className="h-1 w-full sj-spectrum-bar" aria-hidden="true" />
        <div className="p-6 sm:p-10 min-h-[210px] flex flex-col justify-between">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={index}
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: direction >= 0 ? 24 : -24 }
              }
              animate={{ opacity: 1, x: 0 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, x: direction >= 0 ? -24 : 24 }
              }
              transition={{ duration: 0.28, ease: MOTION_EASE.out }}
              className="space-y-5"
            >
              <Quote className="w-7 h-7 text-blue-500/40 dark:text-cyan-400/40" aria-hidden="true" />
              <blockquote className="text-base sm:text-lg font-medium text-[#0B1128] dark:text-slate-100 leading-relaxed max-w-4xl">
                “{current.quote}”
              </blockquote>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-sm font-bold font-display text-[#0B1128] dark:text-white">
                    {current.author}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {current.role} · {current.institution}
                  </p>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Pagination Indicators */}
          <div className="flex items-center justify-between gap-4 mt-6">
            <div className="flex items-center gap-2" role="tablist" aria-label="Testimonial slides">
              {TESTIMONIALS.map((t, idx) => (
                <button
                  key={t.author}
                  type="button"
                  role="tab"
                  aria-selected={idx === index}
                  aria-label={`Show feedback from ${t.author}`}
                  onClick={() => goTo(idx, idx > index ? 1 : -1)}
                  className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                    idx === index
                      ? 'w-7 sj-spectrum-bar'
                      : 'w-2 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {paused ? 'Paused' : 'Auto-rotating'} · {index + 1} / {TESTIMONIALS.length}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
