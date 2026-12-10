import React, { useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, setDoc, updateDoc, where, writeBatch, serverTimestamp } from 'firebase/firestore';
import {
  Plus,
  Download,
  ArrowRightLeft,
  History,
  FileSpreadsheet,
  Search,
  Copy,
  Check,
  GraduationCap,
  KeyRound,
  Eye,
  Trash2,
  Sparkles,
  UserX,
  AlertTriangle,
  Pencil,
  FileText,
  UserCheck,
  Users,
  BookOpen,
} from 'lucide-react';
import { db, generateId, handleFirestoreError, OperationType } from '../../lib/firebase';
import { exportToCsv } from '../../lib/csv';
import {
  downloadStudentCodesCsv,
  downloadStudentCodesExcel,
  downloadStudentCodesPdf,
} from '../../lib/studentCodeExport';
import { recordAuditLog } from '../../lib/audit';
import {
  removeOrWithdrawStudent,
  upsertEmailDirectoryEntry,
  upsertMemberAccessCode,
} from '../../lib/schoolProvisioning';
import {
  propagateClassUpdate,
  propagateRoomUpdate,
  propagateStudentUpdate,
  propagateSubjectUpdate,
} from '../../lib/crossPortalSync';
import {
  buildStudentFourCodePack,
  deriveClassSectionCode,
  formatMemberRoleCode,
  formatStudentFourCodeMessage,
  getGradeSortRank,
  groupClassesByGrade,
  normalizeGradeLevel,
  sanitizePhoneDigits,
  sortClassesInOrder,
  type StudentFourCodePack,
} from '../../lib/schoolCodes';
import {
  deduplicateSubjectNames,
  doesTeacherMatchSubject,
  getCanonicalSubjectDisplayName,
  getStrictSubjectKey,
  partitionTeachersForSubject,
} from '../../lib/subjectMatching';
import {
  Button,
  EmptyState,
  Modal,
  PaginationBar,
  SkeletonTable,
  StatusText,
  useToast,
} from '../../components/ui/Primitives';
import {
  SeparateSchoolCodeCard,
  StudentFourCodesModal,
} from '../../components/shared/GradeClassControls';
import type {
  MemberAccessCode,
  PlatformUser,
  Room,
  SchoolClass,
  StudentProfile,
  Subject,
  TeacherProfile,
  Examination,
} from '../../types/models';

