import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { BookOpen, Building2, Check, CheckSquare, Copy, GraduationCap, Layers, Plus, Square, X } from 'lucide-react';
import {
  formatStudentFourCodeMessage,
  groupClassesByGrade,
  sortClassesInOrder,
  summarizeClassesByGrade,
  type StudentFourCodePack,
} from '../../lib/schoolCodes';
import {
  deduplicateClassSubjects,
  deduplicateSubjectNames,
  doesTeacherMatchSubject,
  getCanonicalSubjectDisplayName,
  getStrictSubjectKey,
} from '../../lib/subjectMatching';
import { MOTION_EASE } from '../../lib/motion';
import { Button, Modal, useToast } from '../ui/Primitives';
import type { SchoolClass, Subject } from '../../types/models';

// ============================================================================
// 1. Grade Dropdown -> Ordered Section Toggles Picker (Teachers & Coordinators)
// ============================================================================
export function GradeDropdownClassPicker({
  classes,
  selectedClassIds,
  onChange,
  label = 'Assigned Classes',
  helperText,
  disabled = false,
}: {
  classes: SchoolClass[];
  selectedClassIds: string[];
  onChange: (nextIds: string[]) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const gradeGroups = useMemo(() => groupClassesByGrade(classes), [classes]);
  const [activeGrade, setActiveGrade] = useState<string>(() => gradeGroups[0]?.gradeLevel || '');

  const resolvedGrade = useMemo(() => {
    if (gradeGroups.some((g) => g.gradeLevel === activeGrade)) return activeGrade;
    return gradeGroups[0]?.gradeLevel || '';
  }, [gradeGroups, activeGrade]);

  const currentGroup = useMemo(
    () => gradeGroups.find((g) => g.gradeLevel === resolvedGrade) || null,
    [gradeGroups, resolvedGrade],
  );

  const selectedSet = useMemo(() => new Set(selectedClassIds), [selectedClassIds]);

  const selectedSummaries = useMemo(() => {
    const selectedClasses = classes.filter((c) => selectedSet.has(c.id));
    return summarizeClassesByGrade(selectedClasses, classes);
  }, [classes, selectedSet]);

  if (gradeGroups.length === 0) {
    return (
      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">
        No classes or sections have been configured yet. Add classes first under Classes &amp; Subjects.
      </div>
    );
  }

  const currentSections = currentGroup?.sections || [];
  const allCurrentSelected =
    currentSections.length > 0 && currentSections.every((c) => selectedSet.has(c.id));
  const someCurrentSelected = currentSections.some((c) => selectedSet.has(c.id));

  const toggleSection = (classId: string) => {
    if (disabled) return;
    if (selectedSet.has(classId)) {
      onChange(selectedClassIds.filter((id) => id !== classId));
    } else {
      onChange([...selectedClassIds, classId]);
    }
  };

  const toggleAllInCurrentGrade = () => {
    if (disabled || !currentGroup) return;
    const idsInGrade = currentGroup.sections.map((c) => c.id);
    if (allCurrentSelected) {
      const drop = new Set(idsInGrade);
      onChange(selectedClassIds.filter((id) => !drop.has(id)));
    } else {
      const merged = new Set([...selectedClassIds, ...idsInGrade]);
      onChange(Array.from(merged));
    }
  };

  const removeGrade = (gradeLevel: string) => {
    if (disabled) return;
    const grp = gradeGroups.find((g) => g.gradeLevel === gradeLevel);
    if (!grp) return;
    const drop = new Set(grp.sections.map((c) => c.id));
    onChange(selectedClassIds.filter((id) => !drop.has(id)));
  };

  const selectAllSchool = () => {
    if (disabled) return;
    onChange(classes.map((c) => c.id));
  };

  const clearAll = () => {
    if (disabled) return;
    onChange([]);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">{label}</p>
          {helperText && <p className="text-[11px] text-slate-500 mt-0.5">{helperText}</p>}
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            disabled={disabled}
            onClick={selectAllSchool}
            className="font-medium text-teal-700 hover:text-teal-900 disabled:opacity-40 cursor-pointer"
          >
            Select All Grades
          </button>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            disabled={disabled || selectedClassIds.length === 0}
            onClick={clearAll}
            className="font-medium text-slate-500 hover:text-red-600 disabled:opacity-40 cursor-pointer"
          >
            Clear All
          </button>
        </div>
      </div>

      {/* Step 1: Ordered Grade Dropdown + One-Click Select All for Grade */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="flex-1 min-w-0">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              1. Choose Grade / Class
            </label>
            <select
              value={resolvedGrade}
              disabled={disabled}
              onChange={(e) => setActiveGrade(e.target.value)}
              className="w-full px-3 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
            >
              {gradeGroups.map((group) => {
                const count = group.sections.filter((c) => selectedSet.has(c.id)).length;
                const statusSuffix =
                  count === 0
                    ? `(${group.sections.length} section${group.sections.length === 1 ? '' : 's'})`
                    : count === group.sections.length
                      ? `— All ${group.sections.length} selected`
                      : `— ${count} of ${group.sections.length} selected`;
                return (
                  <option key={group.gradeLevel} value={group.gradeLevel}>
                    {group.gradeLevel} {statusSuffix}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="sm:pt-5 shrink-0">
            <button
              type="button"
              disabled={disabled}
              onClick={toggleAllInCurrentGrade}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                allCurrentSelected
                  ? 'bg-[#0B1128] text-white border-[#0B1128] hover:bg-[#131D42]'
                  : someCurrentSelected
                    ? 'bg-teal-50 text-teal-800 border-teal-300 hover:bg-teal-100'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {allCurrentSelected ? (
                <>
                  <CheckSquare className="w-3.5 h-3.5" />
                  All {resolvedGrade} Selected
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5" />
                  Select All {resolvedGrade}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Step 2: Ordered A-Z Sections inside Selected Grade */}
        {currentGroup && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-600">
              2. Toggle Sections in {currentGroup.gradeLevel} (Ordered A–Z)
            </p>
            <AnimatePresence mode="wait">
              <motion.div
                key={currentGroup.gradeLevel}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: MOTION_EASE.out }}
                className="grid grid-cols-2 sm:grid-cols-4 gap-2"
              >
                {currentGroup.sections.map((cl) => {
                  const isSel = selectedSet.has(cl.id);
                  return (
                    <button
                      key={cl.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleSection(cl.id)}
                      className={`px-3 py-2 text-xs rounded-lg border transition-all duration-150 flex items-center justify-between gap-2 cursor-pointer ${
                        isSel
                          ? 'bg-[#0B1128] text-white border-[#0B1128] shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400 hover:bg-teal-50/40'
                      }`}
                    >
                      <span className="font-semibold truncate">Section {cl.section}</span>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          isSel ? 'text-teal-200' : 'text-slate-400'
                        }`}
                      >
                        {cl.code}
                      </span>
                    </button>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Selected Ordered Grade Summary */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-slate-500 tabular-nums">
          Selected Scope ({selectedClassIds.length} section{selectedClassIds.length === 1 ? '' : 's'} across{' '}
          {selectedSummaries.length} grade{selectedSummaries.length === 1 ? '' : 's'})
        </p>
        {selectedSummaries.length === 0 ? (
          <p className="text-xs text-slate-400 italic">No classes selected yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selectedSummaries.map((item) => (
              <motion.div
                key={item.gradeLevel}
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15, ease: MOTION_EASE.out }}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-800"
              >
                <span className="font-semibold text-[#0B1128]">{item.gradeLevel}</span>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-600">{item.sectionsLabel}</span>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => removeGrade(item.gradeLevel)}
                    aria-label={`Remove ${item.gradeLevel}`}
                    className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 2. Animated Ordered Assigned Classes Panel (Coordinator & Teacher Dashboards)
// ============================================================================
export function AnimatedAssignedClassesPanel({
  assignedClasses,
  allSchoolClasses,
  emptyLabel = 'No classes assigned yet',
  title = 'Assigned Classes',
}: {
  assignedClasses: SchoolClass[];
  allSchoolClasses?: SchoolClass[];
  emptyLabel?: string;
  title?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const summaries = useMemo(
    () => summarizeClassesByGrade(assignedClasses, allSchoolClasses || assignedClasses),
    [assignedClasses, allSchoolClasses],
  );

  if (summaries.length === 0) {
    return (
      <div className="pt-3 border-t border-slate-100">
        <p className="text-xs font-medium text-slate-500">{title}</p>
        <p className="text-xs text-slate-400 mt-1">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <div className="pt-4 border-t border-slate-100 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-teal-600" />
          {title}
        </p>
        <p className="text-xs text-slate-500 tabular-nums">
          {summaries.length} Grade{summaries.length === 1 ? '' : 's'} · {assignedClasses.length} Section
          {assignedClasses.length === 1 ? '' : 's'}
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {summaries.map((group, idx) => (
          <motion.div
            key={group.gradeLevel}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.2,
              delay: prefersReducedMotion ? 0 : Math.min(idx * 0.04, 0.28),
              ease: MOTION_EASE.out,
            }}
            className="p-3 rounded-lg bg-slate-50/90 border border-slate-200/90 hover:border-teal-300 hover:bg-white transition-colors"
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-bold font-display text-[#0B1128]">{group.gradeLevel}</p>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {group.assignedCount} sec
              </span>
            </div>
            <p className="text-xs text-teal-800 font-medium mt-1">
              {group.sectionsLabel}
            </p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 3. Separate Standalone School Code Banner Card
// ============================================================================
export function SeparateSchoolCodeCard({
  schoolCode,
  schoolName,
  subtitle = 'Share this School Code separately with students and staff when they join your campus.',
}: {
  schoolCode: string;
  schoolName?: string;
  subtitle?: string;
}) {
  const { pushToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!schoolCode) return;
    navigator.clipboard?.writeText(schoolCode);
    setCopied(true);
    pushToast('success', `School Code ${schoolCode} copied.`);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-lg bg-[#0B1128] text-white flex items-center justify-center shrink-0">
          <Building2 className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-teal-700">
            School Code{schoolName ? ` · ${schoolName}` : ''}
          </p>
          <div className="flex flex-wrap items-baseline gap-2.5 mt-0.5">
            <span className="text-2xl font-bold font-mono tracking-wider text-[#0B1128] tabular-nums">
              {schoolCode || '—'}
            </span>
            <span className="text-xs text-slate-500">
              Required as Code 1 of 4 for student login
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">{subtitle}</p>
        </div>
      </div>

      <Button variant="primary" size="sm" onClick={handleCopy} disabled={!schoolCode} className="shrink-0">
        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        {copied ? 'School Code Copied' : 'Copy School Code'}
      </Button>
    </div>
  );
}

// ============================================================================
// 4. Student 4-Code Login Pack Modal (View & Copy Individual or All 4 Codes)
// ============================================================================
export function StudentFourCodesModal({
  pack,
  onClose,
}: {
  pack: StudentFourCodePack | null;
  onClose: () => void;
}) {
  const { pushToast } = useToast();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyValue = (key: string, value: string, label: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    pushToast('success', `${label} copied.`);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  if (!pack) return null;

  const fullMessage = formatStudentFourCodeMessage(pack);
  const rows = [
    {
      key: 'school',
      step: '1',
      label: 'School Code',
      value: pack.schoolCode,
      meta: pack.schoolName || 'Campus Identifier',
    },
    {
      key: 'class',
      step: '2',
      label: 'Class & Section Code',
      value: pack.classCode,
      meta: pack.className || 'Assign a class to generate this code',
    },
    {
      key: 'teacher',
      step: '3',
      label: 'Class Teacher Code',
      value: pack.teacherCode,
      meta: pack.teacherName
        ? `Class Teacher: ${pack.teacherName}`
        : 'Assign a Class Teacher under Classes & Subjects',
    },
    {
      key: 'student',
      step: '4',
      label: 'Student Access Code',
      value: pack.studentCode,
      meta: pack.rollNumber ? `Roll #${pack.rollNumber}` : 'Unique Student Code',
    },
  ];

  return (
    <Modal
      open={Boolean(pack)}
      onClose={onClose}
      title={`Student Login Codes — ${pack.studentName}`}
      subtitle="Share all 4 codes with the student to complete Join School verification."
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
          {rows.map((row) => (
            <div key={row.key} className="p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  {row.step}. {row.label}
                </p>
                <p
                  className={`text-sm font-mono font-bold mt-0.5 tabular-nums ${
                    row.value ? 'text-[#0B1128]' : 'text-amber-700'
                  }`}
                >
                  {row.value || 'Not assigned yet'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">{row.meta}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={!row.value}
                onClick={() => copyValue(row.key, row.value, row.label)}
              >
                {copiedKey === row.key ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </>
                )}
              </Button>
            </div>
          ))}
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-teal-600" />
              Ready-to-Share Message Preview
            </p>
          </div>
          <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
            {fullMessage}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => copyValue('all', fullMessage, 'All 4 Student Login Codes')}
          >
            {copiedKey === 'all' ? (
              <>
                <Check className="w-4 h-4" /> All 4 Codes Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" /> Copy All 4 Login Codes
              </>
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================================
// 5. Coordinator Grade-Only Picker (Selecting a Grade includes ALL its sections)
// ============================================================================
export function CoordinatorGradeOnlyPicker({
  classes,
  selectedClassIds,
  onChange,
  label = 'Assigned Classes (Whole Grades)',
  helperText = 'Coordinators supervise whole grades. Selecting a class automatically includes every section in that grade.',
  disabled = false,
}: {
  classes: SchoolClass[];
  selectedClassIds: string[];
  onChange: (nextIds: string[]) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const gradeGroups = useMemo(() => groupClassesByGrade(classes), [classes]);
  const selectedSet = useMemo(() => new Set(selectedClassIds), [selectedClassIds]);

  const selectedGradeCount = useMemo(
    () =>
      gradeGroups.filter((grp) => grp.sections.length > 0 && grp.sections.some((c) => selectedSet.has(c.id))).length,
    [gradeGroups, selectedSet],
  );

  if (gradeGroups.length === 0) {
    return (
      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">
        No classes have been configured yet. Add classes first under Classes &amp; Subjects.
      </div>
    );
  }

  const toggleGrade = (gradeLevel: string) => {
    if (disabled) return;
    const grp = gradeGroups.find((g) => g.gradeLevel === gradeLevel);
    if (!grp) return;
    const idsInGrade = grp.sections.map((c) => c.id);
    const isGradeSelected = idsInGrade.every((id) => selectedSet.has(id));
    if (isGradeSelected) {
      const drop = new Set(idsInGrade);
      onChange(selectedClassIds.filter((id) => !drop.has(id)));
    } else {
      const merged = new Set([...selectedClassIds, ...idsInGrade]);
      onChange(Array.from(merged));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">{label}</p>
          {helperText && <p className="text-[11px] text-slate-500 mt-0.5">{helperText}</p>}
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(classes.map((c) => c.id))}
            className="font-medium text-teal-700 hover:text-teal-900 disabled:opacity-40 cursor-pointer"
          >
            Select All Grades
          </button>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <button
            type="button"
            disabled={disabled || selectedClassIds.length === 0}
            onClick={() => onChange([])}
            className="font-medium text-slate-500 hover:text-red-600 disabled:opacity-40 cursor-pointer"
          >
            Clear All
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
        {gradeGroups.map((grp, idx) => {
          const allSelected = grp.sections.length > 0 && grp.sections.every((c) => selectedSet.has(c.id));
          const someSelected = grp.sections.some((c) => selectedSet.has(c.id));
          const secNames = grp.sections.map((s) => s.section);
          const secRange =
            secNames.length <= 1
              ? `Section ${secNames[0] || 'A'}`
              : `All Sections (${secNames[0]}–${secNames[secNames.length - 1]})`;

          return (
            <motion.button
              key={grp.gradeLevel}
              type="button"
              disabled={disabled}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14, delay: prefersReducedMotion ? 0 : Math.min(idx * 0.02, 0.16), ease: MOTION_EASE.out }}
              onClick={() => toggleGrade(grp.gradeLevel)}
              className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                allSelected
                  ? 'bg-[#0B1128] text-white border-[#0B1128] shadow-xs'
                  : someSelected
                    ? 'bg-teal-50 text-teal-900 border-teal-300'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-teal-400 hover:bg-teal-50/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{grp.gradeLevel}</span>
                {allSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </div>
              <p className={`text-[11px] mt-1 ${allSelected ? 'text-blue-200' : 'text-slate-500'}`}>
                {secRange}
              </p>
            </motion.button>
          );
        })}
      </div>

      <p className="text-[11px] font-medium text-slate-500 tabular-nums">
        Selected Scope: {selectedGradeCount} grade{selectedGradeCount === 1 ? '' : 's'} ({selectedClassIds.length} total section
        {selectedClassIds.length === 1 ? '' : 's'} included automatically)
      </p>
    </div>
  );
}

// ============================================================================
// 6. Teacher Subject & Class Assignment Picker (Driven by Subjects in Classes)
// ============================================================================
export interface PendingClassSubject {
  classId: string;
  subjectName: string;
}

export function TeacherSubjectClassPicker({
  classes,
  subjects,
  editingTeacherId,
  teacherSubjectNames = [],
  selectedSubjectIds,
  onChangeSubjectIds,
  selectedClassIds,
  onChangeClassIds,
  pendingClassSubjects = [],
  onChangePendingClassSubjects,
  disabled = false,
}: {
  classes: SchoolClass[];
  subjects: Subject[];
  editingTeacherId?: string;
  teacherSubjectNames?: string[];
  selectedSubjectIds: string[];
  onChangeSubjectIds: (nextSubjectIds: string[]) => void;
  selectedClassIds: string[];
  onChangeClassIds: (nextClassIds: string[]) => void;
  pendingClassSubjects?: PendingClassSubject[];
  onChangePendingClassSubjects?: (nextPending: PendingClassSubject[]) => void;
  disabled?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const gradeGroups = useMemo(() => groupClassesByGrade(classes), [classes]);
  const [activeGrade, setActiveGrade] = useState<string>(() => gradeGroups[0]?.gradeLevel || '');
  const [subjectFilterKey, setSubjectFilterKey] = useState<string>('all');
  const [customSubjectDraftByClass, setCustomSubjectDraftByClass] = useState<Record<string, string>>({});

  // Merge accidental synonym duplicates per class (e.g., "Maths" + "Mathematics" in Class 9 A -> one canonical slot)
  const {
    canonical: canonicalSubjects,
    duplicatesByPrimaryId,
    primaryIdByAnyId,
  } = useMemo(
    () => deduplicateClassSubjects(subjects, editingTeacherId),
    [subjects, editingTeacherId],
  );

  const mergedDuplicateCount = useMemo(() => {
    let count = 0;
    duplicatesByPrimaryId.forEach((dups) => {
      count += dups.length;
    });
    return count;
  }, [duplicatesByPrimaryId]);

  const canonicalTeacherSubjects = useMemo(
    () => deduplicateSubjectNames(teacherSubjectNames),
    [teacherSubjectNames],
  );

  const normalizedSelectedSubjectIds = useMemo(() => {
    const out = new Set<string>();
    selectedSubjectIds.forEach((id) => {
      const mapped = primaryIdByAnyId.get(id);
      if (mapped) out.add(mapped);
    });
    return Array.from(out);
  }, [selectedSubjectIds, primaryIdByAnyId]);

  const resolvedGrade = useMemo(() => {
    if (gradeGroups.some((g) => g.gradeLevel === activeGrade)) return activeGrade;
    return gradeGroups[0]?.gradeLevel || '';
  }, [gradeGroups, activeGrade]);

  const currentGroup = useMemo(
    () => gradeGroups.find((g) => g.gradeLevel === resolvedGrade) || null,
    [gradeGroups, resolvedGrade],
  );

  const selectedSubSet = useMemo(
    () => new Set(normalizedSelectedSubjectIds),
    [normalizedSelectedSubjectIds],
  );
  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  const currentGradeClassIds = useMemo(
    () => new Set((currentGroup?.sections || []).map((c) => c.id)),
    [currentGroup],
  );

  const gradeSubjects = useMemo(() => {
    const list = canonicalSubjects.filter((s) => currentGradeClassIds.has(s.classId));
    return list.sort((a, b) => {
      const clsA = classById.get(a.classId);
      const clsB = classById.get(b.classId);
      const secDiff = (clsA?.section || '').localeCompare(clsB?.section || '', undefined, { numeric: true });
      if (secDiff !== 0) return secDiff;
      return getCanonicalSubjectDisplayName(a.name).localeCompare(getCanonicalSubjectDisplayName(b.name));
    });
  }, [canonicalSubjects, currentGradeClassIds, classById]);

  // Unique canonical subjects in the active grade (e.g., only "Mathematics", never both "Maths" and "Mathematics")
  const uniqueSubjectsInGrade = useMemo(() => {
    const byKey = new Map<string, string>();
    gradeSubjects.forEach((s) => {
      const key = getStrictSubjectKey(s.name);
      if (key && !byKey.has(key)) {
        byKey.set(key, getCanonicalSubjectDisplayName(s.name));
      }
    });
    return Array.from(byKey.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [gradeSubjects]);

  const visibleGradeSubjects = useMemo(
    () =>
      subjectFilterKey === 'all'
        ? gradeSubjects
        : gradeSubjects.filter((s) => getStrictSubjectKey(s.name) === subjectFilterKey),
    [gradeSubjects, subjectFilterKey],
  );

  const selectedSubjectsList = useMemo(
    () => canonicalSubjects.filter((s) => selectedSubSet.has(s.id)),
    [canonicalSubjects, selectedSubSet],
  );

  // School-wide canonical subject catalog so Principals can easily assign multiple subjects to any class
  const schoolWideSubjectOptions = useMemo(
    () =>
      deduplicateSubjectNames([
        ...canonicalTeacherSubjects,
        ...canonicalSubjects.map((s) => s.name),
      ]).sort((a, b) => a.localeCompare(b)),
    [canonicalTeacherSubjects, canonicalSubjects],
  );

  // Group all selected & pending subject assignments cleanly BY CLASS
  const groupedAssignedClasses = useMemo(() => {
    const involvedClassIds = Array.from(
      new Set([
        ...selectedClassIds,
        ...selectedSubjectsList.map((s) => s.classId),
        ...pendingClassSubjects.map((p) => p.classId),
      ]),
    ).filter((cid) => classById.has(cid));

    const orderedClasses = sortClassesInOrder(
      involvedClassIds.map((cid) => classById.get(cid)!),
    );

    return orderedClasses.map((cls) => {
      const existingSelected = selectedSubjectsList
        .filter((s) => s.classId === cls.id)
        .sort((a, b) =>
          getCanonicalSubjectDisplayName(a.name).localeCompare(getCanonicalSubjectDisplayName(b.name)),
        );
      const selectedKeys = new Set(existingSelected.map((s) => getStrictSubjectKey(s.name)));

      const pendingForClass = pendingClassSubjects.filter((p) => {
        if (p.classId !== cls.id) return false;
        const key = getStrictSubjectKey(p.subjectName);
        return Boolean(key) && !selectedKeys.has(key);
      });

      const allAssignedKeys = new Set<string>([
        ...selectedKeys,
        ...pendingForClass.map((p) => getStrictSubjectKey(p.subjectName)),
      ]);

      // Build available subjects to add to this specific class (never repeating an already-assigned canonical subject)
      const existingInClass = canonicalSubjects
        .filter((s) => s.classId === cls.id && !allAssignedKeys.has(getStrictSubjectKey(s.name)))
        .sort((a, b) =>
          getCanonicalSubjectDisplayName(a.name).localeCompare(getCanonicalSubjectDisplayName(b.name)),
        );
      const existingInClassKeys = new Set(existingInClass.map((s) => getStrictSubjectKey(s.name)));

      const extraSchoolSubjects = schoolWideSubjectOptions.filter((name) => {
        const key = getStrictSubjectKey(name);
        return Boolean(key) && !allAssignedKeys.has(key) && !existingInClassKeys.has(key);
      });

      return {
        cls,
        existingSelected,
        pendingForClass,
        existingInClass,
        extraSchoolSubjects,
      };
    });
  }, [
    selectedClassIds,
    selectedSubjectsList,
    pendingClassSubjects,
    classById,
    canonicalSubjects,
    schoolWideSubjectOptions,
  ]);

  const totalAssignedSubjectSlots = useMemo(
    () =>
      groupedAssignedClasses.reduce(
        (acc, row) => acc + row.existingSelected.length + row.pendingForClass.length,
        0,
      ),
    [groupedAssignedClasses],
  );

  const syncClassIdsFromSubjects = (nextSubIds: string[]) => {
    const nextSubSet = new Set(nextSubIds);
    const classIdsFromSubs = canonicalSubjects.filter((s) => nextSubSet.has(s.id)).map((s) => s.classId);
    const merged = Array.from(new Set([...selectedClassIds, ...classIdsFromSubs]));
    onChangeSubjectIds(nextSubIds);
    onChangeClassIds(merged);
  };

  const handleDirectClassIdsChange = (nextClassIds: string[]) => {
    const prevSet = new Set(selectedClassIds);
    const nextSet = new Set(nextClassIds);
    const addedClassIds = nextClassIds.filter((cid) => !prevSet.has(cid));

    // Drop any subject slot whose class was explicitly removed so removed classes stay removed on Save
    let nextSubIds = normalizedSelectedSubjectIds.filter((subId) => {
      const sub = canonicalSubjects.find((s) => s.id === subId);
      return !sub || nextSet.has(sub.classId);
    });

    let nextPending = pendingClassSubjects.filter((p) => nextSet.has(p.classId));

    // For newly added classes, auto-link at most ONE canonical subject per matching specialty
    // and queue missing specialties when the teacher teaches multiple subjects.
    if (addedClassIds.length > 0 && canonicalTeacherSubjects.length > 0) {
      const nextSubSetLocal = new Set(nextSubIds);
      for (const cid of addedClassIds) {
        const classSubs = canonicalSubjects.filter((s) => s.classId === cid);
        const linkedKeys = new Set<string>(
          classSubs
            .filter((s) => nextSubSetLocal.has(s.id))
            .map((s) => getStrictSubjectKey(s.name)),
        );

        for (const specialty of canonicalTeacherSubjects) {
          const specKey = getStrictSubjectKey(specialty);
          if (!specKey || linkedKeys.has(specKey)) continue;

          // Match an existing canonical subject in this class (preferring unassigned or already owned by this teacher)
          const match =
            classSubs.find(
              (s) =>
                (!s.teacherId || s.teacherId === editingTeacherId) &&
                (getStrictSubjectKey(s.name) === specKey ||
                  doesTeacherMatchSubject([specialty], s.name, s.code)),
            ) ||
            classSubs.find((s) => getStrictSubjectKey(s.name) === specKey);

          if (match && (!match.teacherId || match.teacherId === editingTeacherId)) {
            nextSubSetLocal.add(match.id);
            linkedKeys.add(getStrictSubjectKey(match.name));
          } else if (!match && onChangePendingClassSubjects) {
            const alreadyPending = nextPending.some(
              (p) => p.classId === cid && getStrictSubjectKey(p.subjectName) === specKey,
            );
            if (!alreadyPending) {
              nextPending = [
                ...nextPending,
                { classId: cid, subjectName: getCanonicalSubjectDisplayName(specialty) },
              ];
              linkedKeys.add(specKey);
            }
          }
        }
      }
      nextSubIds = Array.from(nextSubSetLocal);
    }

    onChangeClassIds(nextClassIds);
    if (
      nextSubIds.length !== selectedSubjectIds.length ||
      nextSubIds.some((id, idx) => id !== selectedSubjectIds[idx])
    ) {
      onChangeSubjectIds(nextSubIds);
    }
    if (onChangePendingClassSubjects && nextPending !== pendingClassSubjects) {
      onChangePendingClassSubjects(nextPending);
    }
  };

  const addSubjectToClass = (classId: string, rawSubjectName: string) => {
    if (disabled) return;
    const cleanDisplay = getCanonicalSubjectDisplayName(rawSubjectName);
    const key = getStrictSubjectKey(cleanDisplay);
    if (!key) return;

    // Ensure class is included in selectedClassIds
    if (!selectedClassIds.includes(classId)) {
      onChangeClassIds([...selectedClassIds, classId]);
    }

    // If a canonical subject doc already exists in this class, select it instead of creating a duplicate
    const existingSub = canonicalSubjects.find(
      (s) => s.classId === classId && getStrictSubjectKey(s.name) === key,
    );
    if (existingSub) {
      if (!selectedSubSet.has(existingSub.id)) {
        onChangeSubjectIds([...normalizedSelectedSubjectIds, existingSub.id]);
      }
      if (onChangePendingClassSubjects) {
        onChangePendingClassSubjects(
          pendingClassSubjects.filter(
            (p) => !(p.classId === classId && getStrictSubjectKey(p.subjectName) === key),
          ),
        );
      }
      return;
    }

    if (onChangePendingClassSubjects) {
      const alreadyPending = pendingClassSubjects.some(
        (p) => p.classId === classId && getStrictSubjectKey(p.subjectName) === key,
      );
      if (!alreadyPending) {
        onChangePendingClassSubjects([
          ...pendingClassSubjects,
          { classId, subjectName: cleanDisplay },
        ]);
      }
    }
  };

  const removePendingSubject = (classId: string, subjectName: string) => {
    if (disabled || !onChangePendingClassSubjects) return;
    const dropKey = getStrictSubjectKey(subjectName);
    const nextPending = pendingClassSubjects.filter(
      (p) => !(p.classId === classId && getStrictSubjectKey(p.subjectName) === dropKey),
    );
    onChangePendingClassSubjects(nextPending);
  };

  const removeClassEntirely = (classId: string) => {
    if (disabled) return;
    handleDirectClassIdsChange(selectedClassIds.filter((cid) => cid !== classId));
  };

  const toggleSubject = (sub: Subject) => {
    if (disabled) return;
    if (selectedSubSet.has(sub.id)) {
      const nextSubIds = normalizedSelectedSubjectIds.filter((id) => id !== sub.id);
      onChangeSubjectIds(nextSubIds);
      const stillHasExisting = canonicalSubjects.some(
        (s) => nextSubIds.includes(s.id) && s.classId === sub.classId,
      );
      const stillHasPending = pendingClassSubjects.some((p) => p.classId === sub.classId);
      if (!stillHasExisting && !stillHasPending) {
        onChangeClassIds(selectedClassIds.filter((cid) => cid !== sub.classId));
      }
    } else {
      const nextSubIds = Array.from(new Set([...normalizedSelectedSubjectIds, sub.id]));
      syncClassIdsFromSubjects(nextSubIds);
      if (onChangePendingClassSubjects) {
        const subKey = getStrictSubjectKey(sub.name);
        onChangePendingClassSubjects(
          pendingClassSubjects.filter(
            (p) => !(p.classId === sub.classId && getStrictSubjectKey(p.subjectName) === subKey),
          ),
        );
      }
    }
  };

  const toggleAllVisibleInGrade = () => {
    if (disabled || visibleGradeSubjects.length === 0) return;
    const allSel = visibleGradeSubjects.every((s) => selectedSubSet.has(s.id));
    if (allSel) {
      const drop = new Set(visibleGradeSubjects.map((s) => s.id));
      const nextSubIds = normalizedSelectedSubjectIds.filter((id) => !drop.has(id));
      onChangeSubjectIds(nextSubIds);
      const remainingClasses = new Set([
        ...canonicalSubjects.filter((s) => nextSubIds.includes(s.id)).map((s) => s.classId),
        ...pendingClassSubjects.map((p) => p.classId),
      ]);
      const droppedClassIds = new Set(visibleGradeSubjects.map((s) => s.classId));
      onChangeClassIds(selectedClassIds.filter((cid) => !droppedClassIds.has(cid) || remainingClasses.has(cid)));
    } else {
      const mergedSubIds = Array.from(
        new Set([...normalizedSelectedSubjectIds, ...visibleGradeSubjects.map((s) => s.id)]),
      );
      syncClassIdsFromSubjects(mergedSubIds);
    }
  };

  if (canonicalSubjects.length === 0) {
    return (
      <div className="space-y-3">
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          No subjects have been added under <strong>Classes &amp; Subjects</strong> yet. Pick classes below and add any subjects per class — saving will automatically create and link them.
        </div>
        <GradeDropdownClassPicker
          classes={classes}
          selectedClassIds={selectedClassIds}
          onChange={handleDirectClassIdsChange}
          label="Assigned Teaching Classes"
          helperText="Select a Grade from the dropdown, then pick sections in A–Z order."
          disabled={disabled}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-teal-600" />
            Assign by Subject &amp; Class
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Select one or multiple subjects per class (e.g., Class 9 B: Mathematics, English). Equivalent names like Maths &amp; Mathematics are automatically unified.
          </p>
        </div>
        {(normalizedSelectedSubjectIds.length > 0 || pendingClassSubjects.length > 0 || selectedClassIds.length > 0) && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onChangeSubjectIds([]);
              onChangeClassIds([]);
              onChangePendingClassSubjects?.([]);
            }}
            className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
          >
            Clear Assignments
          </button>
        )}
      </div>

      {mergedDuplicateCount > 0 && (
        <p className="text-[11px] text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1.5">
          Detected {mergedDuplicateCount} duplicate subject alias{mergedDuplicateCount === 1 ? '' : 'es'} (such as Maths / Mathematics in the same class) and unified them automatically. Saving this teacher will clean up the duplicate record{mergedDuplicateCount === 1 ? '' : 's'}.
        </p>
      )}

      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="grid sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">1. Select Class / Grade</label>
            <select
              value={resolvedGrade}
              disabled={disabled}
              onChange={(e) => {
                setActiveGrade(e.target.value);
                setSubjectFilterKey('all');
              }}
              className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
            >
              {gradeGroups.map((grp) => {
                const subCount = canonicalSubjects.filter((s) => grp.sections.some((c) => c.id === s.classId)).length;
                return (
                  <option key={grp.gradeLevel} value={grp.gradeLevel}>
                    {grp.gradeLevel} ({subCount} subject slot{subCount === 1 ? '' : 's'})
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">2. Filter Subject</label>
            <div className="flex gap-2">
              <select
                value={subjectFilterKey}
                disabled={disabled || uniqueSubjectsInGrade.length === 0}
                onChange={(e) => setSubjectFilterKey(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
              >
                <option value="all">All Subjects in {resolvedGrade}</option>
                {uniqueSubjectsInGrade.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
              {visibleGradeSubjects.length > 0 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={toggleAllVisibleInGrade}
                  className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                >
                  {visibleGradeSubjects.every((s) => selectedSubSet.has(s.id)) ? 'Unselect All' : 'Select All'}
                </button>
              )}
            </div>
          </div>
        </div>

        {visibleGradeSubjects.length === 0 ? (
          <p className="text-xs text-slate-500 py-2">
            No subjects have been added to {resolvedGrade} yet. Pick sections below and add subjects directly per class.
          </p>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${resolvedGrade}-${subjectFilterKey}`}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: MOTION_EASE.out }}
              className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1"
            >
              {visibleGradeSubjects.map((sub) => {
                const cls = classById.get(sub.classId);
                const isSel = selectedSubSet.has(sub.id);
                const otherTeacher =
                  sub.teacherId && sub.teacherId !== editingTeacherId ? sub.teacherName : '';
                const displayName = getCanonicalSubjectDisplayName(sub.name);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleSubject(sub)}
                    className={`px-3 py-2 rounded-lg border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      isSel
                        ? 'bg-[#0B1128] text-white border-[#0B1128]'
                        : 'bg-white text-slate-800 border-slate-200 hover:border-teal-400 hover:bg-teal-50/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {cls ? `Section ${cls.section}` : sub.className || 'Class'} · {displayName}
                      </p>
                      <p className={`text-[10px] truncate mt-0.5 ${isSel ? 'text-blue-200' : 'text-slate-500'}`}>
                        {cls?.code || sub.code}
                        {otherTeacher ? ` · Currently: ${otherTeacher}` : ''}
                      </p>
                    </div>
                    {isSel ? (
                      <CheckSquare className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      {/* Grouped Per-Class Subject Assignments (supports multiple subjects per single class cleanly) */}
      <div className="space-y-2">
        <p className="text-[11px] font-medium text-slate-500 tabular-nums">
          Selected Teaching Assignments ({groupedAssignedClasses.length} class
          {groupedAssignedClasses.length === 1 ? '' : 'es'} · {totalAssignedSubjectSlots} subject slot
          {totalAssignedSubjectSlots === 1 ? '' : 's'})
        </p>
        {groupedAssignedClasses.length === 0 ? (
          <p className="text-xs text-slate-400 italic">No classes or subjects assigned yet.</p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {groupedAssignedClasses.map(({ cls, existingSelected, pendingForClass, existingInClass, extraSchoolSubjects }) => {
              const customDraft = customSubjectDraftByClass[cls.id] || '';
              return (
                <div
                  key={cls.id}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-bold text-[#0B1128] truncate">{cls.name}</span>
                      <span className="text-[10px] font-mono text-slate-400">{cls.code}</span>
                    </div>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => removeClassEntirely(cls.id)}
                        className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        Remove class
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {existingSelected.map((sub) => {
                      const label = getCanonicalSubjectDisplayName(sub.name);
                      return (
                        <span
                          key={sub.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 font-medium"
                        >
                          <span>{label}</span>
                          {!disabled && (
                            <button
                              type="button"
                              onClick={() => toggleSubject(sub)}
                              aria-label={`Remove ${label} from ${cls.name}`}
                              className="text-teal-500 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}

                    {pendingForClass.map((p) => {
                      const label = getCanonicalSubjectDisplayName(p.subjectName);
                      return (
                        <span
                          key={`${cls.id}::pending::${getStrictSubjectKey(p.subjectName)}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 font-medium"
                          title="Will be created & linked for this class when you save"
                        >
                          <span>{label}</span>
                          <span className="text-[10px] text-blue-500">(new)</span>
                          {!disabled && (
                            <button
                              type="button"
                              onClick={() => removePendingSubject(cls.id, p.subjectName)}
                              aria-label={`Remove ${label} from ${cls.name}`}
                              className="text-blue-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}

                    {existingSelected.length === 0 && pendingForClass.length === 0 && (
                      <span className="text-[11px] text-amber-700">
                        No subject picked for {cls.name} yet — add one or more subjects below.
                      </span>
                    )}
                  </div>

                  {!disabled && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                      {(existingInClass.length > 0 || extraSchoolSubjects.length > 0) && (
                        <select
                          value=""
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            addSubjectToClass(cls.id, val);
                          }}
                          aria-label={`Add subject to ${cls.name}`}
                          className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                        >
                          <option value="">+ Add subject to {cls.name}…</option>
                          {existingInClass.length > 0 && (
                            <optgroup label={`Existing in ${cls.name}`}>
                              {existingInClass.map((s) => {
                                const label = getCanonicalSubjectDisplayName(s.name);
                                return (
                                  <option key={s.id} value={label}>
                                    {label}
                                    {s.teacherId && s.teacherId !== editingTeacherId
                                      ? ` (${s.teacherName || 'Assigned'})`
                                      : ''}
                                  </option>
                                );
                              })}
                            </optgroup>
                          )}
                          {extraSchoolSubjects.length > 0 && (
                            <optgroup label="Other Subjects (auto-create for class)">
                              {extraSchoolSubjects.map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      )}

                      {onChangePendingClassSubjects && (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            value={customDraft}
                            onChange={(e) =>
                              setCustomSubjectDraftByClass((prev) => ({
                                ...prev,
                                [cls.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (customDraft.trim().length >= 2) {
                                  addSubjectToClass(cls.id, customDraft);
                                  setCustomSubjectDraftByClass((prev) => ({ ...prev, [cls.id]: '' }));
                                }
                              }
                            }}
                            placeholder="Type subject (e.g. English)"
                            className="w-40 px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                          />
                          <button
                            type="button"
                            disabled={customDraft.trim().length < 2}
                            onClick={() => {
                              if (customDraft.trim().length < 2) return;
                              addSubjectToClass(cls.id, customDraft);
                              setCustomSubjectDraftByClass((prev) => ({ ...prev, [cls.id]: '' }));
                            }}
                            className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-semibold rounded-lg bg-slate-100 text-slate-700 hover:bg-teal-600 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Add
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Direct Class & Section Picker so Principals can add/remove any classes directly on a teacher */}
      <div className="pt-3 border-t border-slate-200 space-y-2">
        <GradeDropdownClassPicker
          classes={classes}
          selectedClassIds={selectedClassIds}
          onChange={handleDirectClassIdsChange}
          label="Assigned Teaching Classes (Add / Remove Any Class & Section)"
          helperText="Pick any sections (e.g., Class 9: A, B, C) directly for this teacher, then add or remove multiple subjects per class above."
          disabled={disabled}
        />
        {pendingClassSubjects.length > 0 && (
          <p className="text-[11px] text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-2.5 py-1.5">
            Saving will automatically create and link {pendingClassSubjects.length} new class-subject assignment
            {pendingClassSubjects.length === 1 ? '' : 's'} under Classes &amp; Subjects.
          </p>
        )}
      </div>
    </div>
  );
}
