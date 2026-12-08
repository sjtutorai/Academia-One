import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Search,
  Building2,
  BookOpen,
  Users,
} from 'lucide-react';
import {
  formatMemberRoleCode,
  formatPrincipalCode,
  formatRoleCodeRange,
} from '../../lib/schoolCodes';
import { exportToCsv } from '../../lib/csv';
import { Button, EmptyState, Modal, StatusText } from '../ui/Primitives';
import type {
  SchoolClass,
  MemberAccessCode,
  PlatformUser,
  School,
  SchoolCodeEntry,
  StudentProfile,
  TeacherProfile,
} from '../../types/models';

export interface LiveMemberCodeRow {
  code: string;
  schoolId: string;
  schoolCode: string;
  role: 'coordinator' | 'teacher' | 'student';
  memberName: string;
  email?: string;
  classId?: string;
  classCode?: string;
  className?: string;
  teacherCode?: string;
  teacherName?: string;
  rollNumber?: string;
  status: 'active' | 'claimed' | 'revoked';
}

function gradeSortRank(gradeLevel: string): number {
  const g = (gradeLevel || '').trim().toLowerCase();
  if (g.includes('play') || g.includes('pre-nursery') || g.includes('prenursery')) return -3;
  if (g.includes('nursery') || g === 'nur') return -2;
  if (g.includes('lkg') || g.includes('pp1') || g.includes('jr')) return -1;
  if (g.includes('ukg') || g.includes('pp2') || g.includes('sr') || g === 'kg') return 0;
  const numMatch = g.match(/\d+/);
  if (numMatch) return Number(numMatch[0]);
  return 999;
}

export function sortClassesNaturally<
  T extends { gradeLevel: string; section: string; classCode?: string; code?: string; name?: string },
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const rankDiff = gradeSortRank(a.gradeLevel) - gradeSortRank(b.gradeLevel);
    if (rankDiff !== 0) return rankDiff;
    const gradeStrDiff = (a.gradeLevel || '').localeCompare(b.gradeLevel || '', undefined, { numeric: true });
    if (gradeStrDiff !== 0) return gradeStrDiff;
    const secDiff = (a.section || '').localeCompare(b.section || '', undefined, { numeric: true });
    if (secDiff !== 0) return secDiff;
    return (a.classCode || a.code || a.name || '').localeCompare(b.classCode || b.code || b.name || '', undefined, {
      numeric: true,
    });
  });
}

export function isActiveMemberStatus(status?: string): boolean {
  return !status || status === 'active';
}

/**
 * Merges live Coordinators, Teachers, and Students with Firestore `memberAccessCodes`
 * so Access Code directories always reflect 100% live campus headcounts with zero
 * missing members and zero ghost codes for removed profiles.
 */
