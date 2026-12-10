const STRICT_SYNONYM_MAP: Record<string, string> = {
  math: 'mathematics',
  maths: 'mathematics',
  mathematics: 'mathematics',

  sci: 'science',
  science: 'science',
  generalscience: 'science',

  phy: 'physics',
  physics: 'physics',
  chem: 'chemistry',
  chemistry: 'chemistry',
  bio: 'biology',
  biology: 'biology',

  eng: 'english',
  english: 'english',

  sst: 'socialstudies',
  social: 'socialstudies',
  socialscience: 'socialstudies',
  socialsciences: 'socialstudies',
  socialstudies: 'socialstudies',

  hist: 'history',
  history: 'history',
  geo: 'geography',
  geog: 'geography',
  geography: 'geography',
  civics: 'civics',
  polsci: 'politicalscience',
  politicalscience: 'politicalscience',

  cs: 'computerscience',
  compsci: 'computerscience',
  computer: 'computerscience',
  computers: 'computerscience',
  computerscience: 'computerscience',
  computerapplications: 'computerscience',
  it: 'computerscience',
  ict: 'computerscience',
  informationtechnology: 'computerscience',
  informatics: 'computerscience',

  pe: 'physicaleducation',
  phyed: 'physicaleducation',
  physicaleducation: 'physicaleducation',
  physicaltraining: 'physicaleducation',
  pt: 'physicaleducation',

  evs: 'environmentalstudies',
  environmentalstudies: 'environmentalstudies',
  environmentalscience: 'environmentalstudies',

  econ: 'economics',
  economics: 'economics',
  acc: 'accountancy',
  accounts: 'accountancy',
  accountancy: 'accountancy',
  accounting: 'accountancy',
  bus: 'businessstudies',
  business: 'businessstudies',
  businessstudies: 'businessstudies',

  hindi: 'hindi',
  sanskrit: 'sanskrit',
  french: 'french',
  spanish: 'spanish',
  german: 'german',

  gk: 'generalknowledge',
  generalknowledge: 'generalknowledge',
  art: 'art',
  arts: 'art',
  drawing: 'art',
  finearts: 'art',
  music: 'music',
};

const CANONICAL_SUBJECT_DISPLAY_NAMES: Record<string, string> = {
  mathematics: 'Mathematics',
  science: 'Science',
  physics: 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
  english: 'English',
  socialstudies: 'Social Studies',
  history: 'History',
  geography: 'Geography',
  civics: 'Civics',
  politicalscience: 'Political Science',
  computerscience: 'Computer Science',
  physicaleducation: 'Physical Education',
  environmentalstudies: 'Environmental Studies',
  economics: 'Economics',
  accountancy: 'Accountancy',
  businessstudies: 'Business Studies',
  hindi: 'Hindi',
  sanskrit: 'Sanskrit',
  french: 'French',
  spanish: 'Spanish',
  german: 'German',
  generalknowledge: 'General Knowledge',
  art: 'Art',
  music: 'Music',
};

const SUBJECT_ALIAS_MAP: Record<string, string> = {
  ...STRICT_SYNONYM_MAP,
  arithmetic: 'mathematics',
  algebra: 'mathematics',
  geometry: 'mathematics',
  calculus: 'mathematics',
  trigonometry: 'mathematics',

  englishliterature: 'english',
  englishgrammar: 'english',
  englishlanguage: 'english',
  literature: 'english',
  ela: 'english',

  coding: 'computerscience',
  sports: 'physicaleducation',
  games: 'physicaleducation',
  commerce: 'commerce',
  craft: 'art',
};

function stripToAlnum(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Returns a strict canonical key for exact subject synonym equivalence
 * (e.g. "Maths" === "Math" === "Mathematics" -> "mathematics", while preserving
 * distinct sub-courses like "Algebra" or "English Literature" if explicitly separated).
 */
export function getStrictSubjectKey(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const compact = stripToAlnum(cleaned);
  if (!compact) return '';
  if (STRICT_SYNONYM_MAP[compact]) return STRICT_SYNONYM_MAP[compact];
  return compact;
}

/**
 * Maps pure subject abbreviations/synonyms (like "Maths" -> "Mathematics", "Sci" -> "Science",
 * "Eng" -> "English", "SST" -> "Social Studies") to their clean canonical display name,
 * while preserving custom or specific subject titles as entered.
 */
export function getCanonicalSubjectDisplayName(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const compact = stripToAlnum(cleaned);
  const strictKey = STRICT_SYNONYM_MAP[compact];
  if (strictKey && CANONICAL_SUBJECT_DISPLAY_NAMES[strictKey]) {
    return CANONICAL_SUBJECT_DISPLAY_NAMES[strictKey];
  }
  return cleaned;
}

/**
 * Returns true when two subject labels are strict synonyms for the exact same subject
 * (e.g. "Maths" and "Mathematics").
 */
export function areSameSubject(a: string, b: string): boolean {
  const keyA = getStrictSubjectKey(a);
  const keyB = getStrictSubjectKey(b);
  return Boolean(keyA && keyB && keyA === keyB);
}

/**
 * Deduplicates a list of subject names using strict canonical equivalence
 * (e.g. ["Maths", "Mathematics", "English"] -> ["Mathematics", "English"]).
 */
export function deduplicateSubjectNames(names: string[] | undefined): string[] {
  if (!Array.isArray(names)) return [];
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) continue;
    const key = getStrictSubjectKey(cleaned);
    if (!key) continue;
    const canonical = getCanonicalSubjectDisplayName(cleaned);
    if (!byKey.has(key)) {
      byKey.set(key, canonical);
    } else if (CANONICAL_SUBJECT_DISPLAY_NAMES[key]) {
      byKey.set(key, CANONICAL_SUBJECT_DISPLAY_NAMES[key]);
    }
  }
  return Array.from(byKey.values());
}

