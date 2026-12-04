import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { doesTeacherMatchSubject } from '../src/lib/subjectMatching.js';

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

export interface AiTimetableRequestPayload {
  schoolName?: string;
  workingDays: string[];
  periodSchedule: AiTimetableSlotInput[];
  targetClasses: AiTimetableClassInput[];
  subjects: AiTimetableSubjectInput[];
  teachers: AiTimetableTeacherInput[];
  rooms: AiTimetableRoomInput[];
  existingOtherClassPeriods?: AiTimetableBusySlotInput[];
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
const TIMETABLE_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

function timesOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  return s1 < e2 && s2 < e1;
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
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
  return /500|502|503|504|UNAVAILABLE|INTERNAL|high demand|overloaded|temporarily|timeout|ECONNRESET|ETIMEDOUT|fetch failed|network/i.test(
    msg,
  );
}

async function callWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!isTransientHighDemandError(msg) || attempt === maxAttempts) break;
      const backoffMs = 800 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastError;
}

function resolveDayOfWeek(raw: unknown, workingDays: string[]): string | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    if (raw >= 1 && raw <= workingDays.length) return workingDays[raw - 1];
    return null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (workingDays.includes(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  const exactCi = workingDays.find((d) => d.toLowerCase() === lower);
  if (exactCi) return exactCi;

  const alpha = lower.replace(/[^a-z]/g, '');
  if (alpha.length >= 2) {
    const prefixMatch = workingDays.find((d) => d.toLowerCase().startsWith(alpha.slice(0, 3)));
    if (prefixMatch) return prefixMatch;
  }

  const asNum = Number.parseInt(trimmed, 10);
  if (Number.isInteger(asNum) && asNum >= 1 && asNum <= workingDays.length) {
    return workingDays[asNum - 1];
  }
  return null;
}

function resolvePeriodNumber(
  raw: unknown,
  slotByPeriodNumber: Map<number, AiTimetableSlotInput>,
  teachingSlots: AiTimetableSlotInput[],
): AiTimetableSlotInput | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.round(raw);
    const direct = slotByPeriodNumber.get(n);
    if (direct) return direct;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const directNum = Number(trimmed);
    if (Number.isFinite(directNum) && slotByPeriodNumber.has(Math.round(directNum))) {
      return slotByPeriodNumber.get(Math.round(directNum)) || null;
    }
    const digitMatch = /(\d{1,2})/.exec(trimmed);
    if (digitMatch) {
      const parsed = Number.parseInt(digitMatch[1], 10);
      if (slotByPeriodNumber.has(parsed)) {
        return slotByPeriodNumber.get(parsed) || null;
      }
    }
    const byLabel = teachingSlots.find((s) => s.label.toLowerCase() === trimmed.toLowerCase());
    if (byLabel) return byLabel;
  }
  return null;
}

