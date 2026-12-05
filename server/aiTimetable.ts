import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { doesTeacherMatchSubject, normalizeSubjectToken } from '../src/lib/subjectMatching.ts';

export interface AiTimetableSlotInput {
  periodNumber: number;
  label: string;
  startTime: string;
  endTime: string;
  isBreak?: boolean;
}

export interface AiTimetableClassInput {
  id: string;
  name: string;
  code: string;
  classTeacherId?: string;
  roomId?: string;
  roomName?: string;
}

export interface AiTimetableSubjectInput {
  id: string;
  name: string;
  code: string;
  classId: string;
  className?: string;
  teacherId?: string;
  teacherName?: string;
}

export interface AiTimetableTeacherInput {
  id: string;
  name: string;
  staffId?: string;
  subjects?: string[];
  assignedClassIds?: string[];
  status?: string;
}

export interface AiTimetableRoomInput {
  id: string;
  name: string;
  roomNumber?: string;
  roomType?: string;
  capacity?: number;
}

export interface AiTimetableBusySlotInput {
  classId: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  teacherId?: string;
  roomId?: string;
}

export interface AiWeeklySubjectQuotaInput {
  subjectName: string;
  periodsPerWeek: number;
}

export interface AiTimetableRequestPayload {
  schoolName?: string;
  workingDays: string[];
  periodSchedule: AiTimetableSlotInput[];
  targetClasses: AiTimetableClassInput[];
  subjects: AiTimetableSubjectInput[];
  teachers: AiTimetableTeacherInput[];
  rooms: AiTimetableRoomInput[];
  existingOtherClassPeriods?: AiTimetableBusySlotInput[];
  weeklySubjectQuotas?: AiWeeklySubjectQuotaInput[];
  customInstructions?: string;
}

export interface AiGeneratedPeriodItem {
  classId: string;
  className: string;
  dayOfWeek: string;
  periodNumber: number;
  startTime: string;
  endTime: string;
  isBreak: false;
  subjectId: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  roomId: string;
  roomName: string;
}

export interface AiTimetableGenerationResult {
  summary: string;
  periods: AiGeneratedPeriodItem[];
}

export class AiTimetableHttpError extends Error {
  statusCode: number;
  errorStatus: string;

  constructor(statusCode: number, errorStatus: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.errorStatus = errorStatus;
  }
}