export function buildLiveSchoolMemberCodes(params: {
  school: School;
  schoolCodeEntry?: SchoolCodeEntry;
  classes: SchoolClass[];
  memberCodes: MemberAccessCode[];
  teachers?: TeacherProfile[];
  students?: StudentProfile[];
  users?: PlatformUser[];
}): {
  rows: LiveMemberCodeRow[];
  liveCounts: {
    coordinator: number;
    teacher: number;
    student: number;
  };
} {
  const { school, schoolCodeEntry, classes, memberCodes, teachers, students, users } = params;
  const schoolPrefix = (school.code || school.schoolPrefix || 'SCH').toUpperCase();
  const coordAlloc = schoolCodeEntry?.coordinatorCount ?? school.allocatedCoordinators ?? 0;
  const teacherAlloc = schoolCodeEntry?.teacherCount ?? school.allocatedTeachers ?? 0;
  const studentAlloc = schoolCodeEntry?.studentCount ?? school.allocatedStudents ?? 0;

  const schoolClasses = classes.filter((c) => c.schoolId === school.id);
  const classById = new Map<string, SchoolClass>();
  schoolClasses.forEach((c) => classById.set(c.id, c));

  const schoolTeachers = (teachers || []).filter(
    (t) => t.schoolId === school.id && isActiveMemberStatus(t.status),
  );
  const schoolStudents = (students || []).filter(
    (s) => s.schoolId === school.id && isActiveMemberStatus(s.status),
  );
  const schoolCoords = (users || []).filter(
    (u) => u.schoolId === school.id && u.role === 'coordinator' && isActiveMemberStatus(u.status),
  );

  const hasLiveTeachers = teachers !== undefined;
  const hasLiveStudents = students !== undefined;
  const hasLiveUsers = users !== undefined;

  const schoolCodesList = memberCodes.filter(
    (m) => m.schoolId === school.id && m.status !== 'revoked',
  );

  const byCode = new Map<string, MemberAccessCode>();
  const byProfileId = new Map<string, MemberAccessCode>();
  const byUid = new Map<string, MemberAccessCode>();
  const byEmailRole = new Map<string, MemberAccessCode>();

  schoolCodesList.forEach((m) => {
    const c = (m.code || '').trim().toUpperCase();
    if (c) byCode.set(c, m);
    if (m.linkedProfileId) byProfileId.set(m.linkedProfileId, m);
    if (m.linkedUid) byUid.set(m.linkedUid, m);
    const em = (m.email || '').trim().toLowerCase();
    if (em) byEmailRole.set(`${m.role}|${em}`, m);
  });

  const teacherById = new Map<string, TeacherProfile>();
  const classTeacherByClassId = new Map<string, TeacherProfile>();
  schoolTeachers.forEach((t) => {
    teacherById.set(t.id, t);
    if (t.classTeacherOfClassId && !classTeacherByClassId.has(t.classTeacherOfClassId)) {
      classTeacherByClassId.set(t.classTeacherOfClassId, t);
    }
  });

  const usedCodes = new Set<string>();
  const consumedMcCodes = new Set<string>();
  const rows: LiveMemberCodeRow[] = [];

  const allocNextCode = (
    preferred: string | undefined,
    role: 'coordinator' | 'teacher' | 'student',
    seqState: { n: number },
    baseline: number,
  ): string => {
    const cleanPref = (preferred || '').trim().toUpperCase();
    if (cleanPref && !usedCodes.has(cleanPref)) {
      usedCodes.add(cleanPref);
      return cleanPref;
    }
    while (true) {
      seqState.n += 1;
      const candidate = formatMemberRoleCode(schoolPrefix, role, seqState.n, Math.max(baseline, seqState.n));
      if (!usedCodes.has(candidate)) {
        usedCodes.add(candidate);
        return candidate;
      }
    }
  };

  // 1. Live Coordinators
  const coordSeq = { n: 0 };
  const coordBaseline = Math.max(coordAlloc, schoolCoords.length, 10);
  schoolCoords.forEach((u) => {
    const emailLower = (u.email || '').trim().toLowerCase();
    const mc =
      (u.accessCode ? byCode.get(u.accessCode.trim().toUpperCase()) : undefined) ||
      byUid.get(u.uid) ||
      (emailLower ? byEmailRole.get(`coordinator|${emailLower}`) : undefined);
    if (mc?.code) consumedMcCodes.add(mc.code.trim().toUpperCase());

    const code = allocNextCode(u.accessCode || mc?.code, 'coordinator', coordSeq, coordBaseline);
    rows.push({
      code,
      schoolId: school.id,
      schoolCode: schoolPrefix,
      role: 'coordinator',
      memberName: u.displayName?.trim() || mc?.memberName || 'Coordinator',
      email: u.email || mc?.email || '',
      classId: mc?.classId || '',
      classCode: mc?.classCode || '',
      className: mc?.className || '',
      status: 'claimed',
    });
  });

  // 2. Live Teachers
  const teacherSeq = { n: 0 };
  const teacherBaseline = Math.max(teacherAlloc, schoolTeachers.length, 20);
  const teacherCodeByTeacherId = new Map<string, string>();
  schoolTeachers.forEach((t) => {
    const emailLower = (t.email || '').trim().toLowerCase();
    const mc =
      (t.accessCode ? byCode.get(t.accessCode.trim().toUpperCase()) : undefined) ||
      byProfileId.get(t.id) ||
      (t.userId ? byUid.get(t.userId) : undefined) ||
      (emailLower ? byEmailRole.get(`teacher|${emailLower}`) : undefined);
    if (mc?.code) consumedMcCodes.add(mc.code.trim().toUpperCase());

    const cls = t.classTeacherOfClassId ? classById.get(t.classTeacherOfClassId) : undefined;
    const code = allocNextCode(t.accessCode || mc?.code || t.staffId, 'teacher', teacherSeq, teacherBaseline);
    teacherCodeByTeacherId.set(t.id, code);

    rows.push({
      code,
      schoolId: school.id,
      schoolCode: schoolPrefix,
      role: 'teacher',
      memberName: t.name?.trim() || mc?.memberName || 'Teacher',
      email: t.email || mc?.email || '',
      classId: cls?.id || mc?.classId || '',
      classCode: cls?.code || mc?.classCode || '',
      className: cls?.name || mc?.className || '',
      status: t.userId ? 'claimed' : mc?.status === 'claimed' ? 'claimed' : 'active',
    });
  });

  // 3. Live Students
  const studentSeq = { n: 0 };
  const studentBaseline = Math.max(studentAlloc, schoolStudents.length, 100);
  schoolStudents.forEach((st) => {
    const emailLower = (st.email || '').trim().toLowerCase();
    const mc =
      (st.accessCode ? byCode.get(st.accessCode.trim().toUpperCase()) : undefined) ||
      byProfileId.get(st.id) ||
      (st.userId ? byUid.get(st.userId) : undefined) ||
      (emailLower ? byEmailRole.get(`student|${emailLower}`) : undefined);
    if (mc?.code) consumedMcCodes.add(mc.code.trim().toUpperCase());

    const cls = st.classId ? classById.get(st.classId) : undefined;
    const classTeacher =
      (cls?.classTeacherId ? teacherById.get(cls.classTeacherId) : undefined) ||
      (cls ? classTeacherByClassId.get(cls.id) : undefined) ||
      (cls ? schoolTeachers.find((t) => (t.assignedClassIds || []).includes(cls.id)) : undefined);
    const resolvedTeacherCode =
      (classTeacher ? teacherCodeByTeacherId.get(classTeacher.id) : undefined) ||
      classTeacher?.accessCode ||
      classTeacher?.staffId ||
      mc?.teacherCode ||
      '';
    const resolvedTeacherName = classTeacher?.name || cls?.classTeacherName || mc?.teacherName || '';

    const code = allocNextCode(st.accessCode || mc?.code, 'student', studentSeq, studentBaseline);
    rows.push({
      code,
      schoolId: school.id,
      schoolCode: schoolPrefix,
      role: 'student',
      memberName: st.name?.trim() || mc?.memberName || 'Student',
      email: st.email || mc?.email || '',
      classId: cls?.id || st.classId || mc?.classId || '',
      classCode: cls?.code || mc?.classCode || '',
      className: cls?.name || st.className || mc?.className || '',
      teacherCode: resolvedTeacherCode,
      teacherName: resolvedTeacherName,
      rollNumber: st.rollNumber || mc?.rollNumber || '',
      status: st.userId ? 'claimed' : mc?.status === 'claimed' ? 'claimed' : 'active',
    });
  });

  // 4. Include pre-issued, unlinked invite codes (excluding ghosts whose linked profile was removed)
  schoolCodesList.forEach((mc) => {
    const c = (mc.code || '').trim().toUpperCase();
    if (!c || consumedMcCodes.has(c) || usedCodes.has(c)) return;
    if (mc.role === 'teacher' && hasLiveTeachers && mc.linkedProfileId) return;
    if (mc.role === 'student' && hasLiveStudents && mc.linkedProfileId) return;
    if (mc.role === 'coordinator' && hasLiveUsers && mc.linkedUid) return;

    usedCodes.add(c);
    rows.push({
      code: c,
      schoolId: school.id,
      schoolCode: mc.schoolCode || schoolPrefix,
      role: mc.role,
      memberName: mc.memberName || 'Member',
      email: mc.email || '',
      classId: mc.classId || '',
      classCode: mc.classCode || '',
      className: mc.className || '',
      teacherCode: mc.teacherCode || '',
      teacherName: mc.teacherName || '',
      rollNumber: mc.rollNumber || '',
      status: mc.status,
    });
  });

  rows.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

  return {
    rows,
    liveCounts: {
      coordinator: hasLiveUsers ? schoolCoords.length : rows.filter((r) => r.role === 'coordinator').length,
      teacher: hasLiveTeachers ? schoolTeachers.length : rows.filter((r) => r.role === 'teacher').length,
      student: hasLiveStudents ? schoolStudents.length : rows.filter((r) => r.role === 'student').length,
    },
  };
}