export async function generateAiTimetable(
  payload: AiTimetableRequestPayload,
): Promise<AiTimetableGenerationResult> {
  const workingDays = Array.isArray(payload.workingDays)
    ? payload.workingDays.filter((d) => typeof d === 'string' && VALID_DAYS.has(d))
    : [];
  const targetClasses = Array.isArray(payload.targetClasses) ? payload.targetClasses.slice(0, 25) : [];
  const allSubjects = Array.isArray(payload.subjects) ? payload.subjects.slice(0, 200) : [];
  const allTeachers = Array.isArray(payload.teachers)
    ? payload.teachers.filter((t) => t && t.id && t.name && t.status !== 'inactive').slice(0, 150)
    : [];
  const rawRooms = Array.isArray(payload.rooms) ? payload.rooms.slice(0, 100) : [];
  const classroomOnly = rawRooms.filter((r) => !r.roomType || r.roomType === 'classroom');
  const allRooms = classroomOnly.length > 0 ? classroomOnly : rawRooms;
  const rawSchedule = Array.isArray(payload.periodSchedule) ? payload.periodSchedule : [];
  const teachingSlots = rawSchedule
    .filter((s) => s && !s.isBreak && Number(s.periodNumber) >= 1 && Number(s.periodNumber) <= 12)
    .sort((a, b) => Number(a.periodNumber) - Number(b.periodNumber));
  const busyOtherSlots = Array.isArray(payload.existingOtherClassPeriods)
    ? payload.existingOtherClassPeriods.slice(0, 400)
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

  const classMap = new Map(targetClasses.map((c) => [c.id, c]));
  const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));
  const teacherMap = new Map(allTeachers.map((t) => [t.id, t]));
  const roomMap = new Map(allRooms.map((r) => [r.id, r]));
  const slotByPeriodNumber = new Map(teachingSlots.map((s) => [Number(s.periodNumber), s]));

  const resolveTargetClass = (rawClassId: unknown, rawClassName?: unknown): AiTimetableClassInput | null => {
    const idStr = typeof rawClassId === 'string' ? rawClassId.trim() : '';
    const nameStr = typeof rawClassName === 'string' ? rawClassName.trim() : '';

    if (idStr && classMap.has(idStr)) return classMap.get(idStr) || null;

    const candidates = [idStr, nameStr].filter(Boolean);
    for (const candidate of candidates) {
      const lower = candidate.toLowerCase();
      const norm = normalizeKey(candidate);
      const found = targetClasses.find(
        (c) =>
          c.id.toLowerCase() === lower ||
          c.code.toLowerCase() === lower ||
          c.name.toLowerCase() === lower ||
          (norm.length > 0 && (normalizeKey(c.code) === norm || normalizeKey(c.name) === norm)),
      );
      if (found) return found;
    }

    if (targetClasses.length === 1) {
      return targetClasses[0];
    }
    return null;
  };

  const customInstructions =
    typeof payload.customInstructions === 'string' ? payload.customInstructions.trim().slice(0, 500) : '';

  const requiredPeriodNumbers = teachingSlots.map((s) => Number(s.periodNumber));

  const systemInstruction = [
    'You are an expert school academic timetable scheduler for SJ Academia One.',
    'Generate a clean, balanced, conflict-free weekly timetable using ONLY the provided classes, subjects, teachers, rooms, working days, and teaching period numbers.',
    'Hard scheduling rules:',
    '1. Never schedule breaks or periodNumber 0 — ONLY schedule the provided teaching period numbers (1..N). Breaks are added separately.',
    '2. ALWAYS start scheduling from Period 1 (the very first teaching period) through the last teaching period in ascending order (1, 2, 3, ..., N) for every workingDay and every target class. NEVER skip morning Periods 1..6 or jump directly to Period 7.',
    '3. Never assign the same teacher to two different classes on the same dayOfWeek and periodNumber (or overlapping with busyOtherClassPeriods). If one teacher is busy during Period 1 in another class, schedule a different subject whose teacher IS free in Period 1 — never omit Period 1.',
    '4. Never assign the same room to two different classes on the same dayOfWeek and periodNumber (or overlapping with busyOtherClassPeriods).',
    '5. For each class, use the subjects whose classId matches that class and the teacherId already assigned to that subject. Also honor teachers whose assignedClassIds includes that classId paired with their listed subjects. If a class has no dedicated subjects, pick appropriate subjects from the teachers assigned to that class or from the provided subjects list.',
    '6. Distribute subjects evenly across the week, avoid scheduling the same subject in consecutive periods when possible, and balance daily teacher workload.',
    '7. Always copy the EXACT classId, subjectId, teacherId, roomId, dayOfWeek (exact full day name like "Monday"), and integer periodNumber from the input JSON. Never invent fake IDs.',
    `8. Every target class on every workingDay MUST include every periodNumber in [${requiredPeriodNumbers.join(', ')}].`,
  ].join('\n');

  const promptData = {
    schoolName: (payload.schoolName || 'School').slice(0, 120),
    workingDays,
    requiredPeriodNumbers,
    teachingPeriods: teachingSlots.map((s) => ({
      periodNumber: Number(s.periodNumber),
      label: s.label,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
    targetClasses: targetClasses.map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      classTeacherId: c.classTeacherId || '',
      defaultRoomId: c.roomId || '',
      defaultRoomName: c.roomName || '',
    })),
    subjects: allSubjects.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      classId: s.classId,
      className: s.className || '',
      teacherId: s.teacherId || '',
      teacherName: s.teacherName || '',
    })),
    teachers: allTeachers.map((t) => ({
      id: t.id,
      name: t.name,
      staffId: t.staffId || '',
      subjects: Array.isArray(t.subjects) ? t.subjects : [],
      assignedClassIds: Array.isArray(t.assignedClassIds) ? t.assignedClassIds : [],
    })),
    rooms: allRooms.map((r) => ({
      id: r.id,
      name: r.name,
      roomNumber: r.roomNumber || '',
      roomType: r.roomType || 'classroom',
    })),
    busyOtherClassPeriods: busyOtherSlots.map((b) => ({
      dayOfWeek: b.dayOfWeek,
      startTime: b.startTime,
      endTime: b.endTime,
      teacherId: b.teacherId || '',
      roomId: b.roomId || '',
    })),
    principalPreferences:
      customInstructions || 'Start from Period 1 and distribute subjects cleanly across all teaching periods.',
  };

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      summary: {
        type: Type.STRING,
        description: 'Brief 1-2 sentence explanation of how subjects and teachers were balanced.',
      },
      assignments: {
        type: Type.ARRAY,
        description: 'List of scheduled teaching periods starting at Period 1 and covering every target class, working day, and teaching period.',
        items: {
          type: Type.OBJECT,
          properties: {
            classId: { type: Type.STRING },
            className: { type: Type.STRING },
            dayOfWeek: { type: Type.STRING },
            periodNumber: { type: Type.INTEGER },
            subjectId: { type: Type.STRING },
            subjectName: { type: Type.STRING },
            teacherId: { type: Type.STRING },
            teacherName: { type: Type.STRING },
            roomId: { type: Type.STRING },
            roomName: { type: Type.STRING },
          },
          required: ['classId', 'dayOfWeek', 'periodNumber', 'subjectName'],
        },
      },
    },
    required: ['summary', 'assignments'],
  };

  let rawText = '';
  let lastModelError: unknown = null;

  for (let i = 0; i < TIMETABLE_MODELS.length; i++) {
    const modelName = TIMETABLE_MODELS[i];
    try {
      const response = await callWithRetry(
        () =>
          ai.models.generateContent({
            model: modelName,
            contents: `Generate the complete weekly timetable JSON starting from Period 1 (${requiredPeriodNumbers.join(', ')}) for this school data:\n${JSON.stringify(promptData)}`,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
        i === 0 ? 3 : 2,
      );
      const candidateText = (response.text ?? '').trim();
      if (candidateText) {
        rawText = candidateText;
        lastModelError = null;
        break;
      }
      lastModelError = new Error(`Model ${modelName} returned an empty response.`);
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
    if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
      throw new AiTimetableHttpError(
        503,
        'UNAVAILABLE',
        'AI timetable service is experiencing temporary high demand. Please wait a few seconds and click Generate Timetable again.',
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

  let parsed: { summary?: string; assignments?: Array<Record<string, unknown>> };
  try {
    parsed = JSON.parse(extractJsonText(rawText));
  } catch {
    throw new AiTimetableHttpError(
      502,
      'INVALID_MODEL_RESPONSE',
      'AI returned an unreadable response format. Please click Generate Timetable again.',
    );
  }

  const rawAssignments = Array.isArray(parsed?.assignments) ? parsed.assignments : [];
  if (rawAssignments.length === 0) {
    throw new AiTimetableHttpError(
      502,
      'EMPTY_TIMETABLE',
      'AI did not return any scheduled periods. Ensure subjects and teachers are assigned and click Generate Timetable again.',
    );
  }

  const seenClassDayPeriod = new Set<string>();
  const usedTeacherSlots: Array<{ dayOfWeek: string; startTime: string; endTime: string; teacherId: string }> =
    busyOtherSlots
      .filter((b) => Boolean(b.teacherId))
      .map((b) => ({
        dayOfWeek: b.dayOfWeek,
        startTime: b.startTime,
        endTime: b.endTime,
        teacherId: b.teacherId || '',
      }));
  const usedRoomSlots: Array<{ dayOfWeek: string; startTime: string; endTime: string; roomId: string }> =
    busyOtherSlots
      .filter((b) => Boolean(b.roomId))
      .map((b) => ({
        dayOfWeek: b.dayOfWeek,
        startTime: b.startTime,
        endTime: b.endTime,
        roomId: b.roomId || '',
      }));

  const isTeacherBusyAt = (tid: string, dayOfWeek: string, startTime: string, endTime: string) =>
    usedTeacherSlots.some(
      (u) =>
        u.teacherId === tid &&
        u.dayOfWeek === dayOfWeek &&
        timesOverlap(startTime, endTime, u.startTime, u.endTime),
    );

  const isRoomBusyAt = (rid: string, dayOfWeek: string, startTime: string, endTime: string) =>
    usedRoomSlots.some(
      (u) =>
        u.roomId === rid &&
        u.dayOfWeek === dayOfWeek &&
        timesOverlap(startTime, endTime, u.startTime, u.endTime),
    );

  const normalizedPeriods: AiGeneratedPeriodItem[] = [];

  for (const item of rawAssignments) {
    const cls = resolveTargetClass(item.classId, item.className);
    if (!cls) continue;

    const dayOfWeek = resolveDayOfWeek(item.dayOfWeek, workingDays);
    if (!dayOfWeek) continue;

    const slotCfg = resolvePeriodNumber(item.periodNumber, slotByPeriodNumber, teachingSlots);
    if (!slotCfg) continue;

    const periodNumber = Number(slotCfg.periodNumber);
    const dedupeKey = `${cls.id}::${dayOfWeek}::${periodNumber}`;
    if (seenClassDayPeriod.has(dedupeKey)) continue;
    seenClassDayPeriod.add(dedupeKey);

    const rawSubId = typeof item.subjectId === 'string' ? item.subjectId.trim() : '';
    const rawSubName = typeof item.subjectName === 'string' ? item.subjectName.trim() : '';
    const rawSubLower = rawSubName.toLowerCase();
    const matchedSub =
      (rawSubId ? subjectMap.get(rawSubId) : undefined) ||
      (rawSubId
        ? allSubjects.find(
            (s) =>
              s.id.toLowerCase() === rawSubId.toLowerCase() ||
              (s.classId === cls.id && s.code.toLowerCase() === rawSubId.toLowerCase()),
          )
        : undefined) ||
      allSubjects.find(
        (s) =>
          s.classId === cls.id &&
          (s.name.toLowerCase() === rawSubLower || s.code.toLowerCase() === rawSubLower),
      ) ||
      allSubjects.find((s) => s.name.toLowerCase() === rawSubLower || s.code.toLowerCase() === rawSubLower);

    const subjectId = matchedSub?.id || '';
    const subjectName = (matchedSub?.name || rawSubName || 'General Study').slice(0, 100);

    const rawTchId = typeof item.teacherId === 'string' ? item.teacherId.trim() : '';
    const rawTchName = typeof item.teacherName === 'string' ? item.teacherName.trim() : '';
    const rawTchLower = rawTchName.toLowerCase();
    let matchedTeacher =
      (rawTchId ? teacherMap.get(rawTchId) : undefined) ||
      (matchedSub?.teacherId ? teacherMap.get(matchedSub.teacherId) : undefined) ||
      (rawTchId
        ? allTeachers.find(
            (t) =>
              t.id.toLowerCase() === rawTchId.toLowerCase() ||
              (t.staffId && t.staffId.toLowerCase() === rawTchId.toLowerCase()),
          )
        : undefined) ||
      (rawTchLower ? allTeachers.find((t) => t.name.toLowerCase() === rawTchLower) : undefined) ||
      (matchedSub?.teacherName
        ? allTeachers.find((t) => t.name.toLowerCase() === matchedSub.teacherName!.toLowerCase())
        : undefined) ||
      allTeachers.find(
        (t) =>
          !isTeacherBusyAt(t.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime) &&
          Array.isArray(t.assignedClassIds) &&
          t.assignedClassIds.includes(cls.id) &&
          doesTeacherMatchSubject(t.subjects, subjectName, matchedSub?.code),
      ) ||
      allTeachers.find(
        (t) =>
          !isTeacherBusyAt(t.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime) &&
          doesTeacherMatchSubject(t.subjects, subjectName, matchedSub?.code),
      );

    if (matchedTeacher && isTeacherBusyAt(matchedTeacher.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime)) {
      matchedTeacher =
        allTeachers.find(
          (t) =>
            !isTeacherBusyAt(t.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime) &&
            Array.isArray(t.assignedClassIds) &&
            t.assignedClassIds.includes(cls.id) &&
            doesTeacherMatchSubject(t.subjects, subjectName, matchedSub?.code),
        ) ||
        allTeachers.find(
          (t) =>
            !isTeacherBusyAt(t.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime) &&
            doesTeacherMatchSubject(t.subjects, subjectName, matchedSub?.code),
        );
    }

    const teacherId = matchedTeacher?.id || '';
    const teacherName = (matchedTeacher?.name || (!teacherId && !rawTchName ? '' : matchedTeacher?.name || '')).slice(0, 120);
    if (teacherId) {
      usedTeacherSlots.push({
        dayOfWeek,
        startTime: slotCfg.startTime,
        endTime: slotCfg.endTime,
        teacherId,
      });
    }

    const rawRoomId = typeof item.roomId === 'string' ? item.roomId.trim() : '';
    const rawRoomName = typeof item.roomName === 'string' ? item.roomName.trim() : '';
    let matchedRoom =
      (rawRoomId ? roomMap.get(rawRoomId) : undefined) ||
      (cls.roomId ? roomMap.get(cls.roomId) : undefined) ||
      (rawRoomName
        ? allRooms.find(
            (r) =>
              r.name.toLowerCase() === rawRoomName.toLowerCase() ||
              (r.roomNumber && r.roomNumber.toLowerCase() === rawRoomName.toLowerCase()),
          )
        : undefined);

    if (matchedRoom && isRoomBusyAt(matchedRoom.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime)) {
      matchedRoom = allRooms.find((r) => !isRoomBusyAt(r.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime));
    }

    const roomId = matchedRoom?.id || '';
    const roomName = (matchedRoom?.name || '').slice(0, 80);
    if (roomId) {
      usedRoomSlots.push({
        dayOfWeek,
        startTime: slotCfg.startTime,
        endTime: slotCfg.endTime,
        roomId,
      });
    }

    normalizedPeriods.push({
      classId: cls.id,
      className: cls.name.slice(0, 80),
      dayOfWeek,
      periodNumber,
      startTime: slotCfg.startTime,
      endTime: slotCfg.endTime,
      isBreak: false,
      subjectId,
      subjectName,
      teacherId,
      teacherName,
      roomId,
      roomName,
    });
  }

  if (normalizedPeriods.length === 0) {
    throw new AiTimetableHttpError(
      502,
      'NORMALIZATION_EMPTY',
      'AI response did not match the configured classes or teaching period slots. Please click Generate Timetable again.',
    );
  }

  // Ensure every target class starts strictly from Period 1 and covers all teaching slots 1..N
  // whenever the model omitted earlier morning slots (e.g. skipped Periods 1-6 and jumped to Period 7).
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

  const periodLookupMap = new Map<string, AiGeneratedPeriodItem>();
  const weeklySubjectCounts = new Map<string, number>();
  const dailySubjectCounts = new Map<string, number>();

  for (const p of normalizedPeriods) {
    periodLookupMap.set(`${p.classId}::${p.dayOfWeek}::${p.periodNumber}`, p);
    const wKey = `${p.classId}::${p.subjectName.toLowerCase()}`;
    weeklySubjectCounts.set(wKey, (weeklySubjectCounts.get(wKey) || 0) + 1);
    const dKey = `${p.classId}::${p.dayOfWeek}::${p.subjectName.toLowerCase()}`;
    dailySubjectCounts.set(dKey, (dailySubjectCounts.get(dKey) || 0) + 1);
  }

  let autoFilledCount = 0;

  for (const cls of targetClasses) {
    const dedicatedSubs = allSubjects.filter((s) => s.classId === cls.id);
    const classAssignedTeachers = allTeachers.filter(
      (t) => Array.isArray(t.assignedClassIds) && t.assignedClassIds.includes(cls.id),
    );
    const subjectsFromAssignedTeachers: AiTimetableSubjectInput[] = [];
    if (dedicatedSubs.length === 0 && classAssignedTeachers.length > 0) {
      const seenSubNames = new Set<string>();
      for (const tch of classAssignedTeachers) {
        for (const sName of tch.subjects || []) {
          const clean = sName.trim();
          if (!clean) continue;
          const key = clean.toLowerCase();
          if (seenSubNames.has(key)) continue;
          seenSubNames.add(key);
          subjectsFromAssignedTeachers.push({
            id: '',
            name: clean,
            code: '',
            classId: cls.id,
            teacherId: tch.id,
            teacherName: tch.name,
          });
        }
      }
    }

    const candidateSubjects =
      dedicatedSubs.length > 0
        ? dedicatedSubs
        : subjectsFromAssignedTeachers.length > 0
          ? subjectsFromAssignedTeachers
          : allSubjects.length > 0
            ? Array.from(new Map(allSubjects.map((s) => [s.name.toLowerCase(), s])).values())
            : fallbackSubjectsFromTeachers.length > 0
              ? fallbackSubjectsFromTeachers
              : [{ id: '', name: 'General Study', code: '', classId: cls.id, teacherId: '', teacherName: '' }];

    for (const dayOfWeek of workingDays) {
      for (let slotIdx = 0; slotIdx < teachingSlots.length; slotIdx += 1) {
        const slotCfg = teachingSlots[slotIdx];
        const periodNumber = Number(slotCfg.periodNumber);
        const dedupeKey = `${cls.id}::${dayOfWeek}::${periodNumber}`;
        if (seenClassDayPeriod.has(dedupeKey)) continue;

        const prevPeriod =
          slotIdx > 0
            ? periodLookupMap.get(`${cls.id}::${dayOfWeek}::${Number(teachingSlots[slotIdx - 1].periodNumber)}`)
            : undefined;
        const nextPeriod =
          slotIdx + 1 < teachingSlots.length
            ? periodLookupMap.get(`${cls.id}::${dayOfWeek}::${Number(teachingSlots[slotIdx + 1].periodNumber)}`)
            : undefined;

        let bestChoice: {
          sub: AiTimetableSubjectInput;
          teacher: AiTimetableTeacherInput | undefined;
          score: number;
        } | null = null;

        for (let cIdx = 0; cIdx < candidateSubjects.length; cIdx += 1) {
          const sub = candidateSubjects[cIdx];
          const preferredTeacher = sub.teacherId ? teacherMap.get(sub.teacherId) : undefined;
          const freeTeacher =
            preferredTeacher && !isTeacherBusyAt(preferredTeacher.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime)
              ? preferredTeacher
              : allTeachers.find(
                  (t) =>
                    !isTeacherBusyAt(t.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime) &&
                    Array.isArray(t.assignedClassIds) &&
                    t.assignedClassIds.includes(cls.id) &&
                    doesTeacherMatchSubject(t.subjects, sub.name, sub.code),
                ) ||
                allTeachers.find(
                  (t) =>
                    !isTeacherBusyAt(t.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime) &&
                    doesTeacherMatchSubject(t.subjects, sub.name, sub.code),
                );

          const subLower = sub.name.toLowerCase();
          const weeklyUsed = weeklySubjectCounts.get(`${cls.id}::${subLower}`) || 0;
          const dailyUsed = dailySubjectCounts.get(`${cls.id}::${dayOfWeek}::${subLower}`) || 0;
          const adjacentSame =
            prevPeriod?.subjectName.toLowerCase() === subLower ||
            nextPeriod?.subjectName.toLowerCase() === subLower;

          // Lower score is better: strongly prefer free matching teacher, non-consecutive subject, balanced week/day counts
          const score =
            (freeTeacher ? 0 : 1000) +
            (adjacentSame ? 120 : 0) +
            dailyUsed * 35 +
            weeklyUsed * 10 +
            ((cIdx + slotIdx) % Math.max(1, candidateSubjects.length));

          if (!bestChoice || score < bestChoice.score) {
            bestChoice = { sub, teacher: freeTeacher, score };
          }
        }

        const pickedSub = bestChoice?.sub || candidateSubjects[0];
        const pickedTeacher = bestChoice?.teacher;
        if (pickedTeacher) {
          usedTeacherSlots.push({
            dayOfWeek,
            startTime: slotCfg.startTime,
            endTime: slotCfg.endTime,
            teacherId: pickedTeacher.id,
          });
        }

        const defaultRoom = cls.roomId ? roomMap.get(cls.roomId) : undefined;
        const pickedRoom =
          defaultRoom && !isRoomBusyAt(defaultRoom.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime)
            ? defaultRoom
            : allRooms.find((r) => !isRoomBusyAt(r.id, dayOfWeek, slotCfg.startTime, slotCfg.endTime));
        if (pickedRoom) {
          usedRoomSlots.push({
            dayOfWeek,
            startTime: slotCfg.startTime,
            endTime: slotCfg.endTime,
            roomId: pickedRoom.id,
          });
        }

        const filledItem: AiGeneratedPeriodItem = {
          classId: cls.id,
          className: cls.name.slice(0, 80),
          dayOfWeek,
          periodNumber,
          startTime: slotCfg.startTime,
          endTime: slotCfg.endTime,
          isBreak: false,
          subjectId: dedicatedSubs.length > 0 ? pickedSub.id : '',
          subjectName: pickedSub.name.slice(0, 100),
          teacherId: pickedTeacher?.id || '',
          teacherName: (pickedTeacher?.name || '').slice(0, 120),
          roomId: pickedRoom?.id || '',
          roomName: (pickedRoom?.name || '').slice(0, 80),
        };

        seenClassDayPeriod.add(dedupeKey);
        normalizedPeriods.push(filledItem);
        periodLookupMap.set(dedupeKey, filledItem);
        const subKey = pickedSub.name.toLowerCase();
        weeklySubjectCounts.set(`${cls.id}::${subKey}`, (weeklySubjectCounts.get(`${cls.id}::${subKey}`) || 0) + 1);
        dailySubjectCounts.set(
          `${cls.id}::${dayOfWeek}::${subKey}`,
          (dailySubjectCounts.get(`${cls.id}::${dayOfWeek}::${subKey}`) || 0) + 1,
        );
        autoFilledCount += 1;
      }
    }
  }

  normalizedPeriods.sort(
    (a, b) =>
      a.className.localeCompare(b.className) ||
      workingDays.indexOf(a.dayOfWeek) - workingDays.indexOf(b.dayOfWeek) ||
      a.periodNumber - b.periodNumber,
  );

  const baseSummary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : `Generated ${normalizedPeriods.length} conflict-checked teaching periods starting from Period 1 across ${targetClasses.length} ${targetClasses.length === 1 ? 'class' : 'classes'}.`;
  const finalSummary =
    autoFilledCount > 0
      ? `${baseSummary} Completed ${autoFilledCount} period slot${autoFilledCount === 1 ? '' : 's'} so every day starts cleanly from Period 1.`
      : baseSummary;

  return {
    summary: finalSummary.slice(0, 400),
    periods: normalizedPeriods,
  };
}
