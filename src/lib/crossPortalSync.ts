import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { db } from './firebase';
import { emailToKey, upsertEmailDirectoryEntry, upsertMemberAccessCode } from './schoolProvisioning';
import { sortClassesInOrder } from './schoolCodes';
import { computeLetterGrade } from './permissions';
import type {
  Announcement,
  AttendanceRecord,
  Examination,
  ExamResult,
  Homework,
  HomeworkSubmission,
  LearningMaterial,
  MemberAccessCode,
  PeriodTimingSlot,
  PlatformUser,
  School,
  SchoolClass,
  StudentProfile,
  Subject,
  TeacherAttendanceRecord,
  TeacherProfile,
  TimetablePeriod,
} from '../types/models';

/**
 * Runs Firestore document updates in bounded parallel chunks while isolating
 * individual permission or not-found errors so a single secondary doc never
 * breaks the primary update or remaining propagation tasks.
 */
async function safeUpdateMany(
  tasks: Array<{ col: string; id: string; data: Record<string, unknown> }>,
  concurrency = 15,
): Promise<number> {
  if (tasks.length === 0) return 0;
  let updated = 0;
  for (let i = 0; i < tasks.length; i += concurrency) {
    const chunk = tasks.slice(i, i + concurrency);
    const results = await Promise.all(
      chunk.map((t) =>
        updateDoc(doc(db, t.col, t.id), {
          ...t.data,
          updatedAt: serverTimestamp(),
        })
          .then(() => 1)
          .catch(() => 0),
      ),
    );
    updated += results.reduce((sum, n) => sum + n, 0);
  }
  return updated;
}

/**
 * Fetches all docs in a collection scoped strictly to a single schoolId.
 * Uses only a single where('schoolId', '==', schoolId) clause so no composite
 * Firestore index is ever required and tenant-scoped security rules are satisfied.
 */
async function fetchSchoolCollection<T extends DocumentData>(
  colName: string,
  schoolId: string,
): Promise<Array<T & { id: string }>> {
  if (!schoolId || schoolId === 'platform' || schoolId === 'unassigned') return [];
  try {
    const snap = await getDocs(query(collection(db, colName), where('schoolId', '==', schoolId)));
    return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
  } catch {
    return [];
  }
}

/**
 * Propagates school-level edits (school name, code, status, principal name/email,
 * or bell timings) from Main Head or Principal Settings across all dependent
 * school documents, access codes, directories, and published timetables.
 */