const VALID_DAYS = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
const TIMETABLE_MODELS = [
  { name: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
  { name: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
] as const;

function parseHHMMToMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

function normalizeSchoolDayMinutes(hhmm?: string): number | null {
  const mins = parseHHMMToMinutes(hhmm);
  if (mins === null) return null;
  return mins >= 60 && mins < 7 * 60 ? mins + 12 * 60 : mins;
}

function formatMinutesAsHHMM(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function timesOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  const a1 = normalizeSchoolDayMinutes(s1);
  const b1 = normalizeSchoolDayMinutes(e1);
  const a2 = normalizeSchoolDayMinutes(s2);
  const b2 = normalizeSchoolDayMinutes(e2);
  if (a1 !== null && b1 !== null && a2 !== null && b2 !== null) {
    return a1 < b2 && a2 < b1;
  }
  return s1 < e2 && s2 < e1;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    throw new AiTimetableHttpError(
      503,
      'API_KEY_MISSING',
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in AI Studio Settings > Secrets (or your hosting Environment Variables).',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientHighDemandError(msg: string): boolean {
  return /500|502|503|504|UNAVAILABLE|INTERNAL|high demand|overloaded|temporarily|timeout|timed out|ECONNRESET|ETIMEDOUT|fetch failed|network|aborted/i.test(
    msg,
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!isTransientHighDemandError(msg) || attempt === maxAttempts) break;
      const backoffMs = 500 * attempt;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastError;
}

interface ResolvedCandidateSubject {
  sub: AiTimetableSubjectInput;
  key: string;
  weeklyQuota: number | null; // null = Auto, 0 = Skip, >=1 = exact weekly periods
}

export async function generateAiTimetable(
  payload: AiTimetableRequestPayload,
): Promise<AiTimetableGenerationResult> {
  const workingDays = Array.isArray(payload.workingDays)
    ? payload.workingDays.filter((d) => typeof d === 'string' && VALID_DAYS.has(d))
    : [];
  const targetClasses = Array.isArray(payload.targetClasses) ? payload.targetClasses.slice(0, 30) : [];
  const allSubjects = Array.isArray(payload.subjects) ? payload.subjects.slice(0, 400) : [];
  const allTeachers = Array.isArray(payload.teachers)
    ? payload.teachers.filter((t) => t && t.id && t.name && t.status !== 'inactive').slice(0, 200)
    : [];
  const rawRooms = Array.isArray(payload.rooms) ? payload.rooms.slice(0, 100) : [];
  const classroomOnly = rawRooms.filter((r) => !r.roomType || r.roomType === 'classroom');
  const allRooms = classroomOnly.length > 0 ? classroomOnly : rawRooms;
  const rawSchedule = Array.isArray(payload.periodSchedule) ? payload.periodSchedule : [];
  let prevSlotEndMins: number | null = null;
  const teachingSlots = rawSchedule
    .filter((s) => s && !s.isBreak && Number(s.periodNumber) >= 1 && Number(s.periodNumber) <= 12)
    .sort((a, b) => Number(a.periodNumber) - Number(b.periodNumber))
    .map((slot, idx) => {
      let sMins = normalizeSchoolDayMinutes(slot.startTime);
      if (sMins !== null && prevSlotEndMins !== null && sMins < prevSlotEndMins && sMins + 720 >= prevSlotEndMins && sMins + 720 < 1440) {
        sMins += 720;
      }
      let eMins = normalizeSchoolDayMinutes(slot.endTime);
      if (eMins !== null && sMins !== null && eMins <= sMins && eMins + 720 > sMins && eMins + 720 < 1440) {
        eMins += 720;
      }
      if (eMins !== null) prevSlotEndMins = eMins;
      return {
        ...slot,
        // Guarantee teaching period numbers always start strictly at 1 (1..N)
        // and afternoon 12-hour strings (e.g. "01:15") normalize to 24-hour ("13:15")
        periodNumber: idx + 1,
        startTime: sMins !== null ? formatMinutesAsHHMM(sMins) : slot.startTime,
        endTime: eMins !== null ? formatMinutesAsHHMM(eMins) : slot.endTime,
      };
    });
  const busyOtherSlots = Array.isArray(payload.existingOtherClassPeriods)
    ? payload.existingOtherClassPeriods.slice(0, 600)
    : [];

  const weeklyQuotas: AiWeeklySubjectQuotaInput[] = Array.isArray(payload.weeklySubjectQuotas)
    ? payload.weeklySubjectQuotas
        .filter(
          (q) =>
            q &&
            typeof q.subjectName === 'string' &&
            q.subjectName.trim().length > 0 &&
            typeof q.periodsPerWeek === 'number' &&
            Number.isFinite(q.periodsPerWeek) &&
            q.periodsPerWeek >= 0,
        )
        .map((q) => ({
          subjectName: q.subjectName.trim().slice(0, 100),
          periodsPerWeek: Math.min(60, Math.round(q.periodsPerWeek)),
        }))
    : [];

  if (workingDays.length === 0) {
    throw new AiTimetableHttpError(400, 'INVALID_ARGUMENT', 'At least one working day is required.');
  }
  if (targetClasses.length === 0) {
    throw new AiTimetableHttpError(400, 'INVALID_ARGUMENT', 'Select at least one class to generate a timetable.');
  }
  if (teachingSlots.length === 0) {
    throw new AiTimetableHttpError(
      400,
      'INVALID_ARGUMENT',
      'No teaching period slots are configured in School Settings.',
    );
  }
  if (allSubjects.length === 0 && allTeachers.length === 0) {
    throw new AiTimetableHttpError(
      400,
      'INVALID_ARGUMENT',
      'Add teachers and subjects to your school before generating an AI timetable.',
    );
  }

  const ai = getGeminiClient();

  const teacherMap = new Map(allTeachers.map((t) => [t.id, t]));
  const roomMap = new Map(allRooms.map((r) => [r.id, r]));
  const totalWeeklySlotsPerClass = workingDays.length * teachingSlots.length;

  const findWeeklyQuotaForSubject = (subName: string, subCode?: string): number | null => {
    if (weeklyQuotas.length === 0) return null;
    const exact = weeklyQuotas.find((q) => q.subjectName.toLowerCase() === subName.toLowerCase());
    if (exact) return exact.periodsPerWeek;
    const normMatch = weeklyQuotas.find(
      (q) =>
        normalizeSubjectToken(q.subjectName) === normalizeSubjectToken(subName) ||
        doesTeacherMatchSubject([q.subjectName], subName, subCode),
    );
    return normMatch ? normMatch.periodsPerWeek : null;
  };

  // Fallback global unique subjects when a class has no dedicated subjects or assigned teachers
  const fallbackSubjectsFromTeachers: AiTimetableSubjectInput[] = [];
  if (allSubjects.length === 0) {
    const seenSubNames = new Set<string>();
    for (const tch of allTeachers) {
      for (const sName of tch.subjects || []) {
        const clean = sName.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seenSubNames.has(key)) continue;
        seenSubNames.add(key);
        fallbackSubjectsFromTeachers.push({
          id: '',
          name: clean,
          code: '',
          classId: '',
          teacherId: tch.id,
          teacherName: tch.name,
        });
      }
    }
  }

  const buildCandidatesForClass = (cls: AiTimetableClassInput): ResolvedCandidateSubject[] => {
    const dedicatedSubs = allSubjects.filter((s) => s.classId === cls.id);
    const classAssignedTeachers = allTeachers.filter(
      (t) => Array.isArray(t.assignedClassIds) && t.assignedClassIds.includes(cls.id),
    );

    const merged: AiTimetableSubjectInput[] = [...dedicatedSubs];
    for (const tch of classAssignedTeachers) {
      for (const sName of tch.subjects || []) {
        const clean = sName.trim();
        if (!clean) continue;
        const alreadyIn = merged.some((existing) =>
          doesTeacherMatchSubject([clean], existing.name, existing.code),
        );
        if (!alreadyIn) {
          merged.push({
            id: '',
            name: clean,
            code: '',
            classId: cls.id,
            className: cls.name,
            teacherId: tch.id,
            teacherName: tch.name,
          });
        }
      }
    }

    const baseList =
      merged.length > 0
        ? merged
        : allSubjects.length > 0
          ? Array.from(new Map(allSubjects.map((s) => [s.name.toLowerCase(), s])).values())
          : fallbackSubjectsFromTeachers.length > 0
            ? fallbackSubjectsFromTeachers
            : [{ id: '', name: 'General Study', code: '', classId: cls.id, teacherId: '', teacherName: '' }];

    const resolved: ResolvedCandidateSubject[] = baseList.map((sub) => ({
      sub,
      key: normalizeSubjectToken(sub.name) || sub.name.toLowerCase(),
      weeklyQuota: findWeeklyQuotaForSubject(sub.name, sub.code),
    }));

    // Exclude explicitly 0-period subjects unless every subject was set to 0
    const nonZero = resolved.filter((r) => r.weeklyQuota !== 0);
    return nonZero.length > 0 ? nonZero : resolved;
  };

  const classCandidatesList = targetClasses.map((cls) => buildCandidatesForClass(cls));

  // Precompute preferred teacher per (class, candidateSubject) for compact prompt hints
  const getPreferredTeacherForCandidate = (
    cls: AiTimetableClassInput,
    sub: AiTimetableSubjectInput,
  ): AiTimetableTeacherInput | undefined => {
    if (sub.teacherId && teacherMap.has(sub.teacherId)) return teacherMap.get(sub.teacherId);
    if (sub.teacherName) {
      const byName = allTeachers.find((t) => t.name.toLowerCase() === sub.teacherName!.toLowerCase());
      if (byName) return byName;
    }
    return (
      allTeachers.find(
        (t) =>
          Array.isArray(t.assignedClassIds) &&
          t.assignedClassIds.includes(cls.id) &&
          doesTeacherMatchSubject(t.subjects, sub.name, sub.code),
      ) ||
      allTeachers.find(
        (t) =>
          (!Array.isArray(t.assignedClassIds) || t.assignedClassIds.length === 0) &&
          doesTeacherMatchSubject(t.subjects, sub.name, sub.code),
      )
    );
  };

  // Compact teacher index (only teachers referenced by target classes)
  const teacherShortTag = new Map<string, string>();
  let tTagCounter = 0;
  const getTeacherTag = (tid?: string): string => {
    if (!tid) return '';
    let existing = teacherShortTag.get(tid);
    if (!existing) {
      existing = `T${tTagCounter++}`;
      teacherShortTag.set(tid, existing);
    }
    return existing;
  };

  const compactClassesPrompt = targetClasses.map((cls, cIdx) => ({
    c: cIdx,
    name: cls.code || cls.name,
    subs: classCandidatesList[cIdx].map((cand, sIdx) => {
      const prefTch = getPreferredTeacherForCandidate(cls, cand.sub);
      const entry: { s: number; name: string; t?: string; wk?: number } = {
        s: sIdx,
        name: cand.sub.name,
      };
      if (prefTch) entry.t = getTeacherTag(prefTch.id);
      if (cand.weeklyQuota !== null) entry.wk = cand.weeklyQuota;
      return entry;
    }),
  }));

  // Map existing busy slots for ONLY the teachers used in targetClasses into compact [teacherTag, dayIdx, slotIdx]
  const compactBusyTeachers: Array<[string, number, number]> = [];
  for (const b of busyOtherSlots) {
    if (!b.teacherId || !teacherShortTag.has(b.teacherId)) continue;
    const dIdx = workingDays.indexOf(b.dayOfWeek);
    if (dIdx < 0) continue;
    const tTag = teacherShortTag.get(b.teacherId)!;
    for (let sIdx = 0; sIdx < teachingSlots.length; sIdx += 1) {
      if (timesOverlap(teachingSlots[sIdx].startTime, teachingSlots[sIdx].endTime, b.startTime, b.endTime)) {
        compactBusyTeachers.push([tTag, dIdx, sIdx]);
      }
    }
  }

  const customInstructions =
    typeof payload.customInstructions === 'string' ? payload.customInstructions.trim().slice(0, 400) : '';

  const systemInstruction = [
    'You are a fast, exact school timetable scheduler.',
    'Return ONLY JSON matching the schema.',
    'Output format: schedules array has one item per class c (0..C-1).',
    `Each item has days: an array of exactly ${workingDays.length} arrays (one per working day).`,
    `Each day array has exactly ${teachingSlots.length} integers representing subject indices s from that class's subs list, strictly in order from Period 1 (index 0) to Period ${teachingSlots.length} (index ${teachingSlots.length - 1}).`,
    'Rules:',
    '1. If a subject has "wk" (weekly periods quota), schedule that exact subject index s EXACTLY wk times across the entire week for that class.',
    '2. Fill remaining slots evenly with subjects that do not have "wk".',
    '3. Avoid scheduling the same teacher tag "t" in two different classes at the same (dayIndex, periodIndex), and avoid busyTeachers [t, dayIndex, periodIndex].',
    '4. Avoid consecutive identical subjects in a day when possible.',
    '5. Keep summary to 1 concise sentence.',
  ].join('\n');

  const compactInput = {
    days: workingDays.length,
    periods: teachingSlots.length,
    classes: compactClassesPrompt,
    ...(compactBusyTeachers.length > 0 ? { busyTeachers: compactBusyTeachers } : {}),
    ...(customInstructions ? { pref: customInstructions } : {}),
  };

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      summary: {
        type: Type.STRING,
        description: '1 concise sentence summarizing the balanced weekly schedule.',
      },
      schedules: {
        type: Type.ARRAY,
        description: 'Compact integer subject-index matrix per class, starting strictly from Period 1.',
        items: {
          type: Type.OBJECT,
          properties: {
            c: { type: Type.INTEGER },
            days: {
              type: Type.ARRAY,
              items: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
            },
          },
          required: ['c', 'days'],
        },
      },
    },
    required: ['summary', 'schedules'],
  };

  let rawText = '';
  let lastModelError: unknown = null;

  for (let i = 0; i < TIMETABLE_MODELS.length; i++) {
    const modelCfg = TIMETABLE_MODELS[i];
    try {
      const response = await callWithRetry(
        () =>
          withTimeout(
            ai.models.generateContent({
              model: modelCfg.name,
              contents: `Build compact weekly timetable matrices:\n${JSON.stringify(compactInput)}`,
              config: {
                systemInstruction,
                thinkingConfig: { thinkingLevel: modelCfg.thinkingLevel },
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
            25000,
            `Model ${modelCfg.name}`,
          ),
        2,
      );
      const candidateText = (response.text ?? '').trim();
      if (candidateText) {
        rawText = candidateText;
        lastModelError = null;
        break;
      }
      lastModelError = new Error(`Model ${modelCfg.name} returned an empty response.`);
    } catch (err) {
      lastModelError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401|API key/i.test(msg)) {
        throw new AiTimetableHttpError(
          403,
          'PERMISSION_DENIED',
          'Gemini API key was rejected. Please verify your API key in Settings > Secrets.',
        );
      }
      if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
        throw new AiTimetableHttpError(
          429,
          'RESOURCE_EXHAUSTED',
          'Gemini API quota limit reached. Please wait a moment or check your billing/quota in Settings > Secrets.',
        );
      }
      const canFallback = isTransientHighDemandError(msg) || /NOT_FOUND|404/i.test(msg);
      if (!canFallback || i === TIMETABLE_MODELS.length - 1) {
        break;
      }
    }
  }

  if (!rawText && lastModelError) {
    const msg = lastModelError instanceof Error ? lastModelError.message : String(lastModelError);
    if (/503|UNAVAILABLE|high demand|overloaded|timed out/i.test(msg)) {
      throw new AiTimetableHttpError(
        503,
        'UNAVAILABLE',
        'AI timetable service is experiencing temporary high demand. Please wait a few seconds and try again.',
      );
    }
    if (/NOT_FOUND|404/i.test(msg)) {
      throw new AiTimetableHttpError(
        502,
        'MODEL_NOT_FOUND',
        'Configured AI model is temporarily unavailable. Please try again shortly.',
      );
    }
    throw new AiTimetableHttpError(
      502,
      'UPSTREAM_ERROR',
      'Unable to reach the AI timetable service right now. Please wait a moment and try again.',
    );
  }

  let parsed: { summary?: string; schedules?: Array<{ c?: number; days?: number[][] }> };
  try {
    parsed = JSON.parse(extractJsonText(rawText));
  } catch {
    throw new AiTimetableHttpError(
      502,
      'INVALID_MODEL_RESPONSE',
      'AI returned an unreadable response format. Please click Generate Timetable again.',
    );
  }

  // Extract raw matrix proposed by AI: proposedMatrix[cIdx][dayIdx][slotIdx] = candidateIndex | null
  const proposedMatrix: Array<Array<Array<number | null>>> = targetClasses.map(() =>
    workingDays.map(() => teachingSlots.map(() => null)),
  );
  const rawSchedules = Array.isArray(parsed?.schedules) ? parsed.schedules : [];
  for (let idx = 0; idx < rawSchedules.length; idx += 1) {
    const entry = rawSchedules[idx];
    const cIdx =
      typeof entry?.c === 'number' &&
      Number.isInteger(entry.c) &&
      entry.c >= 0 &&
      entry.c < targetClasses.length
        ? entry.c
        : idx < targetClasses.length
          ? idx
          : -1;
    if (cIdx < 0) continue;
    const cands = classCandidatesList[cIdx];
    const daysArr = Array.isArray(entry?.days) ? entry.days : [];
    for (let dIdx = 0; dIdx < Math.min(workingDays.length, daysArr.length); dIdx += 1) {
      const dayRow = Array.isArray(daysArr[dIdx]) ? daysArr[dIdx] : [];
      for (let sIdx = 0; sIdx < Math.min(teachingSlots.length, dayRow.length); sIdx += 1) {
        const val = dayRow[sIdx];
        if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val < cands.length) {
          proposedMatrix[cIdx][dIdx][sIdx] = val;
        }
      }
    }
  }

  // Track teacher & room reservations globally across busyOtherSlots + all generated slots
  interface SlotAssignment {
    candIdx: number;
    sub: AiTimetableSubjectInput;
    teacher: AiTimetableTeacherInput | undefined;
    room: AiTimetableRoomInput | undefined;
  }

  // busyTeacherMap key: `${dayIdx}::${slotIdx}::${teacherId}` -> ownerClassIdx (-1 = other class)
  const teacherSlotOwner = new Map<string, number>();
  const roomSlotOwner = new Map<string, number>();

  for (const b of busyOtherSlots) {
    const dIdx = workingDays.indexOf(b.dayOfWeek);
    if (dIdx < 0) continue;
    for (let sIdx = 0; sIdx < teachingSlots.length; sIdx += 1) {
      if (!timesOverlap(teachingSlots[sIdx].startTime, teachingSlots[sIdx].endTime, b.startTime, b.endTime)) {
        continue;
      }
      if (b.teacherId) teacherSlotOwner.set(`${dIdx}::${sIdx}::${b.teacherId}`, -1);
      if (b.roomId) roomSlotOwner.set(`${dIdx}::${sIdx}::${b.roomId}`, -1);
    }
  }

  const isTeacherFree = (tid: string, dIdx: number, sIdx: number, ignoreClassIdx?: number): boolean => {
    const owner = teacherSlotOwner.get(`${dIdx}::${sIdx}::${tid}`);
    return owner === undefined || (ignoreClassIdx !== undefined && owner === ignoreClassIdx);
  };

  const reserveTeacher = (tid: string | undefined, dIdx: number, sIdx: number, cIdx: number) => {
    if (tid) teacherSlotOwner.set(`${dIdx}::${sIdx}::${tid}`, cIdx);
  };

  const releaseTeacher = (tid: string | undefined, dIdx: number, sIdx: number, cIdx: number) => {
    if (!tid) return;
    const k = `${dIdx}::${sIdx}::${tid}`;
    if (teacherSlotOwner.get(k) === cIdx) teacherSlotOwner.delete(k);
  };

  const findEligibleFreeTeacher = (
    cls: AiTimetableClassInput,
    sub: AiTimetableSubjectInput,
    dIdx: number,
    sIdx: number,
    ignoreClassIdx?: number,
  ): AiTimetableTeacherInput | undefined => {
    const explicit =
      (sub.teacherId ? teacherMap.get(sub.teacherId) : undefined) ||
      (sub.teacherName
        ? allTeachers.find((t) => t.name.toLowerCase() === sub.teacherName!.toLowerCase())
        : undefined);
    if (explicit && isTeacherFree(explicit.id, dIdx, sIdx, ignoreClassIdx)) {
      return explicit;
    }
    const classScoped = allTeachers.find(
      (t) =>
        isTeacherFree(t.id, dIdx, sIdx, ignoreClassIdx) &&
        Array.isArray(t.assignedClassIds) &&
        t.assignedClassIds.includes(cls.id) &&
        doesTeacherMatchSubject(t.subjects, sub.name, sub.code),
    );
    if (classScoped) return classScoped;
    return allTeachers.find(
      (t) =>
        isTeacherFree(t.id, dIdx, sIdx, ignoreClassIdx) &&
        (!Array.isArray(t.assignedClassIds) || t.assignedClassIds.length === 0) &&
        doesTeacherMatchSubject(t.subjects, sub.name, sub.code),
    );
  };

  const pickRoom = (cls: AiTimetableClassInput, dIdx: number, sIdx: number, cIdx: number) => {
    const defRoom = cls.roomId ? roomMap.get(cls.roomId) : undefined;
    if (defRoom) {
      const k = `${dIdx}::${sIdx}::${defRoom.id}`;
      const owner = roomSlotOwner.get(k);
      if (owner === undefined || owner === cIdx) {
        roomSlotOwner.set(k, cIdx);
        return defRoom;
      }
    }
    const freeRoom = allRooms.find((r) => {
      const owner = roomSlotOwner.get(`${dIdx}::${sIdx}::${r.id}`);
      return owner === undefined || owner === cIdx;
    });
    if (freeRoom) roomSlotOwner.set(`${dIdx}::${sIdx}::${freeRoom.id}`, cIdx);
    return freeRoom;
  };

  // Build final grid[cIdx][dIdx][sIdx]
  const grid: Array<Array<Array<SlotAssignment | null>>> = targetClasses.map(() =>
    workingDays.map(() => teachingSlots.map(() => null)),
  );
  const classCandCounts: number[][] = classCandidatesList.map((cands) => cands.map(() => 0));
  const classDayCandCounts: number[][][] = classCandidatesList.map((cands) =>
    workingDays.map(() => cands.map(() => 0)),
  );

  const hasAutoCandidate = (cIdx: number) =>
    classCandidatesList[cIdx].some((cand) => cand.weeklyQuota === null);

  // Step 1: Place AI proposals (respecting teacher availability & weekly quota caps)
  for (let dIdx = 0; dIdx < workingDays.length; dIdx += 1) {
    for (let sIdx = 0; sIdx < teachingSlots.length; sIdx += 1) {
      for (let cIdx = 0; cIdx < targetClasses.length; cIdx += 1) {
        const proposedIdx = proposedMatrix[cIdx][dIdx][sIdx];
        if (proposedIdx === null) continue;
        const cls = targetClasses[cIdx];
        const cand = classCandidatesList[cIdx][proposedIdx];
        if (!cand) continue;
        // Skip if this subject already reached its explicit weekly quota
        if (cand.weeklyQuota !== null && classCandCounts[cIdx][proposedIdx] >= cand.weeklyQuota) {
          continue;
        }
        const teacher = findEligibleFreeTeacher(cls, cand.sub, dIdx, sIdx);
        // Only lock in AI's proposal directly if the subject's teacher is free (or no teacher exists for it)
        const hasAnyMatchingTeacher = Boolean(getPreferredTeacherForCandidate(cls, cand.sub));
        if (hasAnyMatchingTeacher && !teacher) continue;

        const room = pickRoom(cls, dIdx, sIdx, cIdx);
        reserveTeacher(teacher?.id, dIdx, sIdx, cIdx);
        grid[cIdx][dIdx][sIdx] = { candIdx: proposedIdx, sub: cand.sub, teacher, room };
        classCandCounts[cIdx][proposedIdx] += 1;
        classDayCandCounts[cIdx][dIdx][proposedIdx] += 1;
      }
    }
  }

  // Step 2: Fill every remaining empty slot strictly from Period 1..N, prioritizing under-quota subjects first
  for (let cIdx = 0; cIdx < targetClasses.length; cIdx += 1) {
    const cls = targetClasses[cIdx];
    const cands = classCandidatesList[cIdx];
    const allowAuto = hasAutoCandidate(cIdx);

    for (let dIdx = 0; dIdx < workingDays.length; dIdx += 1) {
      for (let sIdx = 0; sIdx < teachingSlots.length; sIdx += 1) {
        if (grid[cIdx][dIdx][sIdx]) continue;

        const prevCand = sIdx > 0 ? grid[cIdx][dIdx][sIdx - 1]?.candIdx : -1;
        const nextCand = sIdx + 1 < teachingSlots.length ? grid[cIdx][dIdx][sIdx + 1]?.candIdx : -1;

        let best: { candIdx: number; teacher: AiTimetableTeacherInput | undefined; score: number } | null = null;

        for (let k = 0; k < cands.length; k += 1) {
          const cand = cands[k];
          const usedWeek = classCandCounts[cIdx][k];
          const usedDay = classDayCandCounts[cIdx][dIdx][k];
          const underQuota = cand.weeklyQuota !== null && usedWeek < cand.weeklyQuota;
          const overOrAtQuota = cand.weeklyQuota !== null && usedWeek >= cand.weeklyQuota;

          // Strongly avoid exceeding explicit weekly quotas when other candidates exist
          if (overOrAtQuota && allowAuto) continue;

          const teacher = findEligibleFreeTeacher(cls, cand.sub, dIdx, sIdx);
          const adjacent = prevCand === k || nextCand === k;

          let score = 0;
          if (!teacher) score += 2000;
          if (overOrAtQuota) score += 1500;
          if (underQuota) score -= 500 + (cand.weeklyQuota! - usedWeek) * 40;
          if (adjacent) score += 120;
          score += usedDay * 45 + usedWeek * 12 + ((k + sIdx + dIdx + cIdx) % Math.max(1, cands.length));

          if (!best || score < best.score) {
            best = { candIdx: k, teacher, score };
          }
        }

        const pickedIdx = best ? best.candIdx : 0;
        const pickedCand = cands[pickedIdx];
        const pickedTeacher = best?.teacher;
        const pickedRoom = pickRoom(cls, dIdx, sIdx, cIdx);
        reserveTeacher(pickedTeacher?.id, dIdx, sIdx, cIdx);
        grid[cIdx][dIdx][sIdx] = {
          candIdx: pickedIdx,
          sub: pickedCand.sub,
          teacher: pickedTeacher,
          room: pickedRoom,
        };
        classCandCounts[cIdx][pickedIdx] += 1;
        classDayCandCounts[cIdx][dIdx][pickedIdx] += 1;
      }
    }
  }

  // Step 3: Exact Weekly Quota Reconciliation Pass (guarantees Physics=2, Chemistry=2, etc. whenever feasible)
  for (let cIdx = 0; cIdx < targetClasses.length; cIdx += 1) {
    const cls = targetClasses[cIdx];
    const cands = classCandidatesList[cIdx];

    // Calculate if total requested explicit quotas fit within totalWeeklySlotsPerClass
    let quotaDeficitBudget = totalWeeklySlotsPerClass;
    for (let k = 0; k < cands.length; k += 1) {
      const q = cands[k].weeklyQuota;
      if (q === null || q <= 0) continue;
      const target = Math.min(q, quotaDeficitBudget);
      quotaDeficitBudget = Math.max(0, quotaDeficitBudget - target);

      while (classCandCounts[cIdx][k] < target) {
        // Find best replaceable slot in this class where k's teacher is free
        let bestSlot: { dIdx: number; sIdx: number; teacher: AiTimetableTeacherInput | undefined; score: number } | null = null;

        for (let dIdx = 0; dIdx < workingDays.length; dIdx += 1) {
          for (let sIdx = 0; sIdx < teachingSlots.length; sIdx += 1) {
            const cur = grid[cIdx][dIdx][sIdx];
            if (!cur || cur.candIdx === k) continue;
            const curCand = cands[cur.candIdx];
            // Never steal from another subject that is at or below its own explicit quota
            if (curCand.weeklyQuota !== null && classCandCounts[cIdx][cur.candIdx] <= curCand.weeklyQuota) {
              continue;
            }
            const candidateTeacher = findEligibleFreeTeacher(cls, cands[k].sub, dIdx, sIdx, cIdx);
            const hasMatchingTeacher = Boolean(getPreferredTeacherForCandidate(cls, cands[k].sub));
            if (hasMatchingTeacher && !candidateTeacher) continue;

            const prevSame = sIdx > 0 && grid[cIdx][dIdx][sIdx - 1]?.candIdx === k;
            const nextSame = sIdx + 1 < teachingSlots.length && grid[cIdx][dIdx][sIdx + 1]?.candIdx === k;
            const dayUsed = classDayCandCounts[cIdx][dIdx][k];
            const donorSurplus = classCandCounts[cIdx][cur.candIdx];

            const score =
              (prevSame || nextSame ? 150 : 0) +
              dayUsed * 80 -
              donorSurplus * 15 +
              sIdx;

            if (!bestSlot || score < bestSlot.score) {
              bestSlot = { dIdx, sIdx, teacher: candidateTeacher, score };
            }
          }
        }

        if (!bestSlot) break;

        const { dIdx, sIdx, teacher } = bestSlot;
        const old = grid[cIdx][dIdx][sIdx]!;
        releaseTeacher(old.teacher?.id, dIdx, sIdx, cIdx);
        classCandCounts[cIdx][old.candIdx] -= 1;
        classDayCandCounts[cIdx][dIdx][old.candIdx] -= 1;

        reserveTeacher(teacher?.id, dIdx, sIdx, cIdx);
        grid[cIdx][dIdx][sIdx] = {
          candIdx: k,
          sub: cands[k].sub,
          teacher,
          room: old.room,
        };
        classCandCounts[cIdx][k] += 1;
        classDayCandCounts[cIdx][dIdx][k] += 1;
      }
    }
  }

  // Expand final grid into normalized AiGeneratedPeriodItem[] strictly ordered from Period 1..N
  const normalizedPeriods: AiGeneratedPeriodItem[] = [];
  for (let cIdx = 0; cIdx < targetClasses.length; cIdx += 1) {
    const cls = targetClasses[cIdx];
    for (let dIdx = 0; dIdx < workingDays.length; dIdx += 1) {
      const dayOfWeek = workingDays[dIdx];
      for (let sIdx = 0; sIdx < teachingSlots.length; sIdx += 1) {
        const slotCfg = teachingSlots[sIdx];
        const cell = grid[cIdx][dIdx][sIdx];
        if (!cell) continue;
        normalizedPeriods.push({
          classId: cls.id,
          className: cls.name.slice(0, 80),
          dayOfWeek,
          periodNumber: Number(slotCfg.periodNumber),
          startTime: slotCfg.startTime,
          endTime: slotCfg.endTime,
          isBreak: false,
          subjectId: cell.sub.id || '',
          subjectName: cell.sub.name.slice(0, 100),
          teacherId: cell.teacher?.id || '',
          teacherName: (cell.teacher?.name || '').slice(0, 120),
          roomId: cell.room?.id || '',
          roomName: (cell.room?.name || '').slice(0, 80),
        });
      }
    }
  }

  const baseSummary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : `Generated ${normalizedPeriods.length} conflict-checked periods starting from Period 1 across ${targetClasses.length} ${targetClasses.length === 1 ? 'class' : 'classes'}.`;

  return {
    summary: baseSummary.slice(0, 400),
    periods: normalizedPeriods,
  };
}