/**
 * Deduplicates subject documents within each class by strict canonical subject identity
 * (merging accidental duplicates such as "Maths" and "Mathematics" in the same class).
 */
export function deduplicateClassSubjects<
  T extends { id: string; classId: string; name: string; teacherId?: string; status?: string },
>(
  subjects: T[],
  preferredTeacherId?: string,
): {
  canonical: T[];
  duplicatesByPrimaryId: Map<string, T[]>;
  primaryIdByAnyId: Map<string, string>;
} {
  const groups = new Map<string, T[]>();
  const activeSubjects = subjects.filter((s) => s.status !== 'archived');

  for (const sub of activeSubjects) {
    const key = `${sub.classId}::${getStrictSubjectKey(sub.name) || sub.id}`;
    const list = groups.get(key);
    if (list) {
      list.push(sub);
    } else {
      groups.set(key, [sub]);
    }
  }

  const canonical: T[] = [];
  const duplicatesByPrimaryId = new Map<string, T[]>();
  const primaryIdByAnyId = new Map<string, string>();

  const scoreCandidate = (sub: T): number => {
    let score = 0;
    const canonicalName = getCanonicalSubjectDisplayName(sub.name);
    if (sub.name.trim().toLowerCase() === canonicalName.toLowerCase()) score += 100;
    if (preferredTeacherId && sub.teacherId === preferredTeacherId) score += 50;
    if (sub.teacherId) score += 20;
    score += Math.min(sub.name.trim().length, 30);
    return score;
  };

  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
    const [primary, ...rest] = sorted;
    canonical.push(primary);
    primaryIdByAnyId.set(primary.id, primary.id);
    if (rest.length > 0) {
      duplicatesByPrimaryId.set(primary.id, rest);
      rest.forEach((dup) => primaryIdByAnyId.set(dup.id, primary.id));
    }
  }

  return { canonical, duplicatesByPrimaryId, primaryIdByAnyId };
}

/**
 * Normalizes a subject string into a canonical comparison key (e.g. "Maths" -> "mathematics").
 */
export function normalizeSubjectToken(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const compact = stripToAlnum(cleaned);
  if (!compact) return '';
  if (SUBJECT_ALIAS_MAP[compact]) return SUBJECT_ALIAS_MAP[compact];

  // Also check without trailing "class ..." or "grade ..." suffixes
  const words = cleaned
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.length === 1 && SUBJECT_ALIAS_MAP[words[0]]) {
    return SUBJECT_ALIAS_MAP[words[0]];
  }
  return compact;
}

/**
 * Returns true when two subject labels refer to the same academic subject
 * (handling abbreviations such as Maths <-> Mathematics, SST <-> Social Studies, PE <-> Physical Education, IT <-> Computer Science).
 */
export function subjectsMatch(a: string, b: string): boolean {
  const rawA = String(a || '').trim();
  const rawB = String(b || '').trim();
  if (!rawA || !rawB) return false;

  const normA = normalizeSubjectToken(rawA);
  const normB = normalizeSubjectToken(rawB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  // Token-level canonical comparison (e.g., "English Grammar" vs "English")
  const tokensA = rawA
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2)
    .map((w) => SUBJECT_ALIAS_MAP[w] || w);
  const tokensB = rawB
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2)
    .map((w) => SUBJECT_ALIAS_MAP[w] || w);

  if (tokensA.length > 0 && tokensB.length > 0) {
    const firstMatch = tokensA[0] === tokensB[0] && tokensA[0].length >= 4;
    if (firstMatch) return true;
  }

  return false;
}

/**
 * Returns true if a teacher's `subjects` list matches `subjectName` (or base of `subjectCode`).
 */
export function doesTeacherMatchSubject(
  teacherSubjects: string[] | undefined,
  subjectName: string,
  subjectCode?: string,
): boolean {
  const cleanName = String(subjectName || '').trim();
  if (!cleanName) return true;
  if (!Array.isArray(teacherSubjects) || teacherSubjects.length === 0) return false;

  const codePrefix = String(subjectCode || '')
    .split('-')[0]
    .trim();

  return teacherSubjects.some((ts) => {
    if (subjectsMatch(ts, cleanName)) return true;
    if (codePrefix.length >= 2 && normalizeSubjectToken(ts) === normalizeSubjectToken(codePrefix)) {
      return true;
    }
    return false;
  });
}

/**
 * Splits a teacher roster into teachers whose `subjects` match `subjectName` vs everyone else.
 */
export function partitionTeachersForSubject<
  T extends { id: string; subjects?: string[]; status?: string },
>(
  teachers: T[],
  subjectName: string,
  subjectCode?: string,
  currentTeacherId?: string,
): {
  matching: T[];
  others: T[];
  hasSubjectFilter: boolean;
} {
  const activeTeachers = teachers.filter(
    (t) => t.status !== 'inactive' || t.id === currentTeacherId,
  );
  const cleanName = String(subjectName || '').trim();
  if (!cleanName) {
    return {
      matching: activeTeachers,
      others: [],
      hasSubjectFilter: false,
    };
  }

  const matching = activeTeachers.filter((t) =>
    doesTeacherMatchSubject(t.subjects, cleanName, subjectCode),
  );
  const matchingIds = new Set(matching.map((t) => t.id));
  const others = activeTeachers.filter((t) => !matchingIds.has(t.id));

  return {
    matching,
    others,
    hasSubjectFilter: true,
  };
}