export async function propagateSchoolUpdate(params: {
  schoolId: string;
  previousSchool: Partial<School>;
  nextName?: string;
  nextCode?: string;
  nextStatus?: School['status'];
  nextPrincipalUid?: string;
  nextPrincipalName?: string;
  nextPrincipalEmail?: string;
  nextPeriodSchedule?: PeriodTimingSlot[];
  actorUid: string;
}): Promise<void> {
  const {
    schoolId,
    previousSchool,
    nextName,
    nextCode,
    nextStatus,
    nextPrincipalUid,
    nextPrincipalName,
    nextPrincipalEmail,
    nextPeriodSchedule,
  } = params;

  const cleanName = (nextName ?? previousSchool.name ?? '').trim().slice(0, 140);
  const cleanCode = (nextCode ?? previousSchool.code ?? '').trim().toUpperCase().slice(0, 24);
  const prevCode = (previousSchool.code ?? '').trim().toUpperCase();
  const nameChanged = Boolean(cleanName && cleanName !== (previousSchool.name || '').trim());
  const codeChanged = Boolean(cleanCode && prevCode && cleanCode !== prevCode);
  const statusChanged = Boolean(nextStatus && nextStatus !== previousSchool.status);

  // 1. Sync schoolCodes/{code}
  const targetCodeDoc = cleanCode || prevCode;
  if (targetCodeDoc && (nameChanged || statusChanged)) {
    const codePatch: Record<string, unknown> = {};
    if (nameChanged) codePatch.schoolName = cleanName;
    if (statusChanged && nextStatus) codePatch.status = nextStatus;
    if (Object.keys(codePatch).length > 0) {
      await updateDoc(doc(db, 'schoolCodes', targetCodeDoc), {
        ...codePatch,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  // 2. Propagate schoolName / schoolCode to memberAccessCodes, emailDirectory, schoolSubscriptions
  if (nameChanged || codeChanged) {
    const [memberCodes, emailDirs, subs] = await Promise.all([
      fetchSchoolCollection<MemberAccessCode>('memberAccessCodes', schoolId),
      fetchSchoolCollection<DocumentData>('emailDirectory', schoolId),
      fetchSchoolCollection<DocumentData>('schoolSubscriptions', schoolId),
    ]);

    const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
    for (const mc of memberCodes) {
      const patch: Record<string, unknown> = {};
      if (nameChanged && mc.schoolName !== cleanName) patch.schoolName = cleanName;
      if (codeChanged && mc.schoolCode !== cleanCode) patch.schoolCode = cleanCode;
      if (Object.keys(patch).length > 0) {
        tasks.push({ col: 'memberAccessCodes', id: mc.id, data: patch });
      }
    }
    for (const ed of emailDirs) {
      if (nameChanged && ed.schoolName !== cleanName) {
        tasks.push({ col: 'emailDirectory', id: ed.id, data: { schoolName: cleanName } });
      }
    }
    for (const sub of subs) {
      if (nameChanged && sub.schoolName !== cleanName) {
        tasks.push({ col: 'schoolSubscriptions', id: sub.id, data: { schoolName: cleanName } });
      }
    }
    await safeUpdateMany(tasks);
  }

  // 3. Propagate principalName change to users/{principalUid} and emailDirectory
  const cleanPrincipalName = (nextPrincipalName ?? '').trim().slice(0, 120);
  if (cleanPrincipalName && cleanPrincipalName !== (previousSchool.principalName || '').trim()) {
    const pUid = nextPrincipalUid || previousSchool.principalUid || '';
    if (pUid) {
      await updateDoc(doc(db, 'users', pUid), {
        displayName: cleanPrincipalName,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
    const pEmail = (nextPrincipalEmail || previousSchool.principalEmail || '').trim().toLowerCase();
    if (pEmail) {
      const key = emailToKey(pEmail);
      await updateDoc(doc(db, 'emailDirectory', key), {
        displayName: cleanPrincipalName,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  // 4. Propagate updated bell schedule timings to existing timetablePeriods across all classes
  if (nextPeriodSchedule && nextPeriodSchedule.length > 0) {
    const slotByPeriodNumber = new Map<number, PeriodTimingSlot>();
    for (const slot of nextPeriodSchedule) {
      if (!slot.isBreak && slot.periodNumber > 0) {
        slotByPeriodNumber.set(slot.periodNumber, slot);
      }
    }
    const periods = await fetchSchoolCollection<TimetablePeriod>('timetablePeriods', schoolId);
    const periodTasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
    for (const p of periods) {
      if (p.isBreak) continue;
      const slot = slotByPeriodNumber.get(p.periodNumber);
      if (!slot) continue;
      if (p.startTime !== slot.startTime || p.endTime !== slot.endTime) {
        periodTasks.push({
          col: 'timetablePeriods',
          id: p.id,
          data: {
            startTime: slot.startTime,
            endTime: slot.endTime,
          },
        });
      }
    }
    await safeUpdateMany(periodTasks);
  }
}

/**
 * Propagates Class & Section edits (rename, grade/section/code change,
 * class teacher assignment/removal, or room assignment) to every collection
 * and portal where class metadata appears.
 */
export async function propagateClassUpdate(params: {
  schoolId: string;
  schoolCode?: string;
  previousClass: SchoolClass;
  nextClass: {
    name: string;
    gradeLevel: string;
    section: string;
    code: string;
    classTeacherId: string;
    classTeacherName: string;
    roomId: string;
    roomName: string;
  };
  allClasses?: SchoolClass[];
  allTeachers?: TeacherProfile[];
}): Promise<void> {
  const { schoolId, schoolCode, previousClass, nextClass, allClasses, allTeachers } = params;
  const classId = previousClass.id;
  const nameChanged = nextClass.name !== previousClass.name;
  const sectionChanged = nextClass.section !== previousClass.section;
  const codeChanged = nextClass.code !== previousClass.code;
  const gradeChanged = nextClass.gradeLevel !== previousClass.gradeLevel;
  const teacherChanged =
    nextClass.classTeacherId !== (previousClass.classTeacherId || '') ||
    nextClass.classTeacherName !== (previousClass.classTeacherName || '');
  const roomChanged =
    nextClass.roomId !== (previousClass.roomId || '') ||
    nextClass.roomName !== (previousClass.roomName || '');

  // 1. Reconcile previous class teacher if replaced or cleared
  if (
    previousClass.classTeacherId &&
    previousClass.classTeacherId !== nextClass.classTeacherId
  ) {
    const prevTeacher =
      allTeachers?.find((t) => t.id === previousClass.classTeacherId) ||
      (await getDoc(doc(db, 'teachers', previousClass.classTeacherId))
        .then((s) => (s.exists() ? ({ ...(s.data() as TeacherProfile), id: s.id }) : undefined))
        .catch(() => undefined));
    if (prevTeacher && prevTeacher.classTeacherOfClassId === classId) {
      await updateDoc(doc(db, 'teachers', prevTeacher.id), {
        classTeacherOfClassId: '',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  // 2. Sync schoolCodes/{schoolCode}.classSections
  if (schoolCode && (nameChanged || sectionChanged || codeChanged || gradeChanged)) {
    const classList = allClasses && allClasses.length > 0
      ? allClasses
      : await fetchSchoolCollection<SchoolClass>('classes', schoolId);
    const updatedSlots = sortClassesInOrder(
      classList.map((c) =>
        c.id === classId
          ? {
              classId: c.id,
              classCode: nextClass.code,
              className: nextClass.name,
              gradeLevel: nextClass.gradeLevel,
              section: nextClass.section,
            }
          : {
              classId: c.id,
              classCode: c.code,
              className: c.name,
              gradeLevel: c.gradeLevel,
              section: c.section,
            },
      ),
    ).slice(0, 200);
    await updateDoc(doc(db, 'schoolCodes', schoolCode), {
      classSections: updatedSlots,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  if (!nameChanged && !sectionChanged && !codeChanged && !teacherChanged && !roomChanged) {
    return;
  }

  const nextTeacherObj = nextClass.classTeacherId
    ? allTeachers?.find((t) => t.id === nextClass.classTeacherId)
    : undefined;
  const nextTeacherCode = (nextTeacherObj?.accessCode || nextTeacherObj?.staffId || '').trim().toUpperCase();

  const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  if (nameChanged || sectionChanged) {
    const students = await fetchSchoolCollection<StudentProfile>('students', schoolId);
    for (const st of students) {
      if (st.classId !== classId) continue;
      if (st.className !== nextClass.name || st.section !== nextClass.section) {
        tasks.push({
          col: 'students',
          id: st.id,
          data: { className: nextClass.name.slice(0, 80), section: nextClass.section.slice(0, 16) },
        });
      }
      if (sectionChanged && st.userId) {
        tasks.push({
          col: 'users',
          id: st.userId,
          data: { section: nextClass.section.slice(0, 32) },
        });
      }
      if (sectionChanged && st.email) {
        tasks.push({
          col: 'emailDirectory',
          id: emailToKey(st.email),
          data: { section: nextClass.section.slice(0, 32) },
        });
      }
    }
  }

  if (nameChanged) {
    const [subjects, exams, homework, materials, attendance] = await Promise.all([
      fetchSchoolCollection<Subject>('subjects', schoolId),
      fetchSchoolCollection<Examination>('examinations', schoolId),
      fetchSchoolCollection<Homework>('homework', schoolId),
      fetchSchoolCollection<LearningMaterial>('learningMaterials', schoolId),
      fetchSchoolCollection<AttendanceRecord>('attendanceRecords', schoolId),
    ]);

    for (const s of subjects) {
      if (s.classId === classId && s.className !== nextClass.name) {
        tasks.push({ col: 'subjects', id: s.id, data: { className: nextClass.name.slice(0, 80) } });
      }
    }
    for (const ex of exams) {
      if (ex.classId === classId && ex.className !== nextClass.name) {
        tasks.push({ col: 'examinations', id: ex.id, data: { className: nextClass.name.slice(0, 80) } });
      }
    }
    for (const hw of homework) {
      if (hw.classId === classId && hw.className !== nextClass.name) {
        tasks.push({ col: 'homework', id: hw.id, data: { className: nextClass.name.slice(0, 80) } });
      }
    }
    for (const mat of materials) {
      if (mat.classId === classId && mat.className !== nextClass.name) {
        tasks.push({ col: 'learningMaterials', id: mat.id, data: { className: nextClass.name.slice(0, 80) } });
      }
    }
    for (const att of attendance) {
      if (att.classId === classId && att.className !== nextClass.name) {
        tasks.push({ col: 'attendanceRecords', id: att.id, data: { className: nextClass.name.slice(0, 80) } });
      }
    }
  }

  if (nameChanged || roomChanged) {
    const periods = await fetchSchoolCollection<TimetablePeriod>('timetablePeriods', schoolId);
    for (const p of periods) {
      if (p.classId !== classId) continue;
      const patch: Record<string, unknown> = {};
      if (nameChanged && p.className !== nextClass.name) {
        patch.className = nextClass.name.slice(0, 80);
      }
      if (
        roomChanged &&
        (!p.roomId || p.roomId === previousClass.roomId) &&
        !p.isBreak
      ) {
        patch.roomId = nextClass.roomId;
        patch.roomName = nextClass.roomName.slice(0, 80);
      }
      if (Object.keys(patch).length > 0) {
        tasks.push({ col: 'timetablePeriods', id: p.id, data: patch });
      }
    }
  }

  if (nameChanged || codeChanged || teacherChanged) {
    const memberCodes = await fetchSchoolCollection<MemberAccessCode>('memberAccessCodes', schoolId);
    for (const mc of memberCodes) {
      if (mc.classId !== classId) continue;
      const patch: Record<string, unknown> = {};
      if (nameChanged && mc.className !== nextClass.name) patch.className = nextClass.name.slice(0, 100);
      if (codeChanged && mc.classCode !== nextClass.code) patch.classCode = nextClass.code.slice(0, 24);
      if (teacherChanged && mc.role === 'student') {
        patch.teacherId = nextClass.classTeacherId;
        patch.teacherName = nextClass.classTeacherName.slice(0, 120);
        if (nextTeacherCode) patch.teacherCode = nextTeacherCode.slice(0, 24);
      }
      if (Object.keys(patch).length > 0) {
        tasks.push({ col: 'memberAccessCodes', id: mc.id, data: patch });
      }
    }
  }

  await safeUpdateMany(tasks);
}

/**
 * Propagates Subject edits (name, class, teacher) across timetablePeriods,
 * examinations, examResults, homework, learningMaterials, and previous teacher records.
 */
export async function propagateSubjectUpdate(params: {
  schoolId: string;
  previousSubject: Subject;
  nextSubject: {
    name: string;
    classId: string;
    className: string;
    teacherId: string;
    teacherName: string;
  };
  allSubjects?: Subject[];
  allTeachers?: TeacherProfile[];
}): Promise<void> {
  const { schoolId, previousSubject, nextSubject, allSubjects, allTeachers } = params;
  const subId = previousSubject.id;
  const nameChanged = nextSubject.name !== previousSubject.name;
  const classChanged = nextSubject.classId !== previousSubject.classId;
  const teacherChanged =
    nextSubject.teacherId !== (previousSubject.teacherId || '') ||
    nextSubject.teacherName !== (previousSubject.teacherName || '');

  if (!nameChanged && !classChanged && !teacherChanged) return;

  const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
  const prevNameLower = previousSubject.name.trim().toLowerCase();

  // 1. Timetable periods
  const periods = await fetchSchoolCollection<TimetablePeriod>('timetablePeriods', schoolId);
  for (const p of periods) {
    const matchesSub =
      p.subjectId === subId ||
      (p.classId === previousSubject.classId && (p.subjectName || '').trim().toLowerCase() === prevNameLower);
    if (!matchesSub) continue;
    const patch: Record<string, unknown> = {};
    if (nameChanged && p.subjectName !== nextSubject.name) {
      patch.subjectName = nextSubject.name.slice(0, 100);
    }
    if (
      teacherChanged &&
      (!p.teacherId || p.teacherId === previousSubject.teacherId)
    ) {
      patch.teacherId = nextSubject.teacherId;
      patch.teacherName = nextSubject.teacherName.slice(0, 120);
    }
    if (Object.keys(patch).length > 0) {
      tasks.push({ col: 'timetablePeriods', id: p.id, data: patch });
    }
  }

  // 2. Examinations, Exam Results, Homework, Learning Materials
  if (nameChanged || classChanged) {
    const [exams, results, homework, materials] = await Promise.all([
      fetchSchoolCollection<Examination>('examinations', schoolId),
      fetchSchoolCollection<ExamResult>('examResults', schoolId),
      fetchSchoolCollection<Homework>('homework', schoolId),
      fetchSchoolCollection<LearningMaterial>('learningMaterials', schoolId),
    ]);

    for (const ex of exams) {
      const matches =
        ex.subjectId === subId ||
        (ex.classId === previousSubject.classId && (ex.subjectName || '').trim().toLowerCase() === prevNameLower);
      if (!matches) continue;
      const patch: Record<string, unknown> = {};
      if (nameChanged) patch.subjectName = nextSubject.name.slice(0, 100);
      if (classChanged) {
        patch.classId = nextSubject.classId;
        patch.className = nextSubject.className.slice(0, 80);
      }
      if (Object.keys(patch).length > 0) tasks.push({ col: 'examinations', id: ex.id, data: patch });
    }

    for (const r of results) {
      if (r.classId === previousSubject.classId && (r.subjectName || '').trim().toLowerCase() === prevNameLower) {
        const patch: Record<string, unknown> = {};
        if (nameChanged) patch.subjectName = nextSubject.name.slice(0, 100);
        if (classChanged) patch.classId = nextSubject.classId;
        if (Object.keys(patch).length > 0) tasks.push({ col: 'examResults', id: r.id, data: patch });
      }
    }

    for (const hw of homework) {
      const matches =
        hw.subjectId === subId ||
        (hw.classId === previousSubject.classId && (hw.subjectName || '').trim().toLowerCase() === prevNameLower);
      if (!matches) continue;
      const patch: Record<string, unknown> = {};
      if (nameChanged) patch.subjectName = nextSubject.name.slice(0, 100);
      if (classChanged) {
        patch.classId = nextSubject.classId;
        patch.className = nextSubject.className.slice(0, 80);
      }
      if (Object.keys(patch).length > 0) tasks.push({ col: 'homework', id: hw.id, data: patch });
    }

    for (const mat of materials) {
      if (mat.classId === previousSubject.classId && (mat.subjectName || '').trim().toLowerCase() === prevNameLower) {
        const patch: Record<string, unknown> = {};
        if (nameChanged) patch.subjectName = nextSubject.name.slice(0, 100);
        if (classChanged) {
          patch.classId = nextSubject.classId;
          patch.className = nextSubject.className.slice(0, 80);
        }
        if (Object.keys(patch).length > 0) tasks.push({ col: 'learningMaterials', id: mat.id, data: patch });
      }
    }
  }

  // 3. Reconcile previous teacher's assignedSubjectIds & subjects list if reassigned
  if (previousSubject.teacherId && previousSubject.teacherId !== nextSubject.teacherId) {
    const subjectsList = allSubjects || (await fetchSchoolCollection<Subject>('subjects', schoolId));
    const remainingSubsForPrev = subjectsList.filter(
      (s) => s.id !== subId && s.teacherId === previousSubject.teacherId,
    );
    const prevTeacher =
      allTeachers?.find((t) => t.id === previousSubject.teacherId) ||
      (await getDoc(doc(db, 'teachers', previousSubject.teacherId))
        .then((s) => (s.exists() ? ({ ...(s.data() as TeacherProfile), id: s.id }) : undefined))
        .catch(() => undefined));
    if (prevTeacher) {
      const nextSubNames = Array.from(new Set(remainingSubsForPrev.map((s) => s.name))).slice(0, 50);
      const nextSubIds = remainingSubsForPrev.map((s) => s.id).slice(0, 50);
      tasks.push({
        col: 'teachers',
        id: prevTeacher.id,
        data: { subjects: nextSubNames },
      });
      if (prevTeacher.userId) {
        tasks.push({
          col: 'users',
          id: prevTeacher.userId,
          data: { assignedSubjectIds: nextSubIds },
        });
      }
    }
  }

  await safeUpdateMany(tasks);
}

/**
 * Propagates Room rename or deletion to timetablePeriods and examinations
 * (classes are handled alongside or here).
 */
export async function propagateRoomUpdate(params: {
  schoolId: string;
  roomId: string;
  nextRoomName: string;
  deleted?: boolean;
}): Promise<void> {
  const { schoolId, roomId, nextRoomName, deleted } = params;
  const cleanRoomName = deleted ? '' : nextRoomName.trim().slice(0, 80);
  const nextRoomId = deleted ? '' : roomId;

  const [periods, exams] = await Promise.all([
    fetchSchoolCollection<TimetablePeriod>('timetablePeriods', schoolId),
    fetchSchoolCollection<Examination>('examinations', schoolId),
  ]);

  const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
  for (const p of periods) {
    if (p.roomId === roomId && (deleted || p.roomName !== cleanRoomName)) {
      tasks.push({
        col: 'timetablePeriods',
        id: p.id,
        data: { roomId: nextRoomId, roomName: cleanRoomName },
      });
    }
  }
  for (const ex of exams) {
    if (ex.roomId === roomId && (deleted || ex.roomName !== cleanRoomName)) {
      tasks.push({
        col: 'examinations',
        id: ex.id,
        data: { roomId: nextRoomId, roomName: cleanRoomName },
      });
    }
  }
  await safeUpdateMany(tasks);
}

/**
 * Propagates Teacher profile edits (name, email, phone, status, accessCode, class/subject assignments)
 * across users, memberAccessCodes, emailDirectory, classes, subjects, timetablePeriods,
 * homework, learningMaterials, teacherAttendance, and announcements.
 */
export async function propagateTeacherUpdate(params: {
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  actorUid: string;
  previousTeacher: TeacherProfile;
  nextTeacher: {
    name: string;
    email: string;
    phone: string;
    status: TeacherProfile['status'];
    accessCode: string;
    staffId: string;
    assignedClassIds: string[];
    assignedSubjectIds: string[];
    classTeacherOfClassId: string;
  };
  classes?: SchoolClass[];
}): Promise<void> {
  const { schoolId, schoolCode, schoolName, actorUid, previousTeacher, nextTeacher, classes } = params;
  const teacherId = previousTeacher.id;
  const cleanName = nextTeacher.name.trim().slice(0, 120);
  const cleanEmail = nextTeacher.email.trim().toLowerCase().slice(0, 160);
  const cleanPhone = nextTeacher.phone.trim().slice(0, 32);
  const cleanCode = (nextTeacher.accessCode || nextTeacher.staffId || '').trim().toUpperCase().slice(0, 24);
  const prevCode = (previousTeacher.accessCode || previousTeacher.staffId || '').trim().toUpperCase();
  const prevEmail = (previousTeacher.email || '').trim().toLowerCase();
  const nameChanged = cleanName !== (previousTeacher.name || '').trim();
  const codeChanged = Boolean(prevCode && cleanCode && prevCode !== cleanCode);
  const userStatus: PlatformUser['status'] = nextTeacher.status === 'inactive' ? 'inactive' : 'active';
  const codeStatus: MemberAccessCode['status'] = nextTeacher.status === 'inactive' ? 'revoked' : 'active';

  const classList = classes || (await fetchSchoolCollection<SchoolClass>('classes', schoolId));
  const primaryCls =
    classList.find((c) => c.id === nextTeacher.classTeacherOfClassId) ||
    classList.find((c) => nextTeacher.assignedClassIds.includes(c.id));

  // 1. Sync linked users/{userId} (including phone, status, accessCode!)
  if (previousTeacher.userId) {
    await updateDoc(doc(db, 'users', previousTeacher.userId), {
      displayName: cleanName,
      phone: cleanPhone,
      status: userStatus,
      accessCode: cleanCode,
      classId: primaryCls?.id || '',
      section: primaryCls?.section || '',
      assignedClassIds: nextTeacher.assignedClassIds,
      assignedSubjectIds: nextTeacher.assignedSubjectIds.slice(0, 50),
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  // 2. Sync teacher's memberAccessCode (and revoke old code if renamed)
  if (cleanCode) {
    await upsertMemberAccessCode({
      code: cleanCode,
      schoolId,
      schoolCode,
      schoolName,
      role: 'teacher',
      memberName: cleanName,
      email: cleanEmail,
      classId: primaryCls?.id || '',
      classCode: primaryCls?.code || '',
      className: primaryCls?.name || '',
      status: codeStatus,
      linkedProfileId: teacherId,
      linkedUid: previousTeacher.userId || '',
      createdBy: actorUid,
    }).catch(() => undefined);
  }
  if (codeChanged && prevCode) {
    await updateDoc(doc(db, 'memberAccessCodes', prevCode), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  // 3. Sync emailDirectory (and deactivate old emailDirectory entry if email changed)
  if (cleanEmail) {
    await upsertEmailDirectoryEntry({
      email: cleanEmail,
      schoolId,
      schoolName,
      role: 'teacher',
      displayName: cleanName,
      accessCode: cleanCode,
      linkedProfileId: teacherId,
      classId: primaryCls?.id || '',
      section: primaryCls?.section || '',
      assignedClassIds: nextTeacher.assignedClassIds,
      status: userStatus === 'inactive' ? 'inactive' : 'active',
      createdBy: actorUid,
    }).catch(() => undefined);
  }
  if (prevEmail && cleanEmail && prevEmail !== cleanEmail) {
    await updateDoc(doc(db, 'emailDirectory', emailToKey(prevEmail)), {
      status: 'inactive',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  // 4. Cascade teacherName / teacherCode across all school collections when name or code changed
  if (!nameChanged && !codeChanged) return;

  const [
    allClasses,
    allSubjects,
    allPeriods,
    allHomework,
    allMaterials,
    allTeacherAtt,
    allMemberCodes,
    allAnnouncements,
  ] = await Promise.all([
    Promise.resolve(classList),
    fetchSchoolCollection<Subject>('subjects', schoolId),
    fetchSchoolCollection<TimetablePeriod>('timetablePeriods', schoolId),
    fetchSchoolCollection<Homework>('homework', schoolId),
    fetchSchoolCollection<LearningMaterial>('learningMaterials', schoolId),
    fetchSchoolCollection<TeacherAttendanceRecord>('teacherAttendance', schoolId),
    fetchSchoolCollection<MemberAccessCode>('memberAccessCodes', schoolId),
    previousTeacher.userId
      ? fetchSchoolCollection<Announcement>('announcements', schoolId)
      : Promise.resolve([] as Array<Announcement & { id: string }>),
  ]);

  const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  if (nameChanged) {
    for (const c of allClasses) {
      if (c.classTeacherId === teacherId && c.classTeacherName !== cleanName) {
        tasks.push({ col: 'classes', id: c.id, data: { classTeacherName: cleanName } });
      }
    }
    for (const s of allSubjects) {
      if (s.teacherId === teacherId && s.teacherName !== cleanName) {
        tasks.push({ col: 'subjects', id: s.id, data: { teacherName: cleanName } });
      }
    }
    for (const p of allPeriods) {
      if (p.teacherId === teacherId && p.teacherName !== cleanName) {
        tasks.push({ col: 'timetablePeriods', id: p.id, data: { teacherName: cleanName } });
      }
    }
    for (const hw of allHomework) {
      if (
        (hw.teacherId === teacherId || (previousTeacher.userId && hw.teacherId === previousTeacher.userId)) &&
        hw.teacherName !== cleanName
      ) {
        tasks.push({ col: 'homework', id: hw.id, data: { teacherName: cleanName } });
      }
    }
    for (const mat of allMaterials) {
      if (
        (mat.teacherId === teacherId || (previousTeacher.userId && mat.teacherId === previousTeacher.userId)) &&
        mat.teacherName !== cleanName
      ) {
        tasks.push({ col: 'learningMaterials', id: mat.id, data: { teacherName: cleanName } });
      }
    }
    for (const ta of allTeacherAtt) {
      if (ta.teacherId === teacherId && ta.teacherName !== cleanName) {
        tasks.push({ col: 'teacherAttendance', id: ta.id, data: { teacherName: cleanName } });
      }
    }
    for (const ann of allAnnouncements) {
      if (previousTeacher.userId && ann.authorId === previousTeacher.userId && ann.authorName !== cleanName) {
        tasks.push({ col: 'announcements', id: ann.id, data: { authorName: cleanName } });
      }
    }
  }

  for (const mc of allMemberCodes) {
    if (mc.role !== 'student' || mc.teacherId !== teacherId) continue;
    const patch: Record<string, unknown> = {};
    if (nameChanged && mc.teacherName !== cleanName) patch.teacherName = cleanName;
    if (codeChanged && mc.teacherCode !== cleanCode) patch.teacherCode = cleanCode;
    if (Object.keys(patch).length > 0) {
      tasks.push({ col: 'memberAccessCodes', id: mc.id, data: patch });
    }
  }

  await safeUpdateMany(tasks);
}

/**
 * Propagates Student profile edits, class transfers, and promotions across
 * users/{userId}, memberAccessCodes, emailDirectory, examResults,
 * homeworkSubmissions, and attendanceRecords entries.
 */
export async function propagateStudentUpdate(params: {
  schoolId: string;
  previousStudent: StudentProfile;
  nextStudent: {
    name: string;
    email: string;
    classId: string;
    className: string;
    section: string;
    accessCode: string;
    status: StudentProfile['status'];
  };
}): Promise<void> {
  const { schoolId, previousStudent, nextStudent } = params;
  const studentId = previousStudent.id;
  const cleanName = nextStudent.name.trim().slice(0, 120);
  const cleanEmail = nextStudent.email.trim().toLowerCase().slice(0, 160);
  const cleanCode = nextStudent.accessCode.trim().toUpperCase().slice(0, 24);
  const prevCode = (previousStudent.accessCode || '').trim().toUpperCase();
  const prevEmail = (previousStudent.email || '').trim().toLowerCase();
  const nameChanged = cleanName !== (previousStudent.name || '').trim();
  const isActiveStudent = nextStudent.status === 'active' || nextStudent.status === 'promoted';
  const userStatus: PlatformUser['status'] = isActiveStudent ? 'active' : 'inactive';

  // 1. Sync linked users/{userId} so Student Portal & Main Head Platform Users immediately reflect updates
  if (previousStudent.userId) {
    await updateDoc(doc(db, 'users', previousStudent.userId), {
      displayName: cleanName,
      classId: nextStudent.classId,
      section: nextStudent.section.slice(0, 32),
      accessCode: cleanCode,
      status: userStatus,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  // 2. Revoke old access code if changed, and deactivate old emailDirectory if email changed
  if (prevCode && cleanCode && prevCode !== cleanCode) {
    await updateDoc(doc(db, 'memberAccessCodes', prevCode), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }
  if (prevEmail && cleanEmail && prevEmail !== cleanEmail) {
    await updateDoc(doc(db, 'emailDirectory', emailToKey(prevEmail)), {
      status: 'inactive',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }
  if (!isActiveStudent && cleanEmail) {
    await updateDoc(doc(db, 'emailDirectory', emailToKey(cleanEmail)), {
      status: 'inactive',
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  // 3. Propagate renamed studentName (and backfill studentUid if linked) to examResults, homeworkSubmissions, attendanceRecords
  const shouldScanStudentRecords = nameChanged || Boolean(previousStudent.userId);
  if (!shouldScanStudentRecords) return;

  const [results, submissions, attendance] = await Promise.all([
    fetchSchoolCollection<ExamResult>('examResults', schoolId),
    fetchSchoolCollection<HomeworkSubmission>('homeworkSubmissions', schoolId),
    nameChanged
      ? fetchSchoolCollection<AttendanceRecord>('attendanceRecords', schoolId)
      : Promise.resolve([] as Array<AttendanceRecord & { id: string }>),
  ]);

  const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  for (const r of results) {
    if (r.studentId !== studentId) continue;
    const patch: Record<string, unknown> = {};
    if (nameChanged && r.studentName !== cleanName) patch.studentName = cleanName;
    if (previousStudent.userId && r.studentUid !== previousStudent.userId) {
      patch.studentUid = previousStudent.userId;
    }
    if (Object.keys(patch).length > 0) tasks.push({ col: 'examResults', id: r.id, data: patch });
  }

  for (const sub of submissions) {
    if (sub.studentId !== studentId) continue;
    const patch: Record<string, unknown> = {};
    if (nameChanged && sub.studentName !== cleanName) patch.studentName = cleanName;
    if (previousStudent.userId && sub.studentUid !== previousStudent.userId) {
      patch.studentUid = previousStudent.userId;
    }
    if (Object.keys(patch).length > 0) tasks.push({ col: 'homeworkSubmissions', id: sub.id, data: patch });
  }

  if (nameChanged) {
    for (const att of attendance) {
      const idx = att.entries.findIndex((e) => e.studentId === studentId && e.studentName !== cleanName);
      if (idx === -1) continue;
      const nextEntries = att.entries.map((e) =>
        e.studentId === studentId ? { ...e, studentName: cleanName } : e,
      );
      tasks.push({ col: 'attendanceRecords', id: att.id, data: { entries: nextEntries } });
    }
  }

  await safeUpdateMany(tasks);
}

/**
 * Propagates Coordinator edits or status toggles (active/inactive) across
 * emailDirectory, memberAccessCodes, and authored announcements.
 */
export async function propagateCoordinatorUpdate(params: {
  schoolId: string;
  coordinator: PlatformUser;
  nextDisplayName?: string;
  nextStatus?: PlatformUser['status'];
}): Promise<void> {
  const { schoolId, coordinator, nextDisplayName, nextStatus } = params;
  const cleanName = (nextDisplayName ?? coordinator.displayName).trim().slice(0, 120);
  const status = nextStatus ?? coordinator.status;
  const nameChanged = cleanName !== coordinator.displayName.trim();
  const statusChanged = status !== coordinator.status;

  if (statusChanged) {
    if (coordinator.email) {
      await updateDoc(doc(db, 'emailDirectory', emailToKey(coordinator.email)), {
        status: status === 'active' ? 'active' : 'inactive',
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
    if (coordinator.accessCode) {
      await updateDoc(doc(db, 'memberAccessCodes', coordinator.accessCode), {
        status: status === 'active' ? 'active' : 'revoked',
        memberName: cleanName,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  if (nameChanged) {
    const announcements = await fetchSchoolCollection<Announcement>('announcements', schoolId);
    const tasks = announcements
      .filter((a) => a.authorId === coordinator.uid && a.authorName !== cleanName)
      .map((a) => ({ col: 'announcements', id: a.id, data: { authorName: cleanName } }));
    await safeUpdateMany(tasks);
  }
}

/**
 * Propagates Examination edits (name, subjectName, classId, maxMarks, passingMarks)
 * to all associated examResults so Teacher, Coordinator, Principal, and Student
 * portals stay synchronized.
 */
export async function propagateExamUpdate(params: {
  schoolId: string;
  examId: string;
  nextExam: {
    name: string;
    subjectName: string;
    classId: string;
    maxMarks: number;
    passingMarks: number;
  };
}): Promise<void> {
  const { schoolId, examId, nextExam } = params;
  const results = await fetchSchoolCollection<ExamResult>('examResults', schoolId);
  const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  for (const r of results) {
    if (r.examId !== examId) continue;
    const clampedObtained = Math.min(r.obtainedMarks, nextExam.maxMarks);
    const nextGrade = computeLetterGrade(clampedObtained, nextExam.maxMarks, nextExam.passingMarks);
    const changed =
      r.examName !== nextExam.name ||
      r.subjectName !== nextExam.subjectName ||
      r.classId !== nextExam.classId ||
      r.maxMarks !== nextExam.maxMarks ||
      r.passingMarks !== nextExam.passingMarks ||
      r.obtainedMarks !== clampedObtained ||
      r.grade !== nextGrade;
    if (!changed) continue;
    tasks.push({
      col: 'examResults',
      id: r.id,
      data: {
        examName: nextExam.name.slice(0, 140),
        subjectName: nextExam.subjectName.slice(0, 100),
        classId: nextExam.classId,
        maxMarks: nextExam.maxMarks,
        passingMarks: nextExam.passingMarks,
        obtainedMarks: clampedObtained,
        grade: nextGrade,
      },
    });
  }
  await safeUpdateMany(tasks);
}

/**
 * Synchronizes examResults publication status when Principal publishes or
 * unpublishes an exam's results, and backfills missing studentUid bindings
 * so published results become immediately visible in Student Portal.
 */
export async function propagateExamResultsPublication(params: {
  schoolId: string;
  examId: string;
  resultsPublished: boolean;
}): Promise<number> {
  const { schoolId, examId, resultsPublished } = params;
  const [results, students] = await Promise.all([
    fetchSchoolCollection<ExamResult>('examResults', schoolId),
    fetchSchoolCollection<StudentProfile>('students', schoolId),
  ]);
  const studentUidById = new Map<string, string>();
  for (const st of students) {
    if (st.userId) studentUidById.set(st.id, st.userId);
  }

  const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
  for (const r of results) {
    if (r.examId !== examId) continue;
    const targetStatus: ExamResult['status'] = resultsPublished ? 'published' : 'submitted';
    const resolvedUid = r.studentUid || studentUidById.get(r.studentId) || '';
    const patch: Record<string, unknown> = {};
    if (r.status !== targetStatus) patch.status = targetStatus;
    if (resolvedUid && r.studentUid !== resolvedUid) patch.studentUid = resolvedUid;
    if (Object.keys(patch).length > 0) {
      tasks.push({ col: 'examResults', id: r.id, data: patch });
    }
  }
  return safeUpdateMany(tasks);
}

/**
 * Propagates user profile or account access updates made in Profile & Security
 * or Main Head Platform Users across linked role profiles (teachers, students,
 * schools), directories, and access codes.
 */
export async function propagateUserAccountUpdate(params: {
  user: PlatformUser;
  nextDisplayName?: string;
  nextPhone?: string;
  nextRole?: PlatformUser['role'];
  nextSchoolId?: string;
  nextStatus?: PlatformUser['status'];
  isAdminEdit?: boolean;
}): Promise<void> {
  const { user, nextDisplayName, nextPhone, nextRole, nextSchoolId, nextStatus, isAdminEdit } = params;
  const cleanName = (nextDisplayName ?? user.displayName).trim().slice(0, 120);
  const cleanPhone = (nextPhone ?? user.phone ?? '').trim().slice(0, 32);
  const role = nextRole ?? user.role;
  const schoolId = nextSchoolId ?? user.schoolId;
  const status = nextStatus ?? user.status;
  const nameChanged = cleanName !== user.displayName.trim();
  const phoneChanged = cleanPhone !== (user.phone || '').trim();
  const statusChanged = status !== user.status;

  // 1. Sync emailDirectory & memberAccessCodes when admin updates user access
  if (isAdminEdit) {
    if (user.email && role !== 'main_head' && schoolId && schoolId !== 'platform' && schoolId !== 'unassigned') {
      await updateDoc(doc(db, 'emailDirectory', emailToKey(user.email)), {
        displayName: cleanName,
        role,
        schoolId,
        status: status === 'active' ? 'active' : 'inactive',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
    if (user.accessCode) {
      await updateDoc(doc(db, 'memberAccessCodes', user.accessCode), {
        memberName: cleanName,
        status: status === 'active' ? 'active' : 'revoked',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  if (!schoolId || schoolId === 'platform' || schoolId === 'unassigned') return;

  // 2. Principal -> always ensure schools/{schoolId}.principalName matches cleanName (heals pre-existing drift)
  if (role === 'principal' && cleanName) {
    const schoolSnap = await getDoc(doc(db, 'schools', schoolId)).catch(() => null);
    const currentSchoolPrincipalName = schoolSnap?.exists()
      ? String((schoolSnap.data() as School).principalName || '').trim()
      : '';
    if (nameChanged || (schoolSnap?.exists() && currentSchoolPrincipalName !== cleanName)) {
      await updateDoc(doc(db, 'schools', schoolId), {
        principalName: cleanName,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
    if (user.email) {
      await updateDoc(doc(db, 'emailDirectory', emailToKey(user.email)), {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  }

  // 3. Teacher -> sync linked teachers/{id} (and cascade name to dependent docs where permitted)
  if (role === 'teacher' && (cleanName || phoneChanged || statusChanged)) {
    const teachers = await fetchSchoolCollection<TeacherProfile>('teachers', schoolId);
    const matched = teachers.find(
      (t) =>
        t.userId === user.uid ||
        (user.email && t.email.trim().toLowerCase() === user.email.trim().toLowerCase()),
    );
    if (matched) {
      const targetNameDiffers = Boolean(cleanName) && matched.name.trim() !== cleanName;
      const targetPhoneDiffers = (matched.phone || '').trim() !== cleanPhone;
      const patch: Record<string, unknown> = {};
      if (targetNameDiffers) patch.name = cleanName;
      if (phoneChanged && targetPhoneDiffers) patch.phone = cleanPhone;
      if (statusChanged && isAdminEdit) {
        patch.status = status === 'active' ? 'active' : 'inactive';
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(doc(db, 'teachers', matched.id), {
          ...patch,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }

      if (nameChanged || targetNameDiffers) {
        // Teacher itself can update homework, learningMaterials, teacherAttendance (own), announcements (staff);
        // Main Head / Principal can also update classes, subjects, timetablePeriods, memberAccessCodes.
        const tasks: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];
        const [hwList, matList, annList] = await Promise.all([
          fetchSchoolCollection<Homework>('homework', schoolId),
          fetchSchoolCollection<LearningMaterial>('learningMaterials', schoolId),
          fetchSchoolCollection<Announcement>('announcements', schoolId),
        ]);
        for (const hw of hwList) {
          if ((hw.teacherId === matched.id || hw.teacherId === user.uid) && hw.teacherName !== cleanName) {
            tasks.push({ col: 'homework', id: hw.id, data: { teacherName: cleanName } });
          }
        }
        for (const m of matList) {
          if ((m.teacherId === matched.id || m.teacherId === user.uid) && m.teacherName !== cleanName) {
            tasks.push({ col: 'learningMaterials', id: m.id, data: { teacherName: cleanName } });
          }
        }
        for (const a of annList) {
          if (a.authorId === user.uid && a.authorName !== cleanName) {
            tasks.push({ col: 'announcements', id: a.id, data: { authorName: cleanName } });
          }
        }
        if (isAdminEdit) {
          const [clsList, subList, ttList, taList] = await Promise.all([
            fetchSchoolCollection<SchoolClass>('classes', schoolId),
            fetchSchoolCollection<Subject>('subjects', schoolId),
            fetchSchoolCollection<TimetablePeriod>('timetablePeriods', schoolId),
            fetchSchoolCollection<TeacherAttendanceRecord>('teacherAttendance', schoolId),
          ]);
          for (const c of clsList) {
            if (c.classTeacherId === matched.id && c.classTeacherName !== cleanName) {
              tasks.push({ col: 'classes', id: c.id, data: { classTeacherName: cleanName } });
            }
          }
          for (const s of subList) {
            if (s.teacherId === matched.id && s.teacherName !== cleanName) {
              tasks.push({ col: 'subjects', id: s.id, data: { teacherName: cleanName } });
            }
          }
          for (const p of ttList) {
            if (p.teacherId === matched.id && p.teacherName !== cleanName) {
              tasks.push({ col: 'timetablePeriods', id: p.id, data: { teacherName: cleanName } });
            }
          }
          for (const ta of taList) {
            if (ta.teacherId === matched.id && ta.teacherName !== cleanName) {
              tasks.push({ col: 'teacherAttendance', id: ta.id, data: { teacherName: cleanName } });
            }
          }
        }
        await safeUpdateMany(tasks);
      }
    }
  }

  // 4. Student -> sync linked students/{id} (and cascade name if admin edit)
  if (role === 'student' && (cleanName || statusChanged)) {
    let matched: (StudentProfile & { id: string }) | undefined;
    try {
      const snap = isAdminEdit
        ? await getDocs(query(collection(db, 'students'), where('schoolId', '==', schoolId)))
        : await getDocs(
            query(
              collection(db, 'students'),
              where('schoolId', '==', schoolId),
              where('userId', '==', user.uid),
            ),
          );
      matched = snap.docs
        .map((d) => ({ ...(d.data() as StudentProfile), id: d.id }))
        .find(
          (s) =>
            s.userId === user.uid ||
            (user.email && s.email && s.email.trim().toLowerCase() === user.email.trim().toLowerCase()),
        );
    } catch {
      matched = undefined;
    }

    if (matched) {
      const targetNameDiffers = Boolean(cleanName) && matched.name.trim() !== cleanName;
      const patch: Record<string, unknown> = {};
      if (targetNameDiffers) patch.name = cleanName;
      if (statusChanged && isAdminEdit) {
        patch.status = status === 'active' ? 'active' : 'inactive';
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(doc(db, 'students', matched.id), {
          ...patch,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      if ((nameChanged || targetNameDiffers) && isAdminEdit) {
        await propagateStudentUpdate({
          schoolId,
          previousStudent: matched,
          nextStudent: {
            name: cleanName,
            email: matched.email || user.email,
            classId: matched.classId,
            className: matched.className,
            section: matched.section,
            accessCode: matched.accessCode || '',
            status: status === 'active' ? 'active' : 'inactive',
          },
        });
      }
    }
  }

  // 5. Staff announcements authorName sync for principal/coordinator self-edits
  if ((role === 'principal' || role === 'coordinator') && nameChanged) {
    const anns = await fetchSchoolCollection<Announcement>('announcements', schoolId);
    const tasks = anns
      .filter((a) => a.authorId === user.uid && a.authorName !== cleanName)
      .map((a) => ({ col: 'announcements', id: a.id, data: { authorName: cleanName } }));
    await safeUpdateMany(tasks);
  }
}