interface SchoolCodesPanelProps {
  school: School;
  schoolCodeEntry?: SchoolCodeEntry;
  classes: SchoolClass[];
  memberCodes: MemberAccessCode[];
  teachers?: TeacherProfile[];
  students?: StudentProfile[];
  users?: PlatformUser[];
}

export function SchoolCodesPanel({
  school,
  schoolCodeEntry,
  classes,
  memberCodes,
  teachers,
  students,
  users,
}: SchoolCodesPanelProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | 'coordinator' | 'teacher' | 'student'>('all');
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const schoolPrefix = (school.code || school.schoolPrefix || '').toUpperCase();
  const principalCode = schoolCodeEntry?.principalCode || formatPrincipalCode(schoolPrefix || 'SCH');
  const coordAlloc = schoolCodeEntry?.coordinatorCount ?? school.allocatedCoordinators ?? 0;
  const teacherAlloc = schoolCodeEntry?.teacherCount ?? school.allocatedTeachers ?? 0;
  const studentAlloc = schoolCodeEntry?.studentCount ?? school.allocatedStudents ?? 0;

  const { rows: allLiveMemberCodes, liveCounts } = useMemo(
    () =>
      buildLiveSchoolMemberCodes({
        school,
        schoolCodeEntry,
        classes,
        memberCodes,
        teachers,
        students,
        users,
      }),
    [school, schoolCodeEntry, classes, memberCodes, teachers, students, users],
  );

  const schoolClasses = useMemo(() => {
    const schoolStudents = (students || []).filter(
      (st) => st.schoolId === school.id && isActiveMemberStatus(st.status),
    );
    const studentCountByClassId = new Map<string, number>();
    schoolStudents.forEach((st) => {
      if (!st.classId) return;
      studentCountByClassId.set(st.classId, (studentCountByClassId.get(st.classId) || 0) + 1);
    });

    const teacherById = new Map<string, TeacherProfile>();
    (teachers || [])
      .filter((t) => t.schoolId === school.id)
      .forEach((t) => teacherById.set(t.id, t));

    const live = classes.filter((c) => c.schoolId === school.id);
    if (live.length > 0) {
      return sortClassesNaturally(
        live.map((c) => ({
          id: c.id,
          classCode: c.code,
          className: c.name,
          gradeLevel: c.gradeLevel,
          section: c.section,
          classTeacherName: (c.classTeacherId ? teacherById.get(c.classTeacherId)?.name : '') || c.classTeacherName || '',
          studentCount: studentCountByClassId.get(c.id) || 0,
        })),
      );
    }
    return sortClassesNaturally(
      (schoolCodeEntry?.classSections || []).map((slot) => ({
        id: slot.classId,
        classCode: slot.classCode || `${slot.gradeLevel}-${slot.section}`,
        className: slot.className,
        gradeLevel: slot.gradeLevel,
        section: slot.section,
        classTeacherName: '',
        studentCount: studentCountByClassId.get(slot.classId) || 0,
      })),
    );
  }, [classes, school.id, schoolCodeEntry, students, teachers]);

  const schoolMemberCodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allLiveMemberCodes
      .filter((m) => (roleFilter === 'all' ? true : m.role === roleFilter))
      .filter((m) => {
        if (!q) return true;
        return `${m.memberName} ${m.code} ${m.email || ''} ${m.classCode || ''} ${m.className || ''} ${m.teacherCode || ''} ${m.teacherName || ''}`
          .toLowerCase()
          .includes(q);
      });
  }, [allLiveMemberCodes, roleFilter, search]);

  const roleCounts = useMemo(() => {
    return {
      all: allLiveMemberCodes.length,
      coordinator: allLiveMemberCodes.filter((m) => m.role === 'coordinator').length,
      teacher: allLiveMemberCodes.filter((m) => m.role === 'teacher').length,
      student: allLiveMemberCodes.filter((m) => m.role === 'student').length,
    };
  }, [allLiveMemberCodes]);

  const handleExportCsv = () => {
    exportToCsv(
      `${schoolPrefix || 'school'}_access_codes.csv`,
      [
        'School Name',
        'School Code',
        'Activation Code',
        'Role',
        'Member Name',
        'Member Code',
        'Class Code',
        'Class Name',
        'Teacher Code',
        'Teacher Name',
        'Email',
        'Status',
      ],
      [
        [
          school.name,
          schoolPrefix,
          school.activationCode || '',
          'principal',
          school.principalName || 'Principal',
          principalCode,
          '',
          '',
          '',
          '',
          school.principalEmail || '',
          school.status,
        ],
        ...schoolMemberCodes.map((m) => [
          school.name,
          m.schoolCode || schoolPrefix,
          school.activationCode || '',
          m.role,
          m.memberName,
          m.code,
          m.classCode || '',
          m.className || '',
          m.teacherCode || '',
          m.teacherName || '',
          m.email || '',
          m.status,
        ]),
      ],
    );
  };

  return (
    <div className="space-y-5">
      {/* Core School & Activation Codes */}
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">School Code (Prefix)</p>
            <p className="text-base font-bold font-mono text-[#0B1128] tracking-wider mt-0.5">
              {schoolPrefix || '—'}
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => copyText('school_code', schoolPrefix)}>
            {copiedKey === 'school_code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          </Button>
        </div>

        <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-blue-800">Main Head Activation Code</p>
            <p className="text-sm font-bold font-mono text-[#0B1128] tracking-wider mt-0.5 truncate">
              {school.activationCode || 'Not Required (Public App)'}
            </p>
          </div>
          {school.activationCode && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => copyText('activation_code', school.activationCode || '')}
            >
              {copiedKey === 'activation_code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </Button>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-teal-800">Principal Code</p>
            <p className="text-base font-bold font-mono text-teal-900 tracking-wider mt-0.5">
              {principalCode}
            </p>
            {school.principalName && (
              <p className="text-[11px] text-teal-800/80 truncate mt-0.5">
                {school.principalName}
              </p>
            )}
          </div>
          <Button variant="secondary" size="sm" onClick={() => copyText('principal_code', principalCode)}>
            {copiedKey === 'principal_code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </div>

      {/* Role Code Allocations & Live Active Counts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-3 rounded-lg bg-white border border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <p className="text-slate-500">Coordinator Code Range</p>
            <span className="font-mono font-semibold text-[11px] text-teal-700 tabular-nums">
              {liveCounts.coordinator} active{coordAlloc > 0 ? ` / ${coordAlloc}` : ''}
            </span>
          </div>
          <p className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
            {coordAlloc > 0 ? formatRoleCodeRange(schoolPrefix || 'SCH', 'coordinator', coordAlloc) : `${schoolPrefix}C01+`}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-white border border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <p className="text-slate-500">Teacher Code Range</p>
            <span className="font-mono font-semibold text-[11px] text-blue-700 tabular-nums">
              {liveCounts.teacher} active{teacherAlloc > 0 ? ` / ${teacherAlloc}` : ''}
            </span>
          </div>
          <p className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
            {teacherAlloc > 0 ? formatRoleCodeRange(schoolPrefix || 'SCH', 'teacher', teacherAlloc) : `${schoolPrefix}T01+`}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-white border border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <p className="text-slate-500">Student Code Range</p>
            <span className="font-mono font-semibold text-[11px] text-emerald-700 tabular-nums">
              {liveCounts.student} active{studentAlloc > 0 ? ` / ${studentAlloc}` : ''}
            </span>
          </div>
          <p className="font-mono font-bold text-slate-900 mt-1 tabular-nums">
            {studentAlloc > 0 ? formatRoleCodeRange(schoolPrefix || 'SCH', 'student', studentAlloc) : `${schoolPrefix}S001+`}
          </p>
        </div>
      </div>

      {/* Class Codes */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-teal-700" />
            Class Codes ({schoolClasses.length})
          </h4>
          {schoolClasses.length > 0 && (
            <span className="text-[11px] text-slate-500 tabular-nums">
              {liveCounts.student} active student{liveCounts.student === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {schoolClasses.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
            No classes have been configured for this school yet. Class codes appear here once the Principal creates classes or completes campus setup.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
            {schoolClasses.map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => copyText(`cls_${cls.id}`, cls.classCode)}
                className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-teal-600 bg-white transition-colors cursor-pointer"
                title="Click to copy Class Code"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold text-[#0B1128]">{cls.classCode}</span>
                  {copiedKey === `cls_${cls.id}` ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-400" />
                  )}
                </div>
                <p className="text-[11px] text-slate-600 truncate mt-0.5">{cls.className}</p>
                <div className="flex items-center justify-between gap-1 mt-0.5">
                  <p className="text-[10px] text-slate-400 truncate">
                    {cls.classTeacherName || 'Unassigned'}
                  </p>
                  <span className="text-[10px] font-mono font-semibold text-teal-700 shrink-0 tabular-nums">
                    {cls.studentCount} stu
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Named Member Access Codes (Coordinators, Teachers, Students) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#2563EB]" />
            Issued Member Codes ({roleCounts.all})
          </h4>
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" />
            Export Codes CSV
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            {(
              [
                { id: 'all', label: `All (${roleCounts.all})` },
                { id: 'coordinator', label: `Coordinators (${roleCounts.coordinator})` },
                { id: 'teacher', label: `Teachers (${roleCounts.teacher})` },
                { id: 'student', label: `Students (${roleCounts.student})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRoleFilter(t.id)}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer ${
                  roleFilter === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, class…"
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {schoolMemberCodes.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-4 text-center">
            No named Coordinator, Teacher, or Student codes match this filter yet. They appear automatically as soon as the school adds staff and students.
          </p>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Member</th>
                  <th className="py-2.5 px-3 font-semibold">Role</th>
                  <th className="py-2.5 px-3 font-semibold">Access Code</th>
                  <th className="py-2.5 px-3 font-semibold">Class / Teacher Codes</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Copy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schoolMemberCodes.map((m) => (
                  <tr key={`${m.role}_${m.code}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <p className="font-semibold text-slate-900">{m.memberName}</p>
                      {m.email && <p className="text-[11px] text-slate-500">{m.email}</p>}
                    </td>
                    <td className="py-2.5 px-3 capitalize font-medium text-slate-700 whitespace-nowrap">{m.role}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0B1128] whitespace-nowrap">{m.code}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {m.classCode ? <span>Class: {m.classCode}</span> : <span>—</span>}
                      {m.teacherCode ? <span className="ml-2">Teacher: {m.teacherCode}</span> : null}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <StatusText status={m.status} />
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const text =
                            m.role === 'student'
                              ? `School: ${m.schoolCode || schoolPrefix} | Class: ${m.classCode || '—'} | Teacher: ${m.teacherCode || '—'} | Student: ${m.code}`
                              : m.code;
                          copyText(`member_${m.code}`, text);
                        }}
                      >
                        {copiedKey === `member_${m.code}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {m.role === 'student' ? 'Copy 4 Codes' : 'Copy'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function SchoolCodesModal({
  school,
  schoolCodeEntry,
  classes,
  memberCodes,
  teachers,
  students,
  users,
  onClose,
}: {
  school: School | null;
  schoolCodeEntry?: SchoolCodeEntry;
  classes: SchoolClass[];
  memberCodes: MemberAccessCode[];
  teachers?: TeacherProfile[];
  students?: StudentProfile[];
  users?: PlatformUser[];
  onClose: () => void;
}) {
  return (
    <Modal
      open={Boolean(school)}
      onClose={onClose}
      title={school ? `${school.name} — All Access Codes` : ''}
      subtitle={
        school
          ? `School Code ${school.code} · View Activation Code, Principal Code, Class Codes, and Named Member Codes`
          : ''
      }
      maxWidth="max-w-4xl"
    >
      {school && (
        <SchoolCodesPanel
          school={school}
          schoolCodeEntry={schoolCodeEntry}
          classes={classes}
          memberCodes={memberCodes}
          teachers={teachers}
          students={students}
          users={users}
        />
      )}
    </Modal>
  );
}

export function MainHeadAccessCodesDirectory({
  schools,
  schoolCodes,
  classes,
  memberCodes,
  teachers,
  students,
  users,
}: {
  schools: School[];
  schoolCodes: SchoolCodeEntry[];
  classes: SchoolClass[];
  memberCodes: MemberAccessCode[];
  teachers?: TeacherProfile[];
  students?: StudentProfile[];
  users?: PlatformUser[];
}) {
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(schools[0]?.id || '');

  const activeSchool = useMemo(
    () => schools.find((s) => s.id === selectedSchoolId) || schools[0] || null,
    [schools, selectedSchoolId],
  );

  if (schools.length === 0) {
    return (
      <EmptyState
        title="No schools registered yet"
        description="Register a school or approve a school application to inspect its School Code, Activation Code, Class Codes, and Member Access Codes."
      />
    );
  }

  const activeCodeEntry = activeSchool
    ? schoolCodes.find((sc) => sc.schoolId === activeSchool.id || sc.code === activeSchool.code)
    : undefined;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-[#0B1128] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold font-display text-slate-900">
              Platform School &amp; Member Access Codes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any registered school to inspect its School Code, Main Head Activation Code, Principal Code, Class Codes, and Coordinator/Teacher/Student Codes.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Building2 className="w-4 h-4 text-slate-400" />
          <select
            value={activeSchool?.id || ''}
            onChange={(e) => setSelectedSchoolId(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold bg-white text-slate-900 min-w-[220px]"
          >
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeSchool && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <SchoolCodesPanel
            school={activeSchool}
            schoolCodeEntry={activeCodeEntry}
            classes={classes}
            memberCodes={memberCodes}
            teachers={teachers}
            students={students}
            users={users}
          />
        </div>
      )}
    </div>
  );
}