// ============================================================================
// Students Management + Validated Bulk CSV Import/Export + Transfer/Promote
// ============================================================================
export function PrincipalStudentsView({
  students,
  classes,
  teachers = [],
  schoolId,
  schoolCode = 'SCH',
  schoolName = '',
  allocatedStudents,
  academicYear,
  actor,
  canWrite,
  globalSearch,
  loading,
  onOpenExcelImport,
}: {
  students: StudentProfile[];
  classes: SchoolClass[];
  teachers?: TeacherProfile[];
  schoolId: string;
  schoolCode?: string;
  schoolName?: string;
  allocatedStudents?: number;
  academicYear: string;
  actor: PlatformUser;
  canWrite: boolean;
  globalSearch: string;
  loading: boolean;
  onOpenExcelImport?: () => void;
}) {
  const { pushToast } = useToast();
  const [classFilter, setClassFilter] = useState('all');
  const [localSearch, setLocalSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const [namedStudentCodes, setNamedStudentCodes] = useState<MemberAccessCode[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentProfile | null>(null);
  const [historyStudent, setHistoryStudent] = useState<StudentProfile | null>(null);
  const [transferStudent, setTransferStudent] = useState<StudentProfile | null>(null);
  const [transferType, setTransferType] = useState<'transfer' | 'promote'>('transfer');
  const [transferGrade, setTransferGrade] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [transferTeacherId, setTransferTeacherId] = useState('');
  const [movingStudent, setMovingStudent] = useState(false);

  // View 4 Codes modal
  const [fourCodesPack, setFourCodesPack] = useState<StudentFourCodePack | null>(null);

  // Assign Code modal (Auto-Generate / Pick Available / Custom)
  const [assignCodeStudent, setAssignCodeStudent] = useState<StudentProfile | null>(null);
  const [assignCodeMode, setAssignCodeMode] = useState<'auto' | 'pick' | 'custom'>('auto');
  const [selectedAvailableCode, setSelectedAvailableCode] = useState('');
  const [customCodeInput, setCustomCodeInput] = useState('');
  const [assigningCode, setAssigningCode] = useState(false);
  const [bulkAssigning, setBulkAssigning] = useState(false);

  // Remove Student modal (Withdraw vs Permanently Delete)
  const [removeStudentTarget, setRemoveStudentTarget] = useState<StudentProfile | null>(null);
  const [removeMode, setRemoveMode] = useState<'withdraw' | 'delete'>('withdraw');
  const [withdrawReason, setWithdrawReason] = useState('');
  const [removingStudent, setRemovingStudent] = useState(false);

  const [form, setForm] = useState({
    admissionNumber: '',
    rollNumber: '',
    name: '',
    email: '',
    classId: '',
    accessCode: '',
    guardianName: '',
    guardianPhone: '',
    guardianEmail: '',
    status: 'active' as StudentProfile['status'],
  });

  useEffect(() => {
    if (!schoolId) return;
    const q = query(collection(db, 'memberAccessCodes'), where('schoolId', '==', schoolId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as MemberAccessCode)
          .filter((m) => m.role === 'student');
        setNamedStudentCodes(list);
      },
      () => undefined,
    );
    return () => unsub();
  }, [schoolId]);

  const gradeGroups = useMemo(() => groupClassesByGrade(classes), [classes]);
  const orderedClasses = useMemo(() => sortClassesInOrder(classes), [classes]);

  const usedCodesMap = useMemo(() => {
    const map = new Map<string, { studentId?: string; ownerName: string }>();
    students.forEach((s) => {
      const c = (s.accessCode || '').trim().toUpperCase();
      if (c) map.set(c, { studentId: s.id, ownerName: s.name });
    });
    namedStudentCodes.forEach((m) => {
      const c = (m.code || '').trim().toUpperCase();
      if (c && !map.has(c) && m.linkedProfileId && m.status !== 'revoked') {
        map.set(c, { studentId: m.linkedProfileId, ownerName: m.memberName });
      }
    });
    return map;
  }, [students, namedStudentCodes]);

  const totalCodeBaseline = useMemo(
    () => Math.max(allocatedStudents ?? 100, students.length + 25, 100),
    [allocatedStudents, students.length],
  );

  const computeNextAutoCode = (extraUsed?: Set<string>) => {
    let seq = 1;
    while (seq <= totalCodeBaseline + 5000) {
      const candidate = formatMemberRoleCode(schoolCode, 'student', seq, Math.max(seq, totalCodeBaseline));
      if (!usedCodesMap.has(candidate) && !(extraUsed && extraUsed.has(candidate))) {
        return candidate;
      }
      seq += 1;
    }
    return formatMemberRoleCode(schoolCode, 'student', students.length + 1, Math.max(students.length + 1, 100));
  };

  const availableCodesList = useMemo(() => {
    const out: { code: string; label: string }[] = [];
    const seen = new Set<string>();
    // First include any unclaimed named student codes in Firestore
    namedStudentCodes
      .filter((m) => !m.linkedProfileId && m.status !== 'revoked')
      .forEach((m) => {
        const c = m.code.trim().toUpperCase();
        if (c && !usedCodesMap.has(c) && !seen.has(c)) {
          seen.add(c);
          out.push({ code: c, label: `${c}${m.memberName ? ` · Unlinked (${m.memberName})` : ' · Unlinked slot'}` });
        }
      });
    // Then add next 30 open sequential school student codes
    let seq = 1;
    while (out.length < 35 && seq <= totalCodeBaseline + 200) {
      const candidate = formatMemberRoleCode(schoolCode, 'student', seq, Math.max(seq, totalCodeBaseline));
      if (!usedCodesMap.has(candidate) && !seen.has(candidate)) {
        seen.add(candidate);
        out.push({ code: candidate, label: `${candidate} · Open sequential slot #${seq}` });
      }
      seq += 1;
    }
    return out;
  }, [namedStudentCodes, usedCodesMap, schoolCode, totalCodeBaseline]);

  const studentsMissingCode = useMemo(
    () => students.filter((s) => !(s.accessCode || '').trim() && s.status !== 'withdrawn'),
    [students],
  );

  const activeSearch = (localSearch || globalSearch).trim();

  const filtered = useMemo(() => {
    const q = activeSearch.toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'all' && s.classId !== classFilter) return false;
      if (
        q &&
        !`${s.name} ${s.admissionNumber} ${s.rollNumber} ${s.className} ${s.section} ${s.accessCode || ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [students, classFilter, activeSearch]);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const copyFourCodesForStudent = (st: StudentProfile) => {
    const pack = buildStudentFourCodePack({
      schoolCode,
      schoolName: schoolName || 'School',
      student: st,
      classes,
      teachers,
    });
    const msg = formatStudentFourCodeMessage(pack);
    navigator.clipboard?.writeText(msg);
    setCopiedKey(`four-${st.id}`);
    pushToast('success', `Copied all 4 login codes for ${st.name}.`);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const openFourCodesModal = (st: StudentProfile) => {
    setFourCodesPack(
      buildStudentFourCodePack({
        schoolCode,
        schoolName: schoolName || 'School',
        student: st,
        classes,
        teachers,
      }),
    );
  };

  const openAssignCodeModal = (st: StudentProfile) => {
    setAssignCodeStudent(st);
    setAssignCodeMode('auto');
    setSelectedAvailableCode(availableCodesList[0]?.code || computeNextAutoCode());
    setCustomCodeInput((st.accessCode || '').trim().toUpperCase());
  };

  const persistAssignedStudentCode = async (student: StudentProfile, rawCode: string) => {
    const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    if (cleanCode.length < 4) {
      throw new Error('Student code must be at least 4 alphanumeric characters.');
    }
    const existingOwner = usedCodesMap.get(cleanCode);
    if (existingOwner && existingOwner.studentId && existingOwner.studentId !== student.id) {
      throw new Error(`Code "${cleanCode}" is already assigned to ${existingOwner.ownerName}.`);
    }

    const cls = classes.find((c) => c.id === student.classId);
    const classTeacher = cls
      ? teachers.find((t) => t.id === cls.classTeacherId || t.classTeacherOfClassId === cls.id) ||
        teachers.find((t) => (t.assignedClassIds || []).includes(cls.id))
      : undefined;

    await updateDoc(doc(db, 'students', student.id), {
      accessCode: cleanCode,
      updatedAt: serverTimestamp(),
    });

    // If student had a different code before, mark old code revoked/unlinked cleanly
    const oldCode = (student.accessCode || '').trim().toUpperCase();
    if (oldCode && oldCode !== cleanCode) {
      await updateDoc(doc(db, 'memberAccessCodes', oldCode), {
        status: 'revoked',
        linkedProfileId: '',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    await upsertMemberAccessCode({
      code: cleanCode,
      schoolId,
      schoolCode,
      schoolName: schoolName || 'School',
      role: 'student',
      memberName: student.name,
      email: student.email || '',
      classId: cls?.id || student.classId || '',
      classCode: cls?.code || '',
      className: cls?.name || student.className || '',
      teacherId: classTeacher?.id || '',
      teacherCode: classTeacher?.accessCode || classTeacher?.staffId || '',
      teacherName: classTeacher?.name || cls?.classTeacherName || '',
      rollNumber: student.rollNumber || '',
      status: student.status === 'active' || student.status === 'promoted' ? 'active' : 'revoked',
      linkedProfileId: student.id,
      linkedUid: student.userId || '',
      createdBy: actor.uid,
    });

    if (student.email) {
      await upsertEmailDirectoryEntry({
        email: student.email,
        schoolId,
        schoolName,
        role: 'student',
        displayName: student.name,
        accessCode: cleanCode,
        linkedProfileId: student.id,
        classId: cls?.id || student.classId || '',
        section: cls?.section || student.section || '',
        createdBy: actor.uid,
      }).catch(() => undefined);
    }

    return cleanCode;
  };

  const handleConfirmAssignCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignCodeStudent || !canWrite) return;
    const targetCode =
      assignCodeMode === 'auto'
        ? computeNextAutoCode()
        : assignCodeMode === 'pick'
          ? selectedAvailableCode
          : customCodeInput;
    setAssigningCode(true);
    try {
      const savedCode = await persistAssignedStudentCode(assignCodeStudent, targetCode);
      const updatedStudent: StudentProfile = { ...assignCodeStudent, accessCode: savedCode };
      pushToast('success', `Assigned Student Code ${savedCode} to ${assignCodeStudent.name}.`);
      setAssignCodeStudent(null);
      openFourCodesModal(updatedStudent);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to assign code.');
    } finally {
      setAssigningCode(false);
    }
  };

  const handleBulkAssignMissingCodes = async () => {
    if (!canWrite || studentsMissingCode.length === 0) return;
    setBulkAssigning(true);
    try {
      const reserved = new Set<string>();
      let assignedCount = 0;
      for (const st of studentsMissingCode) {
        const nextCode = computeNextAutoCode(reserved);
        reserved.add(nextCode);
        await persistAssignedStudentCode(st, nextCode);
        assignedCount += 1;
      }
      pushToast(
        'success',
        `Auto-assigned unique codes to ${assignedCount} student${assignedCount === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Bulk code assignment encountered an error.');
    } finally {
      setBulkAssigning(false);
    }
  };

  const handleConfirmRemoveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!removeStudentTarget || !canWrite) return;
    setRemovingStudent(true);
    try {
      await removeOrWithdrawStudent({
        mode: removeMode,
        student: removeStudentTarget,
        schoolId,
        totalStudentsCount: students.length,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role === 'main_head' ? 'main_head' : 'principal',
        academicYear,
        reason: withdrawReason,
      });
      pushToast(
        'success',
        removeMode === 'withdraw'
          ? `${removeStudentTarget.name} marked as withdrawn and access code revoked.`
          : `Permanently deleted ${removeStudentTarget.name} from the school roster.`,
      );
      setRemoveStudentTarget(null);
      setWithdrawReason('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to remove student.');
    } finally {
      setRemovingStudent(false);
    }
  };

  const openNew = () => {
    setEditing(null);
    setForm({
      admissionNumber: `ADM-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`,
      rollNumber: String(students.length + 1).padStart(2, '0'),
      name: '',
      email: '',
      classId: orderedClasses[0]?.id || '',
      accessCode: computeNextAutoCode(),
      guardianName: '',
      guardianPhone: '',
      guardianEmail: '',
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEdit = (st: StudentProfile) => {
    setEditing(st);
    setForm({
      admissionNumber: st.admissionNumber,
      rollNumber: st.rollNumber,
      name: st.name,
      email: st.email || '',
      classId: st.classId,
      accessCode: st.accessCode || '',
      guardianName: st.guardianName || '',
      guardianPhone: st.guardianPhone || '',
      guardianEmail: st.guardianEmail || '',
      status: st.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    const cls = classes.find((c) => c.id === form.classId);
    if (!cls) {
      pushToast('error', 'Select a valid class/section.');
      return;
    }
    const dupAdm = students.find(
      (s) => s.admissionNumber.toLowerCase() === form.admissionNumber.trim().toLowerCase() && s.id !== editing?.id,
    );
    if (dupAdm) {
      pushToast('error', `Admission number "${form.admissionNumber}" already exists in this school.`);
      return;
    }

    const desiredCode = form.accessCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    if (desiredCode) {
      const conflict = usedCodesMap.get(desiredCode);
      if (conflict && conflict.studentId && conflict.studentId !== editing?.id) {
        pushToast('error', `Student code "${desiredCode}" is already assigned to ${conflict.ownerName}.`);
        return;
      }
    }

    try {
      if (editing) {
        const finalCode = desiredCode || editing.accessCode || '';
        await updateDoc(doc(db, 'students', editing.id), {
          admissionNumber: form.admissionNumber.trim().slice(0, 32),
          rollNumber: form.rollNumber.trim().slice(0, 24),
          name: form.name.trim().slice(0, 120),
          email: form.email.trim().toLowerCase().slice(0, 160),
          classId: cls.id,
          className: cls.name,
          section: cls.section,
          accessCode: finalCode,
          guardianName: form.guardianName.trim().slice(0, 120),
          guardianPhone: form.guardianPhone.trim().slice(0, 32),
          guardianEmail: form.guardianEmail.trim().slice(0, 160),
          status: form.status,
          updatedAt: serverTimestamp(),
        });
        const cleanStudentEmail = form.email.trim().toLowerCase().slice(0, 160);
        if (finalCode) {
          const classTeacher =
            teachers.find((t) => t.id === cls.classTeacherId || t.classTeacherOfClassId === cls.id) ||
            teachers.find((t) => (t.assignedClassIds || []).includes(cls.id));
          await upsertMemberAccessCode({
            code: finalCode,
            schoolId,
            schoolCode,
            schoolName,
            role: 'student',
            memberName: form.name.trim(),
            email: cleanStudentEmail,
            classId: cls.id,
            classCode: cls.code,
            className: cls.name,
            teacherId: classTeacher?.id || '',
            teacherCode: classTeacher?.accessCode || classTeacher?.staffId || '',
            teacherName: classTeacher?.name || cls.classTeacherName || '',
            rollNumber: form.rollNumber.trim(),
            status: form.status === 'active' || form.status === 'promoted' ? 'active' : 'revoked',
            linkedProfileId: editing.id,
            linkedUid: editing.userId || '',
            createdBy: actor.uid,
          }).catch(() => undefined);
        }
        if (cleanStudentEmail) {
          await upsertEmailDirectoryEntry({
            email: cleanStudentEmail,
            schoolId,
            schoolName,
            role: 'student',
            displayName: form.name.trim(),
            accessCode: finalCode,
            linkedProfileId: editing.id,
            classId: cls.id,
            section: cls.section,
            status: form.status === 'active' || form.status === 'promoted' ? 'active' : 'inactive',
            createdBy: actor.uid,
          }).catch(() => undefined);
        }
        await propagateStudentUpdate({
          schoolId,
          previousStudent: editing,
          nextStudent: {
            name: form.name.trim().slice(0, 120),
            email: cleanStudentEmail,
            classId: cls.id,
            className: cls.name,
            section: cls.section,
            accessCode: finalCode,
            status: form.status,
          },
        }).catch(() => undefined);
        pushToast('success', `Updated student ${form.name.trim()} across all portals.`);
      } else {
        const id = generateId('stu');
        const cleanStudentEmail = form.email.trim().toLowerCase().slice(0, 160);
        const studentCode = desiredCode || computeNextAutoCode();
        const classTeacher =
          teachers.find((t) => t.id === cls.classTeacherId || t.classTeacherOfClassId === cls.id) ||
          teachers.find((t) => (t.assignedClassIds || []).includes(cls.id));

        await setDoc(doc(db, 'students', id), {
          id,
          schoolId,
          userId: '',
          admissionNumber: form.admissionNumber.trim().slice(0, 32),
          rollNumber: form.rollNumber.trim().slice(0, 24),
          name: form.name.trim().slice(0, 120),
          email: cleanStudentEmail,
          classId: cls.id,
          className: cls.name,
          section: cls.section,
          academicYear,
          guardianName: form.guardianName.trim().slice(0, 120),
          guardianPhone: form.guardianPhone.trim().slice(0, 32),
          guardianEmail: form.guardianEmail.trim().slice(0, 160),
          accessCode: studentCode,
          status: form.status,
          history: [{ date: new Date().toISOString().slice(0, 10), event: `Enrolled in ${cls.name}`, academicYear }],
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await upsertMemberAccessCode({
          code: studentCode,
          schoolId,
          schoolCode,
          schoolName,
          role: 'student',
          memberName: form.name.trim(),
          email: cleanStudentEmail,
          classId: cls.id,
          classCode: cls.code,
          className: cls.name,
          teacherId: classTeacher?.id || '',
          teacherCode: classTeacher?.accessCode || classTeacher?.staffId || '',
          teacherName: classTeacher?.name || cls.classTeacherName || '',
          rollNumber: form.rollNumber.trim(),
          status: 'active',
          linkedProfileId: id,
          createdBy: actor.uid,
        }).catch(() => undefined);
        if (cleanStudentEmail) {
          await upsertEmailDirectoryEntry({
            email: cleanStudentEmail,
            schoolId,
            schoolName,
            role: 'student',
            displayName: form.name.trim(),
            accessCode: studentCode,
            linkedProfileId: id,
            classId: cls.id,
            section: cls.section,
            createdBy: actor.uid,
          }).catch(() => undefined);
        }
        await updateDoc(doc(db, 'schools', schoolId), {
          studentCount: students.length + 1,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
        pushToast('success', `Registered ${form.name.trim()} with Student Code ${studentCode} (Class ${cls.code}).`);
      }
      setModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save student.');
    }
  };

  const resolveDefaultTeacherForClass = (cls?: SchoolClass) => {
    if (!cls) return '';
    if (cls.classTeacherId) return cls.classTeacherId;
    const matched = teachers.find((t) => t.classTeacherOfClassId === cls.id);
    return matched?.id || '';
  };

  const getStudentCurrentGrade = (st: StudentProfile) => {
    const currentCls = classes.find((c) => c.id === st.classId);
    return (
      currentCls?.gradeLevel ||
      normalizeGradeLevel(st.className.split(' - ')[0]) ||
      st.className.split(' - ')[0] ||
      ''
    );
  };

  const initTransferModal = (st: StudentProfile, mode: 'transfer' | 'promote') => {
    setTransferStudent(st);
    setTransferType(mode);
    const currentGrade = getStudentCurrentGrade(st);
    const currentRank = getGradeSortRank(currentGrade);

    if (mode === 'transfer') {
      setTransferGrade(currentGrade);
      const sameGradeGroup = gradeGroups.find((g) => g.gradeLevel === currentGrade);
      const otherSections = (sameGradeGroup?.sections || []).filter((c) => c.id !== st.classId);
      const firstTarget = otherSections[0];
      setTargetClassId(firstTarget?.id || '');
      setTransferTeacherId(resolveDefaultTeacherForClass(firstTarget));
    } else {
      const higherGrades = gradeGroups.filter((g) => getGradeSortRank(g.gradeLevel) > currentRank);
      const nextGradeGroup = higherGrades[0];
      setTransferGrade(nextGradeGroup?.gradeLevel || '');
      const firstSection = nextGradeGroup?.sections[0];
      setTargetClassId(firstSection?.id || '');
      setTransferTeacherId(resolveDefaultTeacherForClass(firstSection));
    }
  };

  const transferMeta = useMemo(() => {
    if (!transferStudent) {
      return {
        currentGrade: '',
        currentRank: 0,
        availableGrades: [] as typeof gradeGroups,
        availableSections: [] as SchoolClass[],
      };
    }
    const currentGrade = getStudentCurrentGrade(transferStudent);
    const currentRank = getGradeSortRank(currentGrade);

    if (transferType === 'transfer') {
      const sameGroup = gradeGroups.find((g) => g.gradeLevel === currentGrade);
      const sections = (sameGroup?.sections || []).filter((c) => c.id !== transferStudent.classId);
      return {
        currentGrade,
        currentRank,
        availableGrades: sameGroup ? [sameGroup] : [],
        availableSections: sections,
      };
    }

    const higherGrades = gradeGroups.filter((g) => getGradeSortRank(g.gradeLevel) > currentRank);
    const selectedGroup = higherGrades.find((g) => g.gradeLevel === transferGrade) || higherGrades[0];
    return {
      currentGrade,
      currentRank,
      availableGrades: higherGrades,
      availableSections: selectedGroup?.sections || [],
    };
  }, [transferStudent, transferType, transferGrade, gradeGroups, classes]);

  const handleTransferOrPromote = async () => {
    if (!transferStudent || !targetClassId || !canWrite) return;
    const nextCls = classes.find((c) => c.id === targetClassId);
    if (!nextCls) return;

    const currentGrade = getStudentCurrentGrade(transferStudent);
    const currentRank = getGradeSortRank(currentGrade);
    const nextRank = getGradeSortRank(nextCls.gradeLevel);

    if (transferType === 'promote' && nextRank <= currentRank) {
      pushToast('error', 'Promotion must move the student to a higher class grade only.');
      return;
    }
    if (transferType === 'transfer' && nextCls.id === transferStudent.classId) {
      pushToast('error', 'Select a different section within the current class.');
      return;
    }

    setMovingStudent(true);
    try {
      const chosenTeacher = transferTeacherId
        ? teachers.find((t) => t.id === transferTeacherId)
        : teachers.find((t) => t.id === nextCls.classTeacherId || t.classTeacherOfClassId === nextCls.id) ||
          teachers.find((t) => (t.assignedClassIds || []).includes(nextCls.id));

      const eventText =
        transferType === 'promote'
          ? `Promoted from ${transferStudent.className} to ${nextCls.name}${chosenTeacher ? ` (Class Teacher: ${chosenTeacher.name})` : ''}`
          : `Transferred from ${transferStudent.className} to ${nextCls.name}${chosenTeacher ? ` (Class Teacher: ${chosenTeacher.name})` : ''}`;

      const nextHistory = [
        ...(transferStudent.history || []),
        {
          date: new Date().toISOString().slice(0, 10),
          event: eventText,
          fromClass: transferStudent.className,
          toClass: nextCls.name,
          academicYear,
        },
      ].slice(-40);

      await updateDoc(doc(db, 'students', transferStudent.id), {
        classId: nextCls.id,
        className: nextCls.name,
        section: nextCls.section,
        status: transferType === 'promote' ? 'promoted' : 'active',
        history: nextHistory,
        updatedAt: serverTimestamp(),
      });

      // If Principal explicitly chose a class teacher for the destination section, update the class & teacher linkage
      if (chosenTeacher && transferTeacherId && nextCls.classTeacherId !== chosenTeacher.id) {
        await updateDoc(doc(db, 'classes', nextCls.id), {
          classTeacherId: chosenTeacher.id,
          classTeacherName: chosenTeacher.name,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
        const nextAssigned = Array.from(new Set([...(chosenTeacher.assignedClassIds || []), nextCls.id]));
        await updateDoc(doc(db, 'teachers', chosenTeacher.id), {
          assignedClassIds: nextAssigned,
          classTeacherOfClassId: chosenTeacher.classTeacherOfClassId || nextCls.id,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }

      if (transferStudent.accessCode) {
        await upsertMemberAccessCode({
          code: transferStudent.accessCode,
          schoolId,
          schoolCode,
          schoolName,
          role: 'student',
          memberName: transferStudent.name,
          email: transferStudent.email || '',
          classId: nextCls.id,
          classCode: nextCls.code,
          className: nextCls.name,
          teacherId: chosenTeacher?.id || '',
          teacherCode: chosenTeacher?.accessCode || chosenTeacher?.staffId || '',
          teacherName: chosenTeacher?.name || nextCls.classTeacherName || '',
          rollNumber: transferStudent.rollNumber,
          status: 'active',
          linkedProfileId: transferStudent.id,
          linkedUid: transferStudent.userId || '',
          createdBy: actor.uid,
        }).catch(() => undefined);
      }
      if (transferStudent.email) {
        await upsertEmailDirectoryEntry({
          email: transferStudent.email,
          schoolId,
          schoolName,
          role: 'student',
          displayName: transferStudent.name,
          accessCode: transferStudent.accessCode || '',
          linkedProfileId: transferStudent.id,
          classId: nextCls.id,
          section: nextCls.section,
          createdBy: actor.uid,
        }).catch(() => undefined);
      }
      await propagateStudentUpdate({
        schoolId,
        previousStudent: transferStudent,
        nextStudent: {
          name: transferStudent.name,
          email: transferStudent.email || '',
          classId: nextCls.id,
          className: nextCls.name,
          section: nextCls.section,
          accessCode: transferStudent.accessCode || '',
          status: transferType === 'promote' ? 'promoted' : 'active',
        },
      }).catch(() => undefined);
      await recordAuditLog({
        schoolId,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: transferType === 'promote' ? 'PROMOTE_STUDENT' : 'TRANSFER_STUDENT',
        targetType: 'student',
        targetId: transferStudent.id,
        targetLabel: transferStudent.name,
        details: eventText,
      });
      pushToast('success', eventText);
      setTransferStudent(null);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to move student.');
    } finally {
      setMovingStudent(false);
    }
  };

  if (loading) return <SkeletonTable rows={6} cols={6} />;

  return (
    <div className="space-y-4">
      {/* Separate School Code Banner Card */}
      <SeparateSchoolCodeCard
        schoolCode={schoolCode}
        schoolName={schoolName}
        subtitle="Use this School Code alongside each student's Class Code, Class Teacher Code, and Student Access Code."
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search student name, roll, or code…"
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-60 focus:outline-none focus:border-teal-600"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => { setClassFilter(e.target.value); setPage(1); }}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">All Classes ({students.length})</option>
            {gradeGroups.map((grp) => (
              <optgroup key={grp.gradeLevel} label={grp.gradeLevel}>
                {grp.sections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {studentsMissingCode.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              loading={bulkAssigning}
              disabled={!canWrite || bulkAssigning}
              onClick={handleBulkAssignMissingCodes}
            >
              <Sparkles className="w-3.5 h-3.5 text-teal-600" />
              Auto-Assign {studentsMissingCode.length} Missing Code{studentsMissingCode.length === 1 ? '' : 's'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              exportToCsv(
                `students_${schoolId}.csv`,
                ['School Code', 'Access Code', 'Admission No', 'Roll No', 'Name', 'Class', 'Section', 'Academic Year', 'Guardian', 'Guardian Phone', 'Status'],
                filtered.map((s) => [schoolCode, s.accessCode || '', s.admissionNumber, s.rollNumber, s.name, s.className, s.section, s.academicYear, s.guardianName || '', s.guardianPhone || '', s.status]),
              )
            }
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </Button>
          {onOpenExcelImport && (
            <Button variant="secondary" size="sm" onClick={onOpenExcelImport} disabled={!canWrite}>
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Import Excel
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={openNew} disabled={!canWrite}>
            <Plus className="w-4 h-4" />
            Register Student
          </Button>
        </div>
      </div>

      {/* Live Student Name -> Class & Section Lookup Strip */}
      {activeSearch.length > 0 && filtered.length > 0 && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-teal-900 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-teal-700" />
              Student Lookup Results ({filtered.length} student{filtered.length === 1 ? '' : 's'} found)
            </p>
            {localSearch && (
              <button
                type="button"
                onClick={() => setLocalSearch('')}
                className="text-xs font-medium text-teal-800 hover:underline cursor-pointer"
              >
                Clear search
              </button>
            )}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filtered.slice(0, 9).map((st) => {
              const cls = classes.find((c) => c.id === st.classId);
              const gradeLabel = cls?.gradeLevel || st.className.split(' - ')[0] || st.className;
              const secLabel = cls?.section || st.section;
              return (
                <div key={`stu-lookup-${st.id}`} className="bg-white border border-teal-200/80 rounded-lg p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{st.name}</p>
                      <p className="text-xs font-semibold text-teal-800 mt-0.5">
                        {gradeLabel}{secLabel ? ` · Section ${secLabel}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Roll #{st.rollNumber} · {st.admissionNumber}
                      </p>
                    </div>
                    {st.accessCode ? (
                      <span className="font-mono text-[11px] font-bold text-[#0B1128] bg-slate-100 px-2 py-0.5 rounded shrink-0">
                        {st.accessCode}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => openAssignCodeModal(st)}
                        className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded hover:bg-amber-100 cursor-pointer shrink-0"
                      >
                        Assign Code
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-[11px]">
                    <button
                      type="button"
                      onClick={() => openFourCodesModal(st)}
                      className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-[#0B1128] cursor-pointer"
                    >
                      <Eye className="w-3 h-3" /> View 4 Codes
                    </button>
                    <button
                      type="button"
                      onClick={() => copyFourCodesForStudent(st)}
                      className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                    >
                      {copiedKey === `four-${st.id}` ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" /> Copied 4 Codes
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy 4 Codes
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {paged.length === 0 ? (
        <EmptyState
          title="No students enrolled"
          description="Register an individual student or import a class roster from Excel."
          actionLabel="Register Student"
          onAction={openNew}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <th className="py-3 px-4 font-semibold">Adm / Roll / Student Code</th>
                <th className="py-3 px-4 font-semibold">Student Name</th>
                <th className="py-3 px-4 font-semibold">Class &amp; Section</th>
                <th className="py-3 px-4 font-semibold">Login Codes</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-xs tabular-nums">
                    <p className="font-semibold text-slate-900">{st.admissionNumber}</p>
                    <p className="text-slate-500">Roll #{st.rollNumber}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{st.name}</p>
                    <p className="text-xs text-slate-500">{st.email || st.guardianName || '—'}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">
                    <span className="font-medium text-slate-900">{st.className}</span>
                    <p className="text-[11px] text-slate-500">AY {st.academicYear}</p>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {st.accessCode ? (
                        <span className="font-mono text-xs font-bold text-[#0B1128] bg-slate-100 px-2 py-0.5 rounded tabular-nums">
                          {st.accessCode}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => openAssignCodeModal(st)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded hover:bg-amber-100 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" /> Assign Code
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => copyFourCodesForStudent(st)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-900 bg-teal-50/80 border border-teal-200 px-2 py-0.5 rounded cursor-pointer"
                        title="Copy all 4 student login codes (School, Class, Teacher, Student)"
                      >
                        {copiedKey === `four-${st.id}` ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copy 4 Codes
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openFourCodesModal(st)}
                        className="p-1 text-slate-400 hover:text-[#0B1128] cursor-pointer"
                        title="View all 4 login codes"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                  <td className="py-3 px-4"><StatusText status={st.status} /></td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canWrite}
                        onClick={() => openAssignCodeModal(st)}
                        title={st.accessCode ? 'Reassign Student Code' : 'Assign Student Code'}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setHistoryStudent(st)} title="Student History">
                        <History className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canWrite}
                        onClick={() => initTransferModal(st, 'transfer')}
                        title="Transfer / Promote"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => openEdit(st)} disabled={!canWrite}>
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canWrite}
                        onClick={() => {
                          setRemoveStudentTarget(st);
                          setRemoveMode('withdraw');
                          setWithdrawReason('');
                        }}
                        title="Remove or Withdraw Student"
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />

      {/* View All 4 Student Login Codes Modal */}
      <StudentFourCodesModal pack={fourCodesPack} onClose={() => setFourCodesPack(null)} />

      {/* Assign Student Code Modal (Auto-Generate / Pick Available / Custom) */}
      <Modal
        open={Boolean(assignCodeStudent)}
        onClose={() => setAssignCodeStudent(null)}
        title={`Assign Login Code — ${assignCodeStudent?.name || ''}`}
        subtitle="Choose how to assign this student's personal access code."
        maxWidth="max-w-lg"
      >
        {assignCodeStudent && (
          <form onSubmit={handleConfirmAssignCode} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-900">{assignCodeStudent.name}</p>
                <p className="text-slate-500">
                  {assignCodeStudent.className} · Roll #{assignCodeStudent.rollNumber}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-600">
                Current: <strong>{assignCodeStudent.accessCode || 'None'}</strong>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['auto', 'Auto-Generate'],
                  ['pick', 'Pick Available'],
                  ['custom', 'Custom Code'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAssignCodeMode(mode)}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    assignCodeMode === mode
                      ? 'bg-[#0B1128] text-white border-[#0B1128]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {assignCodeMode === 'auto' && (
              <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-1">
                <p className="text-xs font-medium text-teal-800">Next Available School Student Code</p>
                <p className="text-xl font-mono font-bold text-[#0B1128] tabular-nums">
                  {computeNextAutoCode()}
                </p>
                <p className="text-[11px] text-teal-700">
                  Automatically skips all codes currently assigned to other students.
                </p>
              </div>
            )}

            {assignCodeMode === 'pick' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Select from Available Unassigned Codes
                </label>
                <select
                  value={selectedAvailableCode}
                  onChange={(e) => setSelectedAvailableCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600"
                >
                  {availableCodesList.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {assignCodeMode === 'custom' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Enter Custom Student Code
                </label>
                <input
                  type="text"
                  required
                  value={customCodeInput}
                  onChange={(e) =>
                    setCustomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24))
                  }
                  placeholder={`Enter custom code (${schoolCode}S...)`}
                  className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                />
                {customCodeInput &&
                  usedCodesMap.has(customCodeInput) &&
                  usedCodesMap.get(customCodeInput)?.studentId !== assignCodeStudent.id && (
                    <p className="text-xs text-red-600 mt-1">
                      Already assigned to {usedCodesMap.get(customCodeInput)?.ownerName}. Choose a unique code.
                    </p>
                  )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setAssignCodeStudent(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={assigningCode}>
                {assigningCode ? 'Saving Code…' : 'Assign Code & View 4-Code Pack'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Remove Student Modal (Choose Withdraw vs Permanently Delete) */}
      <Modal
        open={Boolean(removeStudentTarget)}
        onClose={() => setRemoveStudentTarget(null)}
        title={`Remove Student — ${removeStudentTarget?.name || ''}`}
        subtitle="Choose whether to withdraw this student while keeping records, or permanently delete them."
        maxWidth="max-w-lg"
      >
        {removeStudentTarget && (
          <form onSubmit={handleConfirmRemoveStudent} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <p className="font-semibold text-slate-900">{removeStudentTarget.name}</p>
              <p className="text-slate-500 mt-0.5">
                {removeStudentTarget.className} · Admission {removeStudentTarget.admissionNumber} · Roll #
                {removeStudentTarget.rollNumber}
                {removeStudentTarget.accessCode ? ` · Code ${removeStudentTarget.accessCode}` : ''}
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRemoveMode('withdraw')}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  removeMode === 'withdraw'
                    ? 'bg-amber-50/90 border-amber-400 ring-1 ring-amber-300'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                  <UserX className="w-4 h-4 text-amber-700" />
                  Withdraw Student
                </div>
                <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                  Marks student as Withdrawn, preserves academic history &amp; reports, and revokes their login code.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRemoveMode('delete')}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  removeMode === 'delete'
                    ? 'bg-red-50/90 border-red-400 ring-1 ring-red-300'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-red-900">
                  <Trash2 className="w-4 h-4 text-red-600" />
                  Permanently Delete
                </div>
                <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                  Removes the student record completely, releases their access code, and updates total enrollment count.
                </p>
              </button>
            </div>

            {removeMode === 'withdraw' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Withdrawal Note (Optional)
                </label>
                <input
                  type="text"
                  value={withdrawReason}
                  onChange={(e) => setWithdrawReason(e.target.value)}
                  placeholder="Transfer certificate issued, relocated, etc."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  Permanent deletion cannot be undone. The student record and assigned access code will be removed immediately.
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setRemoveStudentTarget(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={removeMode === 'delete' ? 'danger' : 'primary'}
                size="sm"
                loading={removingStudent}
              >
                {removingStudent
                  ? 'Processing…'
                  : removeMode === 'delete'
                    ? 'Permanently Delete Student'
                    : 'Confirm Withdrawal'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Individual Student Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit ${editing.name}` : 'Register Student'} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission No *</label>
              <input type="text" required value={form.admissionNumber} onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Roll No *</label>
              <input type="text" required value={form.rollNumber} onChange={(e) => setForm({ ...form, rollNumber: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class &amp; Section *</label>
              <select required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {gradeGroups.map((grp) => (
                  <optgroup key={grp.gradeLevel} label={grp.gradeLevel}>
                    {grp.sections.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Full Name *</label>
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Access Code</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={form.accessCode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      accessCode: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24),
                    })
                  }
                  placeholder="Auto-generated"
                  className="w-full px-2.5 py-2 text-xs font-mono uppercase border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, accessCode: computeNextAutoCode() })}
                  title="Generate next available code"
                  className="px-2.5 py-2 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer shrink-0"
                >
                  Auto
                </button>
              </div>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Name</label>
              <input type="text" value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Guardian Phone (Numbers only)</label>
              <input type="tel" inputMode="numeric" pattern="[0-9]*" maxLength={15} value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: sanitizePhoneDigits(e.target.value) })} placeholder="9876543210" className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StudentProfile['status'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="active">Active</option>
                <option value="promoted">Promoted</option>
                <option value="transferred">Transferred</option>
                <option value="withdrawn">Withdrawn</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save Student</Button>
          </div>
        </form>
      </Modal>

      {/* Transfer / Promote Modal (2-Box Class + Section + Teacher with Strict Grade Guard) */}
      <Modal
        open={Boolean(transferStudent)}
        onClose={() => setTransferStudent(null)}
        title={`Transfer / Promote · ${transferStudent?.name || ''}`}
        subtitle="Move to another section in the same grade or promote strictly to a higher grade."
        maxWidth="max-w-lg"
      >
        {transferStudent && (
          <div className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-slate-500">Current Placement</p>
                <p className="font-bold text-slate-900 mt-0.5">{transferStudent.className}</p>
              </div>
              <span className="font-mono text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                Roll #{transferStudent.rollNumber}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => initTransferModal(transferStudent, 'transfer')}
                className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  transferType === 'transfer'
                    ? 'bg-[#0B1128] text-white border-[#0B1128]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Transfer Section (Same Class)
              </button>
              <button
                type="button"
                onClick={() => initTransferModal(transferStudent, 'promote')}
                className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  transferType === 'promote'
                    ? 'bg-[#0B1128] text-white border-[#0B1128]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Promote to Next Class
              </button>
            </div>

            {/* 2 Side-by-Side Boxes: Class (Grade) + Section */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  1. Target Class / Grade
                </label>
                {transferType === 'transfer' ? (
                  <div className="w-full px-3 py-2 text-sm font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg">
                    {transferMeta.currentGrade || 'Current Class'}
                  </div>
                ) : transferMeta.availableGrades.length === 0 ? (
                  <div className="w-full px-3 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                    No higher grade available
                  </div>
                ) : (
                  <select
                    value={transferGrade}
                    onChange={(e) => {
                      const nextGrade = e.target.value;
                      setTransferGrade(nextGrade);
                      const grp = transferMeta.availableGrades.find((g) => g.gradeLevel === nextGrade);
                      const firstSec = grp?.sections[0];
                      setTargetClassId(firstSec?.id || '');
                      setTransferTeacherId(resolveDefaultTeacherForClass(firstSec));
                    }}
                    className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600"
                  >
                    {transferMeta.availableGrades.map((grp) => (
                      <option key={grp.gradeLevel} value={grp.gradeLevel}>
                        {grp.gradeLevel} ({grp.sections.length} section{grp.sections.length === 1 ? '' : 's'})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  2. Target Section
                </label>
                {transferMeta.availableSections.length === 0 ? (
                  <div className="w-full px-3 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                    {transferType === 'transfer'
                      ? `No other section in ${transferMeta.currentGrade}`
                      : 'No sections configured'}
                  </div>
                ) : (
                  <select
                    value={targetClassId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      setTargetClassId(cid);
                      const nextCls = classes.find((c) => c.id === cid);
                      setTransferTeacherId(resolveDefaultTeacherForClass(nextCls));
                    }}
                    className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600"
                  >
                    {transferMeta.availableSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        Section {sec.section} ({sec.code})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* 3. Choose / Confirm Class Teacher */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                3. Class Teacher for Target Section
              </label>
              <select
                value={transferTeacherId}
                disabled={transferMeta.availableSections.length === 0}
                onChange={(e) => setTransferTeacherId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600 disabled:bg-slate-100"
              >
                <option value="">Keep section&apos;s current class teacher</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.accessCode || t.staffId})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                {transferType === 'transfer'
                  ? `Only other sections in ${transferMeta.currentGrade} are shown (excluding the student's current section).`
                  : 'Only higher grades are listed so a promoted student can never be placed into a lower or same class.'}
              </p>
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <Button variant="secondary" onClick={() => setTransferStudent(null)}>Cancel</Button>
              <Button
                variant="primary"
                loading={movingStudent}
                disabled={!targetClassId || transferMeta.availableSections.length === 0 || movingStudent}
                onClick={handleTransferOrPromote}
              >
                {transferType === 'promote' ? 'Confirm Promotion' : 'Confirm Section Transfer'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Student History Modal */}
      <Modal open={Boolean(historyStudent)} onClose={() => setHistoryStudent(null)} title={`Academic History · ${historyStudent?.name || ''}`} maxWidth="max-w-md">
        {historyStudent && (
          <div className="space-y-3 text-xs">
            {(historyStudent.history || []).length === 0 ? (
              <p className="text-slate-500">No historical transitions recorded yet.</p>
            ) : (
              (historyStudent.history || []).map((h, i) => (
                <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="font-semibold text-slate-900">{h.event}</p>
                  <p className="text-slate-500 mt-0.5 tabular-nums">{h.date} · AY {h.academicYear || historyStudent.academicYear}</p>
                </div>
              ))
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

// ============================================================================
// Classes, Sections & Subjects Management
// ============================================================================
export function PrincipalClassesSubjectsView({
  classes,
  subjects,
  teachers,
  students,
  rooms,
  schoolId,
  schoolCode = 'SCH',
  schoolName = '',
  academicYear,
  actor,
  canWrite,
  onOpenExcelImport,
}: {
  classes: SchoolClass[];
  subjects: Subject[];
  teachers: TeacherProfile[];
  students: StudentProfile[];
  rooms: Room[];
  schoolId: string;
  schoolCode?: string;
  schoolName?: string;
  academicYear: string;
  actor: PlatformUser;
  canWrite: boolean;
  onOpenExcelImport?: () => void;
}) {
  const { pushToast } = useToast();
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [detailClassId, setDetailClassId] = useState<string | null>(null);
  const [fourCodesPack, setFourCodesPack] = useState<StudentFourCodePack | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [classModal, setClassModal] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [subModal, setSubModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [savingClass, setSavingClass] = useState(false);
  const [savingSub, setSavingSub] = useState(false);

  const [classForm, setClassForm] = useState({
    gradeLevel: 'Class 1',
    section: 'A',
    code: 'C1A',
    classTeacherId: '',
    roomId: '',
    customRoomName: '',
    applySubjectsToAllSections: false,
  });
  const [classSubjectDrafts, setClassSubjectDrafts] = useState<
    { id?: string; name: string; code: string; teacherId: string }[]
  >([]);
  const [subForm, setSubForm] = useState({
    name: '',
    code: '',
    classId: classes[0]?.id || '',
    classIds: classes[0]?.id ? [classes[0].id] : ([] as string[]),
    teacherId: '',
  });
  const [quickSubName, setQuickSubName] = useState('');
  const [quickSubCode, setQuickSubCode] = useState('');
  const [quickSubTeacherId, setQuickSubTeacherId] = useState('');
  const [quickSubTeacherTouched, setQuickSubTeacherTouched] = useState(false);
  const [addingQuickSub, setAddingQuickSub] = useState(false);
  const [autoAssigningSubjects, setAutoAssigningSubjects] = useState(false);

  const orderedClasses = useMemo(() => sortClassesInOrder(classes), [classes]);
  const gradeGroups = useMemo(() => groupClassesByGrade(classes), [classes]);

  const sectionsForSelectedGrade = useMemo(() => {
    if (gradeFilter === 'all') return [];
    return gradeGroups.find((g) => g.gradeLevel === gradeFilter)?.sections || [];
  }, [gradeGroups, gradeFilter]);

  const filteredClasses = useMemo(() => {
    return orderedClasses.filter((c) => {
      if (gradeFilter !== 'all' && c.gradeLevel !== gradeFilter) return false;
      if (sectionFilter !== 'all' && c.id !== sectionFilter) return false;
      return true;
    });
  }, [orderedClasses, gradeFilter, sectionFilter]);

  const filteredClassIdSet = useMemo(() => new Set(filteredClasses.map((c) => c.id)), [filteredClasses]);
  const classOrderIndex = useMemo(
    () => new Map(orderedClasses.map((c, idx) => [c.id, idx])),
    [orderedClasses],
  );

  const filteredSubjects = useMemo(() => {
    return subjects
      .filter((s) => filteredClassIdSet.has(s.classId))
      .sort((a, b) => {
        const idxA = classOrderIndex.get(a.classId) ?? 9999;
        const idxB = classOrderIndex.get(b.classId) ?? 9999;
        if (idxA !== idxB) return idxA - idxB;
        return a.name.localeCompare(b.name);
      });
  }, [subjects, filteredClassIdSet, classOrderIndex]);

  const detailClass = useMemo(
    () => (detailClassId ? classes.find((c) => c.id === detailClassId) || null : null),
    [detailClassId, classes],
  );

  const detailClassSubjects = useMemo(
    () =>
      detailClass
        ? subjects.filter((s) => s.classId === detailClass.id).sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [detailClass, subjects],
  );

  const detailClassStudents = useMemo(
    () =>
      detailClass
        ? students
            .filter((s) => s.classId === detailClass.id)
            .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }))
        : [],
    [detailClass, students],
  );

  const detailClassTeacher = useMemo(() => {
    if (!detailClass) return undefined;
    return (
      teachers.find((t) => t.id === detailClass.classTeacherId || t.classTeacherOfClassId === detailClass.id) ||
      undefined
    );
  }, [detailClass, teachers]);

  const pickBestTeacherForSubject = (
    subjectName: string,
    subjectCode?: string,
    preferredClassId?: string,
  ): string => {
    const clean = subjectName.trim();
    if (clean.length < 2) return '';
    const { matching } = partitionTeachersForSubject(teachers, clean, subjectCode);
    if (matching.length === 0) return '';
    if (preferredClassId) {
      const assignedToClass = matching.find(
        (t) =>
          (t.assignedClassIds || []).includes(preferredClassId) ||
          t.classTeacherOfClassId === preferredClassId,
      );
      if (assignedToClass) return assignedToClass.id;
    }
    return matching[0].id;
  };

  const renderSubjectTeacherOptions = (
    subjectName: string,
    subjectCode: string | undefined,
    currentTeacherId: string,
    emptyLabel = 'Unassigned',
  ) => {
    const { matching, others, hasSubjectFilter } = partitionTeachersForSubject(
      teachers,
      subjectName,
      subjectCode,
      currentTeacherId,
    );
    const currentFallback =
      currentTeacherId && !matching.some((t) => t.id === currentTeacherId)
        ? teachers.find((t) => t.id === currentTeacherId)
        : undefined;

    if (!hasSubjectFilter || matching.length === 0) {
      const list = matching.length > 0 ? matching : others;
      return (
        <>
          <option value="">{emptyLabel}</option>
          {list.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.accessCode || t.staffId})
            </option>
          ))}
          {currentFallback && (
            <option value={currentFallback.id}>
              {currentFallback.name} ({currentFallback.accessCode || currentFallback.staffId})
            </option>
          )}
        </>
      );
    }

    return (
      <>
        <option value="">{emptyLabel}</option>
        {matching.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} ({t.accessCode || t.staffId})
          </option>
        ))}
        {currentFallback && (
          <option value={currentFallback.id}>
            {currentFallback.name} ({currentFallback.accessCode || currentFallback.staffId}) — Current
          </option>
        )}
      </>
    );
  };

  const unassignedMatchableSubjectsCount = useMemo(
    () =>
      subjects.filter(
        (s) =>
          s.status !== 'archived' &&
          !s.teacherId &&
          teachers.some(
            (t) => t.status !== 'inactive' && doesTeacherMatchSubject(t.subjects, s.name, s.code),
          ),
      ).length,
    [subjects, teachers],
  );

  const handleAutoAssignSubjectsByTeacher = async () => {
    if (!canWrite || autoAssigningSubjects) return;
    const activeTeachers = teachers.filter((t) => t.status !== 'inactive');
    const openSubjects = subjects.filter((s) => s.status !== 'archived' && !s.teacherId);
    if (openSubjects.length === 0) {
      pushToast('info', 'All subjects already have teachers assigned.');
      return;
    }

    const assignedCountByTeacher = new Map<string, number>();
    subjects.forEach((s) => {
      if (s.teacherId) {
        assignedCountByTeacher.set(s.teacherId, (assignedCountByTeacher.get(s.teacherId) || 0) + 1);
      }
    });

    const subjectAssignments: Array<{ sub: Subject; teacher: TeacherProfile }> = [];
    const addedClassesByTeacher = new Map<string, Set<string>>();

    for (const sub of openSubjects) {
      const matching = activeTeachers.filter((t) =>
        doesTeacherMatchSubject(t.subjects, sub.name, sub.code),
      );
      if (matching.length === 0) continue;

      const sorted = [...matching].sort((a, b) => {
        const aInClass =
          (a.assignedClassIds || []).includes(sub.classId) || a.classTeacherOfClassId === sub.classId ? 0 : 1;
        const bInClass =
          (b.assignedClassIds || []).includes(sub.classId) || b.classTeacherOfClassId === sub.classId ? 0 : 1;
        if (aInClass !== bInClass) return aInClass - bInClass;
        return (assignedCountByTeacher.get(a.id) || 0) - (assignedCountByTeacher.get(b.id) || 0);
      });

      const chosen = sorted[0];
      subjectAssignments.push({ sub, teacher: chosen });
      assignedCountByTeacher.set(chosen.id, (assignedCountByTeacher.get(chosen.id) || 0) + 1);
      if (!addedClassesByTeacher.has(chosen.id)) addedClassesByTeacher.set(chosen.id, new Set());
      addedClassesByTeacher.get(chosen.id)!.add(sub.classId);
    }

    if (subjectAssignments.length === 0) {
      pushToast('info', 'No unassigned subjects match your teachers’ Subject specialties yet.');
      return;
    }

    setAutoAssigningSubjects(true);
    try {
      const now = serverTimestamp();
      const CHUNK = 300;
      for (let i = 0; i < subjectAssignments.length; i += CHUNK) {
        const batch = writeBatch(db);
        subjectAssignments.slice(i, i + CHUNK).forEach(({ sub, teacher }) => {
          batch.update(doc(db, 'subjects', sub.id), {
            teacherId: teacher.id,
            teacherName: teacher.name,
            updatedAt: now,
          });
        });
        await batch.commit();
      }

      const teacherEntries = Array.from(addedClassesByTeacher.entries());
      for (let i = 0; i < teacherEntries.length; i += CHUNK) {
        const tBatch = writeBatch(db);
        teacherEntries.slice(i, i + CHUNK).forEach(([tchId, classIdsSet]) => {
          const teacher = teachers.find((t) => t.id === tchId);
          if (!teacher) return;
          const nextAssigned = Array.from(new Set([...(teacher.assignedClassIds || []), ...classIdsSet]));
          tBatch.update(doc(db, 'teachers', teacher.id), {
            assignedClassIds: nextAssigned,
            updatedAt: now,
          });
          if (teacher.userId) {
            tBatch.update(doc(db, 'users', teacher.userId), {
              assignedClassIds: nextAssigned,
              updatedAt: now,
            });
          }
        });
        await tBatch.commit();
      }

      pushToast(
        'success',
        `Auto-assigned ${subjectAssignments.length} class subject slot${
          subjectAssignments.length === 1 ? '' : 's'
        } based on Teachers' Subjects.`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to auto-assign teachers.');
    } finally {
      setAutoAssigningSubjects(false);
    }
  };

  const syncTeacherForSubject = async (
    teacherId: string,
    classIdOrIds: string | string[],
    subjectName: string,
  ) => {
    if (!teacherId) return;
    const teacher = teachers.find((t) => t.id === teacherId);
    if (!teacher) return;
    const addIds = Array.isArray(classIdOrIds) ? classIdOrIds : [classIdOrIds];
    const nextAssigned = Array.from(new Set([...(teacher.assignedClassIds || []), ...addIds])).filter(Boolean);
    const nextSubjects = deduplicateSubjectNames([...(teacher.subjects || []), subjectName]).slice(0, 20);
    await updateDoc(doc(db, 'teachers', teacher.id), {
      assignedClassIds: nextAssigned,
      subjects: nextSubjects,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
    if (teacher.userId) {
      await updateDoc(doc(db, 'users', teacher.userId), {
        assignedClassIds: nextAssigned,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  };

  const openNewClass = () => {
    setEditingClass(null);
    setClassForm({
      gradeLevel: gradeFilter !== 'all' ? gradeFilter : 'Class 1',
      section: 'A',
      code: deriveClassSectionCode(gradeFilter !== 'all' ? gradeFilter : 'Class 1', 'A'),
      classTeacherId: '',
      roomId: '',
      customRoomName: '',
      applySubjectsToAllSections: false,
    });
    setClassSubjectDrafts([]);
    setClassModal(true);
  };

  const openEditClass = (cls: SchoolClass) => {
    setEditingClass(cls);
    const existingRoom = rooms.find((r) => r.id === cls.roomId);
    setClassForm({
      gradeLevel: cls.gradeLevel,
      section: cls.section,
      code: cls.code,
      classTeacherId: cls.classTeacherId || '',
      roomId: existingRoom ? existingRoom.id : cls.roomName ? '__custom__' : '',
      customRoomName: existingRoom ? '' : cls.roomName || '',
      applySubjectsToAllSections: false,
    });
    setClassSubjectDrafts(
      subjects
        .filter((s) => s.classId === cls.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
          teacherId: s.teacherId || '',
        })),
    );
    setClassModal(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setSavingClass(true);
    try {
      const normalizedGrade = normalizeGradeLevel(classForm.gradeLevel) || classForm.gradeLevel.trim();
      const cleanSection = classForm.section.trim().toUpperCase();
      const cleanCode = (classForm.code.trim() || deriveClassSectionCode(normalizedGrade, cleanSection)).toUpperCase();
      const teacher = teachers.find((t) => t.id === classForm.classTeacherId);

      // Resolve existing room or create/link custom room name
      let resolvedRoomId = '';
      let resolvedRoomName = '';
      if (classForm.roomId === '__custom__') {
        const customName = classForm.customRoomName.trim().slice(0, 80);
        if (customName) {
          const matchedRoom = rooms.find((r) => r.name.toLowerCase() === customName.toLowerCase());
          if (matchedRoom) {
            resolvedRoomId = matchedRoom.id;
            resolvedRoomName = matchedRoom.name;
          } else {
            const newRoomId = generateId('rm');
            await setDoc(doc(db, 'rooms', newRoomId), {
              id: newRoomId,
              schoolId,
              roomNumber: customName.replace(/[^A-Za-z0-9-]/g, '').slice(0, 24) || `RM-${rooms.length + 1}`,
              name: customName,
              building: 'Main Block',
              capacity: 40,
              roomType: 'classroom',
              available: true,
              status: 'active',
              createdBy: actor.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            resolvedRoomId = newRoomId;
            resolvedRoomName = customName;
          }
        }
      } else if (classForm.roomId) {
        const room = rooms.find((r) => r.id === classForm.roomId);
        resolvedRoomId = room?.id || '';
        resolvedRoomName = room?.name || '';
      }

      const className = `${normalizedGrade} - Section ${cleanSection}`;
      let savedClassId = editingClass?.id || '';

      if (editingClass) {
        await updateDoc(doc(db, 'classes', editingClass.id), {
          name: className,
          gradeLevel: normalizedGrade,
          section: cleanSection,
          code: cleanCode,
          classTeacherId: teacher?.id || '',
          classTeacherName: teacher?.name || '',
          roomId: resolvedRoomId,
          roomName: resolvedRoomName,
          updatedAt: serverTimestamp(),
        });
        if (teacher) {
          const nextAssigned = Array.from(new Set([...(teacher.assignedClassIds || []), editingClass.id]));
          await updateDoc(doc(db, 'teachers', teacher.id), {
            classTeacherOfClassId: editingClass.id,
            assignedClassIds: nextAssigned,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
          if (teacher.userId) {
            await updateDoc(doc(db, 'users', teacher.userId), {
              assignedClassIds: nextAssigned,
              updatedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        }
        await propagateClassUpdate({
          schoolId,
          schoolCode,
          previousClass: editingClass,
          nextClass: {
            name: className,
            gradeLevel: normalizedGrade,
            section: cleanSection,
            code: cleanCode,
            classTeacherId: teacher?.id || '',
            classTeacherName: teacher?.name || '',
            roomId: resolvedRoomId,
            roomName: resolvedRoomName,
          },
          allClasses: classes,
          allTeachers: teachers,
        }).catch(() => undefined);
      } else {
        const dup = classes.find((c) => c.code.toUpperCase() === cleanCode && c.academicYear === academicYear);
        if (dup) {
          pushToast('error', `Duplicate class code "${cleanCode}" already exists in ${academicYear}.`);
          setSavingClass(false);
          return;
        }
        savedClassId = generateId('cls');
        await setDoc(doc(db, 'classes', savedClassId), {
          id: savedClassId,
          schoolId,
          name: className,
          gradeLevel: normalizedGrade,
          section: cleanSection,
          code: cleanCode,
          academicYear,
          capacity: 500,
          classTeacherId: teacher?.id || '',
          classTeacherName: teacher?.name || '',
          roomId: resolvedRoomId,
          roomName: resolvedRoomName,
          status: 'active',
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (teacher) {
          const nextAssigned = Array.from(new Set([...(teacher.assignedClassIds || []), savedClassId]));
          await updateDoc(doc(db, 'teachers', teacher.id), {
            classTeacherOfClassId: savedClassId,
            assignedClassIds: nextAssigned,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }
        if (schoolCode) {
          const mergedSlots = sortClassesInOrder([
            ...classes.map((c) => ({
              classId: c.id,
              classCode: c.code,
              className: c.name,
              gradeLevel: c.gradeLevel,
              section: c.section,
            })),
            {
              classId: savedClassId,
              classCode: cleanCode,
              className,
              gradeLevel: normalizedGrade,
              section: cleanSection,
            },
          ]).slice(0, 200);
          await updateDoc(doc(db, 'schoolCodes', schoolCode), {
            classSections: mergedSlots,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }
      }

      // Persist inline Subjects added/updated in this class modal
      const validDrafts = classSubjectDrafts.filter((d) => d.name.trim().length >= 2);
      const targetSectionsForNewSubjects = classForm.applySubjectsToAllSections
        ? classes.filter((c) => c.gradeLevel === normalizedGrade)
        : [];

      for (const draft of validDrafts) {
        const subName = getCanonicalSubjectDisplayName(draft.name).slice(0, 100);
        const subCode = (
          draft.code.trim() ||
          `${subName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB'}-${cleanCode}`
        )
          .toUpperCase()
          .slice(0, 24);
        const subTeacher = teachers.find((t) => t.id === draft.teacherId);

        if (draft.id) {
          const prevSub = subjects.find((s) => s.id === draft.id);
          await updateDoc(doc(db, 'subjects', draft.id), {
            name: subName,
            code: subCode,
            className,
            teacherId: subTeacher?.id || '',
            teacherName: subTeacher?.name || '',
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
          if (subTeacher) {
            await syncTeacherForSubject(subTeacher.id, savedClassId, subName);
          }
          if (prevSub) {
            await propagateSubjectUpdate({
              schoolId,
              previousSubject: prevSub,
              nextSubject: {
                name: subName,
                classId: savedClassId,
                className,
                teacherId: subTeacher?.id || '',
                teacherName: subTeacher?.name || '',
              },
              allSubjects: subjects,
              allTeachers: teachers,
            }).catch(() => undefined);
          }
        } else {
          const sectionsToCreate =
            targetSectionsForNewSubjects.length > 0
              ? Array.from(
                  new Map([
                    ...targetSectionsForNewSubjects.map((c) => [c.id, c] as const),
                    [savedClassId, { id: savedClassId, name: className, code: cleanCode } as SchoolClass] as const,
                  ]).values(),
                )
              : [{ id: savedClassId, name: className, code: cleanCode } as SchoolClass];

          const createdSectionIdsForTeacher: string[] = [];
          const subKey = getStrictSubjectKey(subName);
          for (const secCls of sectionsToCreate) {
            const existsInSec = subjects.some(
              (s) =>
                s.status !== 'archived' &&
                s.classId === secCls.id &&
                getStrictSubjectKey(s.name) === subKey,
            );
            if (existsInSec) continue;
            const newSubId = generateId('sub');
            const secSubCode = (
              draft.code.trim()
                ? `${draft.code.trim().toUpperCase()}${sectionsToCreate.length > 1 ? `-${secCls.code}` : ''}`
                : `${subName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB'}-${secCls.code}`
            ).slice(0, 24);
            const assignedTeacher = subTeacher;
            await setDoc(doc(db, 'subjects', newSubId), {
              id: newSubId,
              schoolId,
              name: subName,
              code: secSubCode,
              classId: secCls.id,
              className: secCls.name,
              teacherId: assignedTeacher?.id || '',
              teacherName: assignedTeacher?.name || '',
              status: 'active',
              createdBy: actor.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            if (assignedTeacher) {
              createdSectionIdsForTeacher.push(secCls.id);
            }
          }
          if (subTeacher && createdSectionIdsForTeacher.length > 0) {
            await syncTeacherForSubject(subTeacher.id, createdSectionIdsForTeacher, subName);
          }
        }
      }

      pushToast(
        'success',
        editingClass ? `Updated ${className}.` : `Created ${className} (${cleanCode}).`,
      );
      setClassModal(false);
      setEditingClass(null);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save class.');
    } finally {
      setSavingClass(false);
    }
  };

  const openNewSubjectModal = (defaultClassId?: string) => {
    setEditingSubject(null);
    const initialClassId = defaultClassId || filteredClasses[0]?.id || orderedClasses[0]?.id || '';
    setSubForm({
      name: '',
      code: '',
      classId: initialClassId,
      classIds: initialClassId ? [initialClassId] : [],
      teacherId: '',
    });
    setSubModal(true);
  };

  const openEditSubjectModal = (sub: Subject) => {
    setEditingSubject(sub);
    setSubForm({
      name: sub.name,
      code: sub.code,
      classId: sub.classId,
      classIds: [sub.classId],
      teacherId: sub.teacherId || '',
    });
    setSubModal(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    const cleanName = getCanonicalSubjectDisplayName(subForm.name).slice(0, 100);
    if (!cleanName) return;

    if (editingSubject) {
      const cls = classes.find((c) => c.id === subForm.classId);
      if (!cls) return;
      setSavingSub(true);
      try {
        const teacher = teachers.find((t) => t.id === subForm.teacherId);
        const cleanCode = (
          subForm.code.trim() ||
          `${cleanName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB'}-${cls.code}`
        )
          .toUpperCase()
          .slice(0, 24);
        await updateDoc(doc(db, 'subjects', editingSubject.id), {
          name: cleanName,
          code: cleanCode,
          classId: cls.id,
          className: cls.name,
          teacherId: teacher?.id || '',
          teacherName: teacher?.name || '',
          updatedAt: serverTimestamp(),
        });
        if (teacher) {
          await syncTeacherForSubject(teacher.id, cls.id, cleanName);
        }
        await propagateSubjectUpdate({
          schoolId,
          previousSubject: editingSubject,
          nextSubject: {
            name: cleanName,
            classId: cls.id,
            className: cls.name,
            teacherId: teacher?.id || '',
            teacherName: teacher?.name || '',
          },
          allSubjects: subjects,
          allTeachers: teachers,
        }).catch(() => undefined);
        pushToast('success', `Updated subject ${cleanName} across all portals.`);
        setSubModal(false);
        setEditingSubject(null);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'subjects');
      } finally {
        setSavingSub(false);
      }
      return;
    }

    const pickedIds = subForm.classIds.length > 0 ? subForm.classIds : subForm.classId ? [subForm.classId] : [];
    const targetClasses = orderedClasses.filter((c) => pickedIds.includes(c.id));
    if (targetClasses.length === 0) {
      pushToast('error', 'Select at least one Class & Section.');
      return;
    }

    setSavingSub(true);
    try {
      const teacher = teachers.find((t) => t.id === subForm.teacherId);
      let created = 0;
      let updatedExisting = 0;
      const affectedClassIdsForTeacher: string[] = [];
      const cleanNameKey = getStrictSubjectKey(cleanName);

      for (const targetCls of targetClasses) {
        const existingSub = subjects.find(
          (s) =>
            s.status !== 'archived' &&
            s.classId === targetCls.id &&
            getStrictSubjectKey(s.name) === cleanNameKey,
        );
        if (existingSub) {
          if (
            (teacher && existingSub.teacherId !== teacher.id) ||
            existingSub.name !== cleanName
          ) {
            await updateDoc(doc(db, 'subjects', existingSub.id), {
              name: cleanName,
              teacherId: teacher ? teacher.id : existingSub.teacherId || '',
              teacherName: teacher ? teacher.name : existingSub.teacherName || '',
              updatedAt: serverTimestamp(),
            });
            if (teacher) affectedClassIdsForTeacher.push(targetCls.id);
            updatedExisting += 1;
          }
          continue;
        }
        const id = generateId('sub');
        const baseCode = (
          subForm.code.trim() ||
          cleanName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() ||
          'SUB'
        ).toUpperCase();
        const codeForSec = `${baseCode}-${targetCls.code}`.slice(0, 24);
        await setDoc(doc(db, 'subjects', id), {
          id,
          schoolId,
          name: cleanName,
          code: codeForSec,
          classId: targetCls.id,
          className: targetCls.name,
          teacherId: teacher?.id || '',
          teacherName: teacher?.name || '',
          status: 'active',
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (teacher) {
          affectedClassIdsForTeacher.push(targetCls.id);
        }
        created += 1;
      }

      if (teacher && affectedClassIdsForTeacher.length > 0) {
        await syncTeacherForSubject(teacher.id, affectedClassIdsForTeacher, cleanName);
      }

      const totalTouched = created + updatedExisting;
      pushToast(
        'success',
        totalTouched > 1
          ? `Assigned ${cleanName}${teacher ? ` (${teacher.name})` : ''} across ${totalTouched} classes.`
          : totalTouched === 1
            ? `Saved ${cleanName} for ${targetClasses[0].name}.`
            : `${cleanName} is already configured in the selected classes.`,
      );
      setSubModal(false);
      setEditingSubject(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'subjects');
    } finally {
      setSavingSub(false);
    }
  };

  const handleQuickAssignSubjectTeacher = async (sub: Subject, nextTeacherId: string) => {
    if (!canWrite) return;
    const teacher = teachers.find((t) => t.id === nextTeacherId);
    try {
      await updateDoc(doc(db, 'subjects', sub.id), {
        teacherId: teacher?.id || '',
        teacherName: teacher?.name || '',
        updatedAt: serverTimestamp(),
      });
      if (teacher) {
        await syncTeacherForSubject(teacher.id, sub.classId, sub.name);
      }
      await propagateSubjectUpdate({
        schoolId,
        previousSubject: sub,
        nextSubject: {
          name: sub.name,
          classId: sub.classId,
          className: sub.className || classes.find((c) => c.id === sub.classId)?.name || '',
          teacherId: teacher?.id || '',
          teacherName: teacher?.name || '',
        },
        allSubjects: subjects,
        allTeachers: teachers,
      }).catch(() => undefined);
      pushToast(
        'success',
        teacher
          ? `Assigned ${teacher.name} as ${sub.name} Teacher.`
          : `Unassigned teacher from ${sub.name}.`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update subject teacher.');
    }
  };

  const handleQuickAssignClassTeacher = async (cls: SchoolClass, nextTeacherId: string) => {
    if (!canWrite) return;
    const prevTeacher = teachers.find((t) => t.id === cls.classTeacherId);
    const nextTeacher = teachers.find((t) => t.id === nextTeacherId);
    try {
      await updateDoc(doc(db, 'classes', cls.id), {
        classTeacherId: nextTeacher?.id || '',
        classTeacherName: nextTeacher?.name || '',
        updatedAt: serverTimestamp(),
      });
      if (prevTeacher && prevTeacher.id !== nextTeacher?.id && prevTeacher.classTeacherOfClassId === cls.id) {
        await updateDoc(doc(db, 'teachers', prevTeacher.id), {
          classTeacherOfClassId: '',
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      if (nextTeacher) {
        const nextAssigned = Array.from(new Set([...(nextTeacher.assignedClassIds || []), cls.id]));
        await updateDoc(doc(db, 'teachers', nextTeacher.id), {
          classTeacherOfClassId: cls.id,
          assignedClassIds: nextAssigned,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
        if (nextTeacher.userId) {
          await updateDoc(doc(db, 'users', nextTeacher.userId), {
            assignedClassIds: nextAssigned,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
        }
      }
      await propagateClassUpdate({
        schoolId,
        schoolCode,
        previousClass: cls,
        nextClass: {
          name: cls.name,
          gradeLevel: cls.gradeLevel,
          section: cls.section,
          code: cls.code,
          classTeacherId: nextTeacher?.id || '',
          classTeacherName: nextTeacher?.name || '',
          roomId: cls.roomId || '',
          roomName: cls.roomName || '',
        },
        allClasses: classes,
        allTeachers: teachers,
      }).catch(() => undefined);
      pushToast(
        'success',
        nextTeacher
          ? `Assigned ${nextTeacher.name} as Class Teacher of ${cls.name}.`
          : `Cleared Class Teacher for ${cls.name}.`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update class teacher.');
    }
  };

  const handleQuickAssignClassRoom = async (cls: SchoolClass, nextRoomId: string) => {
    if (!canWrite) return;
    const room = rooms.find((r) => r.id === nextRoomId);
    try {
      await updateDoc(doc(db, 'classes', cls.id), {
        roomId: room?.id || '',
        roomName: room?.name || '',
        updatedAt: serverTimestamp(),
      });
      await propagateClassUpdate({
        schoolId,
        schoolCode,
        previousClass: cls,
        nextClass: {
          name: cls.name,
          gradeLevel: cls.gradeLevel,
          section: cls.section,
          code: cls.code,
          classTeacherId: cls.classTeacherId || '',
          classTeacherName: cls.classTeacherName || '',
          roomId: room?.id || '',
          roomName: room?.name || '',
        },
        allClasses: classes,
        allTeachers: teachers,
      }).catch(() => undefined);
      pushToast('success', room ? `Assigned ${room.name} to ${cls.name}.` : `Cleared room assignment for ${cls.name}.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update room.');
    }
  };

  const handleQuickAddSubjectInDetail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || !detailClass) return;
    const cleanName = quickSubName.trim().slice(0, 100);
    if (cleanName.length < 2) {
      pushToast('error', 'Enter a subject name (at least 2 characters).');
      return;
    }
    const exists = detailClassSubjects.some((s) => s.name.trim().toLowerCase() === cleanName.toLowerCase());
    if (exists) {
      pushToast('error', `"${cleanName}" is already assigned to ${detailClass.name}.`);
      return;
    }
    setAddingQuickSub(true);
    try {
      const id = generateId('sub');
      const teacher = teachers.find((t) => t.id === quickSubTeacherId);
      const cleanCode = (
        quickSubCode.trim() ||
        `${cleanName.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB'}-${detailClass.code}`
      )
        .toUpperCase()
        .slice(0, 24);
      await setDoc(doc(db, 'subjects', id), {
        id,
        schoolId,
        name: cleanName,
        code: cleanCode,
        classId: detailClass.id,
        className: detailClass.name,
        teacherId: teacher?.id || '',
        teacherName: teacher?.name || '',
        status: 'active',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (teacher) {
        await syncTeacherForSubject(teacher.id, detailClass.id, cleanName);
      }
      setQuickSubName('');
      setQuickSubCode('');
      setQuickSubTeacherId('');
      setQuickSubTeacherTouched(false);
      pushToast(
        'success',
        teacher
          ? `Added ${cleanName} (${teacher.name}) to ${detailClass.name}.`
          : `Added ${cleanName} to ${detailClass.name}.`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    } finally {
      setAddingQuickSub(false);
    }
  };

  const handleDeleteSubjectFromDetail = async (sub: Subject) => {
    if (!canWrite) return;
    try {
      await deleteDoc(doc(db, 'subjects', sub.id));
      pushToast('success', `Removed ${sub.name} from ${sub.className || 'class'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${sub.id}`);
    }
  };

  const handleCopyStudentFourCodes = (st: StudentProfile) => {
    const pack = buildStudentFourCodePack({
      schoolCode,
      schoolName: schoolName || 'School',
      student: st,
      classes,
      teachers,
    });
    navigator.clipboard?.writeText(formatStudentFourCodeMessage(pack));
    setCopiedKey(`cls-four-${st.id}`);
    pushToast('success', `Copied all 4 login codes for ${st.name}.`);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadCodes = (format: 'excel' | 'pdf' | 'csv', cls: SchoolClass) => {
    const params = {
      cls,
      students,
      teachers,
      schoolCode,
      schoolName: schoolName || 'SJ Academia One',
    };
    const count =
      format === 'excel'
        ? downloadStudentCodesExcel(params)
        : format === 'pdf'
          ? downloadStudentCodesPdf(params)
          : downloadStudentCodesCsv(params);
    pushToast(
      'success',
      format === 'pdf'
        ? `Prepared PDF print sheet for ${cls.name} (${count} student${count === 1 ? '' : 's'}).`
        : `Downloaded ${format.toUpperCase()} student codes for ${cls.name} (${count} student${count === 1 ? '' : 's'}).`,
    );
  };

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold font-display text-slate-900">Classes &amp; Sections</h2>
            <p className="text-xs text-slate-500">
              Filter by Class and Section, click any class card to view assigned teachers, students, and download login codes ({academicYear}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenExcelImport && (
              <Button variant="secondary" size="sm" onClick={onOpenExcelImport} disabled={!canWrite}>
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Import Excel
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={openNewClass} disabled={!canWrite}>
              <Plus className="w-4 h-4" />
              Add Class / Section
            </Button>
          </div>
        </div>

        {/* Grade & Section Filter / Sort Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Filter by Class / Grade
              </label>
              <select
                value={gradeFilter}
                onChange={(e) => {
                  setGradeFilter(e.target.value);
                  setSectionFilter('all');
                }}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600 min-w-[180px]"
              >
                <option value="all">All Classes ({orderedClasses.length} sections)</option>
                {gradeGroups.map((grp) => (
                  <option key={grp.gradeLevel} value={grp.gradeLevel}>
                    {grp.gradeLevel} ({grp.sections.length} section{grp.sections.length === 1 ? '' : 's'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Filter by Section
              </label>
              <select
                value={sectionFilter}
                disabled={gradeFilter === 'all'}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600 min-w-[180px] disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="all">
                  {gradeFilter === 'all'
                    ? 'Select a Class first'
                    : `All Sections in ${gradeFilter} (${sectionsForSelectedGrade.length})`}
                </option>
                {sectionsForSelectedGrade.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    Section {sec.section} ({sec.code})
                  </option>
                ))}
              </select>
            </div>

            {(gradeFilter !== 'all' || sectionFilter !== 'all') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setGradeFilter('all');
                  setSectionFilter('all');
                }}
              >
                Reset Filter
              </Button>
            )}
          </div>

          <p className="text-xs text-slate-500 tabular-nums">
            Showing <strong className="text-slate-900">{filteredClasses.length}</strong> of {orderedClasses.length}{' '}
            section{orderedClasses.length === 1 ? '' : 's'}
          </p>
        </div>

        {filteredClasses.length === 0 ? (
          <EmptyState
            title="No classes match this filter"
            description="Adjust the Class or Section dropdown above, or create a new Class & Section."
            actionLabel="Add Class / Section"
            onAction={openNewClass}
          />
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredClasses.map((c) => {
              const enrolled = students.filter((s) => s.classId === c.id && s.status !== 'withdrawn').length;
              const classSubjects = subjects.filter((s) => s.classId === c.id);
              const assignedSubjectTeachers = classSubjects.filter((s) => Boolean(s.teacherName));
              return (
                <div
                  key={c.id}
                  onClick={() => setDetailClassId(c.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDetailClassId(c.id);
                    }
                  }}
                  className="bg-white border border-slate-200 hover:border-teal-400 hover:shadow-sm transition-all rounded-xl p-5 flex flex-col justify-between gap-3 cursor-pointer text-left"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-teal-700">{c.code}</span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {enrolled} student{enrolled === 1 ? '' : 's'} · Unlimited
                      </span>
                    </div>
                    <h3 className="text-base font-bold font-display text-slate-900 mt-1">{c.name}</h3>
                    <p className="text-xs text-slate-700 mt-1.5">
                      Class Teacher:{' '}
                      <strong className="font-semibold text-[#0B1128]">{c.classTeacherName || 'Unassigned'}</strong>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">Room: {c.roomName || 'Unassigned'}</p>

                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-600">
                        Subjects ({classSubjects.length})
                      </p>
                      {classSubjects.length === 0 ? (
                        <p className="text-xs text-slate-400">No subjects added yet</p>
                      ) : (
                        <div className="space-y-0.5">
                          {assignedSubjectTeachers.slice(0, 3).map((s) => (
                            <p key={s.id} className="text-xs text-slate-600 truncate">
                              <span className="font-medium text-slate-800">{s.name} Teacher:</span> {s.teacherName}
                            </p>
                          ))}
                          {assignedSubjectTeachers.length === 0 && (
                            <p className="text-xs text-slate-500 truncate">
                              {classSubjects.map((s) => s.name).join(', ')}
                            </p>
                          )}
                          {classSubjects.length > 3 && (
                            <p className="text-[11px] text-teal-700 font-medium">
                              +{classSubjects.length - 3} more subject{classSubjects.length - 3 === 1 ? '' : 's'}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700">
                      <Users className="w-3.5 h-3.5" /> View Faculty &amp; Codes
                    </span>
                    {canWrite && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditClass(c);
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Subjects Table */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold font-display text-slate-900">Subjects &amp; Faculty Allocation</h2>
            <p className="text-xs text-slate-500">
              Define subjects per class and assign subject teachers filtered strictly by each teacher&apos;s Subject specialty.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unassignedMatchableSubjectsCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                loading={autoAssigningSubjects}
                disabled={!canWrite || autoAssigningSubjects}
                onClick={handleAutoAssignSubjectsByTeacher}
              >
                <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                Auto-Assign by Subject ({unassignedMatchableSubjectsCount})
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={!canWrite || orderedClasses.length === 0}
              onClick={() => openNewSubjectModal()}
            >
              <Plus className="w-4 h-4" />
              Add Subject
            </Button>
          </div>
        </div>

        {filteredSubjects.length === 0 ? (
          <EmptyState
            title="No subjects configured for this selection"
            description="Add subjects to your classes so you can assign subject teachers cleanly."
            actionLabel="Add Subject"
            onAction={() => openNewSubjectModal()}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-4 font-semibold">Code</th>
                  <th className="py-3 px-4 font-semibold">Subject</th>
                  <th className="py-3 px-4 font-semibold">Class &amp; Section</th>
                  <th className="py-3 px-4 font-semibold">Assigned Subject Teacher</th>
                  {canWrite && <th className="py-3 px-4 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubjects.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{s.code}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">{s.className}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {canWrite ? (
                        <select
                          value={s.teacherId || ''}
                          onChange={(e) => handleQuickAssignSubjectTeacher(s, e.target.value)}
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-600"
                        >
                          {renderSubjectTeacherOptions(s.name, s.code, s.teacherId || '', 'Unassigned')}
                        </select>
                      ) : (
                        <span>{s.teacherName || 'Unassigned'}</span>
                      )}
                    </td>
                    {canWrite && (
                      <td className="py-3 px-4 text-right">
                        <Button variant="ghost" size="sm" onClick={() => openEditSubjectModal(s)}>
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Class Detail Modal: Assign Class Teacher, Room, Subject Teachers, Add/Remove Subjects & Download Codes */}
      <Modal
        open={Boolean(detailClass)}
        onClose={() => {
          setDetailClassId(null);
          setQuickSubTeacherTouched(false);
        }}
        title={detailClass ? `${detailClass.name} (${detailClass.code})` : 'Class Details'}
        subtitle={
          detailClass
            ? `Assign class teacher, room, subjects, and subject teachers directly · AY ${detailClass.academicYear}`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {detailClass && (
          <div className="space-y-6">
            {/* Assigned Faculty & Room Controls */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-teal-600 dark:text-blue-400" />
                  Teachers, Subjects &amp; Room for {detailClass.name}
                </h3>
                {canWrite && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const target = detailClass;
                      setDetailClassId(null);
                      openEditClass(target);
                    }}
                  >
                    <Pencil className="w-3.5 h-3.5" /> Full Class Editor
                  </Button>
                )}
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Interactive Class Teacher Card */}
                <div className="p-3.5 rounded-xl bg-[#0B1128] text-white space-y-2 border border-indigo-950">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-teal-300 uppercase tracking-wider">Class Teacher</p>
                    {detailClassTeacher && (
                      <span className="text-[10px] font-mono text-blue-200">
                        {detailClassTeacher.accessCode || detailClassTeacher.staffId}
                      </span>
                    )}
                  </div>
                  {canWrite ? (
                    <select
                      value={detailClass.classTeacherId || ''}
                      onChange={(e) => handleQuickAssignClassTeacher(detailClass, e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white bg-white dark:bg-slate-800 border border-blue-400/50 rounded-lg focus:outline-none focus:border-blue-300"
                    >
                      <option value="">Unassigned</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.accessCode || t.staffId})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-sm font-bold">
                      {detailClass.classTeacherName || detailClassTeacher?.name || 'Unassigned'}
                    </p>
                  )}
                  <div className="pt-1 border-t border-blue-800/80 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-blue-200">Room:</span>
                    {canWrite ? (
                      <select
                        value={detailClass.roomId || ''}
                        onChange={(e) => handleQuickAssignClassRoom(detailClass, e.target.value)}
                        className="px-2 py-1 text-[11px] font-medium text-slate-900 dark:text-white bg-white dark:bg-slate-800 rounded border border-blue-400/40 max-w-[160px]"
                      >
                        <option value="">No room</option>
                        {rooms
                          .filter((r) => r.roomType === 'classroom' || r.id === detailClass.roomId)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} ({r.roomNumber})
                            </option>
                          ))}
                      </select>
                    ) : (
                      <span className="text-[11px] font-medium text-white">{detailClass.roomName || 'Unassigned'}</span>
                    )}
                  </div>
                </div>

                {/* Subject Teacher Cards (Assign Teacher or Remove Subject Inline) */}
                {detailClassSubjects.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-teal-800 dark:text-blue-300 uppercase tracking-wider truncate">
                        {sub.name} Teacher
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="font-mono text-[10px] text-slate-400">{sub.code}</span>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSubjectFromDetail(sub)}
                            title={`Remove ${sub.name} from ${detailClass.name}`}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {canWrite ? (
                      <select
                        value={sub.teacherId || ''}
                        onChange={(e) => handleQuickAssignSubjectTeacher(sub, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-teal-600"
                      >
                        {renderSubjectTeacherOptions(sub.name, sub.code, sub.teacherId || '', 'Unassigned')}
                      </select>
                    ) : (
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{sub.teacherName || 'Unassigned'}</p>
                    )}
                  </div>
                ))}
              </div>

              {/* Inline Add Subject & Assign Teacher Form right inside Class Detail Modal */}
              {canWrite && (
                <form
                  onSubmit={handleQuickAddSubjectInDetail}
                  className="p-3.5 rounded-xl bg-blue-50/60 dark:bg-slate-800/90 border border-blue-200/80 dark:border-slate-700 space-y-2.5"
                >
                  <p className="text-xs font-semibold text-[#0B1128] dark:text-blue-300 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    Add Subject &amp; Assign Teacher for {detailClass.name}
                  </p>
                  <div className="grid sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={quickSubName}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setQuickSubName(nextName);
                        if (!quickSubTeacherTouched) {
                          setQuickSubTeacherId(
                            pickBestTeacherForSubject(nextName, quickSubCode, detailClass.id),
                          );
                        }
                      }}
                      placeholder="Subject name (e.g., Mathematics)"
                      className="sm:col-span-4 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                    <input
                      type="text"
                      value={quickSubCode}
                      onChange={(e) => setQuickSubCode(e.target.value.toUpperCase().slice(0, 24))}
                      placeholder="Code (auto)"
                      className="sm:col-span-2 px-3 py-1.5 text-xs font-mono uppercase bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                    <select
                      value={quickSubTeacherId}
                      onChange={(e) => {
                        setQuickSubTeacherId(e.target.value);
                        setQuickSubTeacherTouched(true);
                      }}
                      className="sm:col-span-4 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-600"
                    >
                      {renderSubjectTeacherOptions(
                        quickSubName,
                        quickSubCode,
                        quickSubTeacherId,
                        'Assign Teacher (Optional)',
                      )}
                    </select>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={addingQuickSub}
                      className="sm:col-span-2"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </Button>
                  </div>
                </form>
              )}
            </div>

            {/* Students & Student Access Codes inside Class + Excel/PDF/CSV Download */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold font-display text-slate-900 dark:text-white">
                    Students &amp; Login Codes ({detailClassStudents.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    School Code <strong className="font-mono text-slate-800 dark:text-slate-200">{schoolCode}</strong> · Class Code{' '}
                    <strong className="font-mono text-slate-800 dark:text-slate-200">{detailClass.code}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={detailClassStudents.length === 0}
                    onClick={() => handleDownloadCodes('excel', detailClass)}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    Excel (.xlsx)
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={detailClassStudents.length === 0}
                    onClick={() => handleDownloadCodes('pdf', detailClass)}
                  >
                    <FileText className="w-3.5 h-3.5 text-red-600" />
                    PDF
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={detailClassStudents.length === 0}
                    onClick={() => handleDownloadCodes('csv', detailClass)}
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </Button>
                </div>
              </div>

              {detailClassStudents.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  No students enrolled in {detailClass.name} yet.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Roll</th>
                        <th className="py-2.5 px-3 font-semibold">Student Name</th>
                        <th className="py-2.5 px-3 font-semibold">Admission No.</th>
                        <th className="py-2.5 px-3 font-semibold">Student Code</th>
                        <th className="py-2.5 px-3 font-semibold">Status</th>
                        <th className="py-2.5 px-3 font-semibold text-right">4 Codes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {detailClassStudents.map((st) => (
                        <tr key={st.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600">#{st.rollNumber}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{st.name}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">{st.admissionNumber}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#0B1128]">
                            {st.accessCode || <span className="text-amber-700 font-sans font-medium">Unassigned</span>}
                          </td>
                          <td className="py-2.5 px-3"><StatusText status={st.status} /></td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyStudentFourCodes(st)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 font-semibold hover:bg-teal-100 cursor-pointer"
                              >
                                {copiedKey === `cls-four-${st.id}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" /> Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" /> Copy
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFourCodesPack(
                                    buildStudentFourCodePack({
                                      schoolCode,
                                      schoolName: schoolName || 'School',
                                      student: st,
                                      classes,
                                      teachers,
                                    }),
                                  )
                                }
                                className="p-1 text-slate-400 hover:text-[#0B1128] cursor-pointer"
                                title="View all 4 login codes"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <StudentFourCodesModal pack={fourCodesPack} onClose={() => setFourCodesPack(null)} />

      {/* Create / Edit Class Modal (with Editable Room & Subjects Management) */}
      <Modal
        open={classModal}
        onClose={() => { setClassModal(false); setEditingClass(null); }}
        title={editingClass ? `Edit ${editingClass.name}` : 'Create Class & Section'}
        subtitle="Configure homeroom, class teacher, and subjects taught in this class."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveClass} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class / Grade *</label>
              <input
                type="text"
                required
                value={classForm.gradeLevel}
                onChange={(e) => {
                  const grade = e.target.value;
                  setClassForm((prev) => ({
                    ...prev,
                    gradeLevel: grade,
                    code: editingClass ? prev.code : deriveClassSectionCode(grade, prev.section),
                  }));
                }}
                placeholder="Class 1"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Section *</label>
              <input
                type="text"
                required
                value={classForm.section}
                onChange={(e) => {
                  const sec = e.target.value.toUpperCase();
                  setClassForm((prev) => ({
                    ...prev,
                    section: sec,
                    code: editingClass ? prev.code : deriveClassSectionCode(prev.gradeLevel, sec),
                  }));
                }}
                placeholder="A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Code *</label>
              <input
                type="text"
                required
                value={classForm.code}
                onChange={(e) => setClassForm({ ...classForm, code: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Classroom (Homeroom)</label>
              <select
                value={classForm.roomId}
                onChange={(e) => setClassForm({ ...classForm, roomId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="">Unassigned</option>
                {rooms
                  .filter((r) => r.roomType === 'classroom' || r.id === classForm.roomId)
                  .map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.capacity} seats)</option>
                  ))}
                <option value="__custom__">+ Enter / Create Classroom…</option>
              </select>
              {classForm.roomId === '__custom__' && (
                <input
                  type="text"
                  value={classForm.customRoomName}
                  onChange={(e) => setClassForm({ ...classForm, customRoomName: e.target.value })}
                  placeholder="Room 204 - East Wing"
                  className="mt-2 w-full px-3 py-2 text-xs border border-teal-300 dark:border-teal-700 rounded-lg bg-teal-50/30 dark:bg-teal-950/30 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
              <select
                value={classForm.classTeacherId}
                onChange={(e) => setClassForm({ ...classForm, classTeacherId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.accessCode || t.staffId})</option>
                ))}
              </select>
            </div>
          </div>

          {/* Inline Class Subjects & Subject Teachers Section */}
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-teal-600" />
                  Subjects in this Class ({classSubjectDrafts.length})
                </p>
                <p className="text-[11px] text-slate-500">
                  List subjects taught here so teachers can be assigned by Subject &amp; Class.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setClassSubjectDrafts((prev) => [...prev, { name: '', code: '', teacherId: '' }])
                }
              >
                <Plus className="w-3.5 h-3.5" /> Add Subject Row
              </Button>
            </div>

            {classSubjectDrafts.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {classSubjectDrafts.map((row, idx) => (
                  <div
                    key={row.id || `new-sub-${idx}`}
                    className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setClassSubjectDrafts((prev) =>
                          prev.map((r, i) => {
                            if (i !== idx) return r;
                            if (r.id) return { ...r, name: nextName };
                            const currentTeacher = teachers.find((t) => t.id === r.teacherId);
                            const stillMatches =
                              currentTeacher &&
                              doesTeacherMatchSubject(currentTeacher.subjects, nextName, r.code);
                            const nextTeacherId =
                              stillMatches
                                ? r.teacherId
                                : pickBestTeacherForSubject(nextName, r.code, editingClass?.id);
                            return { ...r, name: nextName, teacherId: nextTeacherId };
                          }),
                        );
                      }}
                      placeholder="Subject Name"
                      className="col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      value={row.code}
                      onChange={(e) =>
                        setClassSubjectDrafts((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, code: e.target.value.toUpperCase() } : r)),
                        )
                      }
                      placeholder="Code"
                      className="col-span-2 px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                    <select
                      value={row.teacherId}
                      onChange={(e) =>
                        setClassSubjectDrafts((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, teacherId: e.target.value } : r)),
                        )
                      }
                      className="col-span-4 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {renderSubjectTeacherOptions(row.name, row.code, row.teacherId, 'Teacher (Optional)')}
                    </select>
                    <div className="col-span-1 flex justify-end">
                      {!row.id && (
                        <button
                          type="button"
                          onClick={() => setClassSubjectDrafts((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="Remove subject row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {classSubjectDrafts.some((d) => !d.id && d.name.trim()) && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={classForm.applySubjectsToAllSections}
                  onChange={(e) =>
                    setClassForm({ ...classForm, applySubjectsToAllSections: e.target.checked })
                  }
                  className="rounded border-slate-300 text-teal-600"
                />
                Also add these new subjects to all sections of {normalizeGradeLevel(classForm.gradeLevel) || classForm.gradeLevel}
              </label>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => { setClassModal(false); setEditingClass(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={savingClass}>
              {savingClass ? 'Saving…' : editingClass ? 'Save Changes' : 'Create Class'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Subject Modal */}
      <Modal
        open={subModal}
        onClose={() => { setSubModal(false); setEditingSubject(null); }}
        title={editingSubject ? `Edit Subject — ${editingSubject.name}` : 'Add Subject & Assign Classes'}
        subtitle={editingSubject ? undefined : 'Pick a Subject and Teacher, then select the exact classes & sections (e.g., Class 9: A, B, C, D, F, G).'}
        maxWidth={editingSubject ? 'max-w-md' : 'max-w-lg'}
      >
        <form onSubmit={handleSaveSubject} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Name *</label>
              <input
                type="text"
                required
                value={subForm.name}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setSubForm((prev) => {
                    if (editingSubject) return { ...prev, name: nextName };
                    const curTeacher = teachers.find((t) => t.id === prev.teacherId);
                    const stillMatches =
                      curTeacher && doesTeacherMatchSubject(curTeacher.subjects, nextName, prev.code);
                    const nextTeacherId =
                      stillMatches
                        ? prev.teacherId
                        : pickBestTeacherForSubject(nextName, prev.code, prev.classIds[0] || prev.classId);
                    return { ...prev, name: nextName, teacherId: nextTeacherId };
                  });
                }}
                placeholder="Mathematics"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Code</label>
              <input type="text" value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value.toUpperCase() })} placeholder="MATH" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Subject Teacher</label>
            <select value={subForm.teacherId} onChange={(e) => setSubForm({ ...subForm, teacherId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {renderSubjectTeacherOptions(subForm.name, subForm.code, subForm.teacherId, 'Unassigned')}
            </select>
          </div>

          {editingSubject ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class &amp; Section *</label>
              <select required value={subForm.classId} onChange={(e) => setSubForm({ ...subForm, classId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {gradeGroups.map((grp) => (
                  <optgroup key={grp.gradeLevel} label={grp.gradeLevel}>
                    {grp.sections.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-700">
                  Classes &amp; Sections * <span className="text-slate-400 font-normal">({subForm.classIds.length} selected)</span>
                </label>
                {subForm.classIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSubForm((prev) => ({ ...prev, classIds: [] }))}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>
              <div className="max-h-52 overflow-y-auto p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                {gradeGroups.map((grp) => {
                  const grpIds = grp.sections.map((s) => s.id);
                  const allGrpSelected = grpIds.length > 0 && grpIds.every((id) => subForm.classIds.includes(id));
                  return (
                    <div key={grp.gradeLevel} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#0B1128]">{grp.gradeLevel}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSubForm((prev) => {
                              const nextSet = new Set(prev.classIds);
                              if (allGrpSelected) {
                                grpIds.forEach((id) => nextSet.delete(id));
                              } else {
                                grpIds.forEach((id) => nextSet.add(id));
                              }
                              const nextIds = Array.from(nextSet);
                              return { ...prev, classIds: nextIds, classId: nextIds[0] || '' };
                            });
                          }}
                          className="text-[11px] font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                        >
                          {allGrpSelected ? `Unselect ${grp.gradeLevel}` : `Select All ${grp.gradeLevel}`}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {grp.sections.map((c) => {
                          const isSelected = subForm.classIds.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setSubForm((prev) => {
                                  const exists = prev.classIds.includes(c.id);
                                  const nextIds = exists
                                    ? prev.classIds.filter((id) => id !== c.id)
                                    : [...prev.classIds, c.id];
                                  return { ...prev, classIds: nextIds, classId: nextIds[0] || '' };
                                });
                              }}
                              className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#0B1128] text-white border-[#0B1128]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
                              }`}
                            >
                              {c.code || `Sec ${c.section}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <Button type="button" variant="secondary" onClick={() => { setSubModal(false); setEditingSubject(null); }}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={savingSub}>
              {savingSub ? 'Saving…' : editingSubject ? 'Save Subject' : `Save Subject${subForm.classIds.length > 1 ? ` (${subForm.classIds.length} Classes)` : ''}`}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ============================================================================
// Room Management (Edit, Delete & Restrict Assignment to Classes and Halls)
// ============================================================================
const isHallRoomType = (type: Room['roomType']) => type === 'exam_hall' || type === 'auditorium';

export function PrincipalRoomsView({
  rooms,
  classes,
  examinations,
  schoolId,
  actor,
  canWrite,
}: {
  rooms: Room[];
  classes: SchoolClass[];
  examinations: Examination[];
  schoolId: string;
  actor: PlatformUser;
  canWrite: boolean;
}) {
  const { pushToast } = useToast();
  const [filterCategory, setFilterCategory] = useState<'all' | 'classroom' | 'hall'>('all');
  const [open, setOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Room | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [form, setForm] = useState({
    roomNumber: '',
    name: '',
    building: 'Main Block',
    capacity: '35',
    roomType: 'classroom' as Room['roomType'],
    status: 'active' as Room['status'],
  });

  const sortedClasses = useMemo(() => sortClassesInOrder(classes), [classes]);

  const classroomCount = useMemo(
    () => rooms.filter((r) => r.roomType === 'classroom').length,
    [rooms],
  );
  const hallCount = useMemo(
    () => rooms.filter((r) => isHallRoomType(r.roomType)).length,
    [rooms],
  );

  const visibleRooms = useMemo(() => {
    if (filterCategory === 'classroom') return rooms.filter((r) => r.roomType === 'classroom');
    if (filterCategory === 'hall') return rooms.filter((r) => isHallRoomType(r.roomType));
    return rooms;
  }, [rooms, filterCategory]);

  const openCreateModal = () => {
    setEditingRoom(null);
    setForm({
      roomNumber: '',
      name: '',
      building: 'Main Block',
      capacity: '35',
      roomType: filterCategory === 'hall' ? 'exam_hall' : 'classroom',
      status: 'active',
    });
    setSelectedClassIds([]);
    setOpen(true);
  };

  const openEditModal = (r: Room) => {
    setEditingRoom(r);
    setForm({
      roomNumber: r.roomNumber,
      name: r.name,
      building: r.building,
      capacity: String(r.capacity),
      roomType: r.roomType,
      status: r.status,
    });
    setSelectedClassIds(classes.filter((c) => c.roomId === r.id).map((c) => c.id));
    setOpen(true);
  };

  const toggleClassAssignment = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId],
    );
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || saving) return;
    const cleanNumber = form.roomNumber.trim().slice(0, 32);
    const cleanName = form.name.trim().slice(0, 80);
    const cleanBuilding = form.building.trim().slice(0, 80);
    const cleanCapacity = Math.max(1, Math.min(1000, Number(form.capacity) || 30));
    if (!cleanNumber || !cleanName || !cleanBuilding) {
      pushToast('error', 'Room number, name, and building are required.');
      return;
    }

    setSaving(true);
    const roomId = editingRoom ? editingRoom.id : generateId('rm');
    try {
      if (editingRoom) {
        await updateDoc(doc(db, 'rooms', roomId), {
          roomNumber: cleanNumber,
          name: cleanName,
          building: cleanBuilding,
          capacity: cleanCapacity,
          roomType: form.roomType,
          available: form.status === 'active',
          status: form.status,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'rooms', roomId), {
          id: roomId,
          schoolId,
          roomNumber: cleanNumber,
          name: cleanName,
          building: cleanBuilding,
          capacity: cleanCapacity,
          roomType: form.roomType,
          available: true,
          status: 'active',
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Sync class assignments: only Classrooms can be assigned to Classes; Halls unassign any legacy classes
      const desiredClassIds = form.roomType === 'classroom' ? selectedClassIds : [];
      const previouslyAssigned = classes.filter((c) => c.roomId === roomId).map((c) => c.id);
      const toAssign = desiredClassIds.filter((cid) => !previouslyAssigned.includes(cid));
      const toUnassign = previouslyAssigned.filter((cid) => !desiredClassIds.includes(cid));
      const toRename = editingRoom && editingRoom.name !== cleanName
        ? desiredClassIds.filter((cid) => previouslyAssigned.includes(cid))
        : [];

      await Promise.all([
        ...toAssign.map((cid) =>
          updateDoc(doc(db, 'classes', cid), {
            roomId,
            roomName: cleanName,
            updatedAt: serverTimestamp(),
          }),
        ),
        ...toUnassign.map((cid) =>
          updateDoc(doc(db, 'classes', cid), {
            roomId: '',
            roomName: '',
            updatedAt: serverTimestamp(),
          }),
        ),
        ...toRename.map((cid) =>
          updateDoc(doc(db, 'classes', cid), {
            roomName: cleanName,
            updatedAt: serverTimestamp(),
          }),
        ),
      ]);

      // Keep scheduled exam and timetable roomName synced if the room was renamed
      if (editingRoom && editingRoom.name !== cleanName) {
        await propagateRoomUpdate({
          schoolId,
          roomId,
          nextRoomName: cleanName,
        }).catch(() => undefined);
      }

      await recordAuditLog({
        schoolId,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: editingRoom ? 'UPDATE_ROOM' : 'CREATE_ROOM',
        targetType: 'room',
        targetId: roomId,
        targetLabel: `${cleanName} (#${cleanNumber})`,
        details: `type=${form.roomType}; capacity=${cleanCapacity}; classes=${desiredClassIds.length}`,
      });

      pushToast('success', editingRoom ? `Room "${cleanName}" updated.` : `Room "${cleanName}" added.`);
      setOpen(false);
      setEditingRoom(null);
    } catch (err) {
      handleFirestoreError(err, editingRoom ? OperationType.UPDATE : OperationType.CREATE, `rooms/${roomId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteRoom = async () => {
    if (!canWrite || !deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const linkedClasses = classes.filter((c) => c.roomId === deleteTarget.id);
      await Promise.all(
        linkedClasses.map((c) =>
          updateDoc(doc(db, 'classes', c.id), {
            roomId: '',
            roomName: '',
            updatedAt: serverTimestamp(),
          }).catch(() => undefined),
        ),
      );
      await propagateRoomUpdate({
        schoolId,
        roomId: deleteTarget.id,
        nextRoomName: '',
        deleted: true,
      }).catch(() => undefined);
      await deleteDoc(doc(db, 'rooms', deleteTarget.id));
      await recordAuditLog({
        schoolId,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        action: 'DELETE_ROOM',
        targetType: 'room',
        targetId: deleteTarget.id,
        targetLabel: `${deleteTarget.name} (#${deleteTarget.roomNumber})`,
      });
      pushToast('success', `Room "${deleteTarget.name}" deleted.`);
      setDeleteTarget(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `rooms/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const formatRoomTypeLabel = (type: Room['roomType']) => {
    if (type === 'classroom') return 'Classroom (For Classes)';
    if (type === 'exam_hall') return 'Exam Hall';
    if (type === 'auditorium') return 'Auditorium / Hall';
    return type.replace(/_/g, ' ');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setFilterCategory('all')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                filterCategory === 'all'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All ({rooms.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterCategory('classroom')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                filterCategory === 'classroom'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Classrooms ({classroomCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterCategory('hall')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                filterCategory === 'hall'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Halls ({hallCount})
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rooms are dedicated strictly to Classes (Classrooms) and Halls (Exam Halls &amp; Auditoriums).
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={openCreateModal} disabled={!canWrite}>
          <Plus className="w-4 h-4" />
          Add Room
        </Button>
      </div>

      {visibleRooms.length === 0 ? (
        <EmptyState
          title="No rooms in this category"
          description="Add classrooms for your classes or exam halls for scheduled assessments."
          actionLabel={canWrite ? 'Add Room' : undefined}
          onAction={canWrite ? openCreateModal : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleRooms.map((r) => {
            const homeroomFor = classes.filter((c) => c.roomId === r.id);
            const examBookings = examinations.filter((e) => e.roomId === r.id && e.status === 'scheduled');
            const isHall = isHallRoomType(r.roomType);
            return (
              <div
                key={r.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      #{r.roomNumber} · {r.building}
                    </span>
                    <StatusText status={r.status} />
                  </div>
                  <h3 className="text-base font-bold font-display text-slate-900 dark:text-white mt-1">
                    {r.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 tabular-nums">
                    Scope: <span className="font-semibold">{formatRoomTypeLabel(r.roomType)}</span> · Capacity:{' '}
                    <strong>{r.capacity}</strong>
                  </p>
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                    {isHall ? (
                      <p>
                        Scheduled Exam / Hall Bookings:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">{examBookings.length}</strong>
                      </p>
                    ) : (
                      <>
                        <p>
                          Assigned Classes:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {homeroomFor.map((c) => c.code).join(', ') || 'Unassigned'}
                          </strong>
                        </p>
                        {examBookings.length > 0 && (
                          <p>Scheduled Exam Bookings: {examBookings.length}</p>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {canWrite && (
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                    <Button variant="secondary" size="sm" onClick={() => openEditModal(r)}>
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                      onClick={() => setDeleteTarget(r)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          setEditingRoom(null);
        }}
        title={editingRoom ? `Edit Room — ${editingRoom.name}` : 'Create Campus Room'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Room Number *</label>
              <input
                type="text"
                required
                value={form.roomNumber}
                onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                placeholder="101 or EH-01"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Capacity *</label>
              <input
                type="number"
                min={1}
                max={1000}
                required
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Room / Hall Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={form.roomType === 'classroom' ? 'Classroom 101' : 'Examination Hall A'}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Building / Block *</label>
              <input
                type="text"
                required
                value={form.building}
                onChange={(e) => setForm({ ...form, building: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Room Scope *</label>
              <select
                value={form.roomType}
                onChange={(e) => setForm({ ...form, roomType: e.target.value as Room['roomType'] })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="classroom">Classroom (For Classes)</option>
                <option value="exam_hall">Exam Hall (For Halls)</option>
                <option value="auditorium">Auditorium / Hall (For Halls)</option>
                {editingRoom && (editingRoom.roomType === 'science_lab' || editingRoom.roomType === 'computer_lab') && (
                  <option value={editingRoom.roomType}>
                    {editingRoom.roomType === 'science_lab' ? 'Science Lab (Legacy)' : 'Computer Lab (Legacy)'}
                  </option>
                )}
              </select>
            </div>
          </div>

          {editingRoom && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Room Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Room['status'] })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="active">Active</option>
                <option value="maintenance">Maintenance</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}

          {form.roomType === 'classroom' ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 bg-slate-50/70 dark:bg-slate-800/50 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Assign to Classes (Optional)
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedClassIds.length} selected
                </span>
              </div>
              {sortedClasses.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No classes created yet. You can assign this classroom once classes are added.
                </p>
              ) : (
                <div className="max-h-36 overflow-y-auto grid sm:grid-cols-2 gap-1.5 pr-1">
                  {sortedClasses.map((cls) => {
                    const checked = selectedClassIds.includes(cls.id);
                    const assignedElsewhere = Boolean(cls.roomId && cls.roomId !== editingRoom?.id);
                    return (
                      <label
                        key={cls.id}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700 text-blue-900 dark:text-blue-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleClassAssignment(cls.id)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span className="truncate font-medium">{cls.name}</span>
                        {assignedElsewhere && !checked && (
                          <span className="ml-auto text-[10px] text-slate-400 truncate max-w-[70px]">
                            ({cls.roomName || 'Assigned'})
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-xs text-blue-900 dark:text-blue-200">
              Halls are reserved for Examinations &amp; School Hall events and will not be assigned as daily class homerooms.
            </div>
          )}

          <div className="flex justify-end gap-3 pt-1">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setOpen(false);
                setEditingRoom(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editingRoom ? 'Save Room Changes' : 'Create Room'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Campus Room"
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Are you sure you want to delete{' '}
              <strong className="text-slate-900 dark:text-white">
                {deleteTarget.name} (#{deleteTarget.roomNumber})
              </strong>
              ? Any classes currently assigned to this room will be unassigned automatically.
            </p>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button type="button" variant="danger" loading={deleting} onClick={handleConfirmDeleteRoom}>
                Delete Room
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
