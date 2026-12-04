const SUBJECT_ALIAS_MAP: Record<string, string> = {
  math: 'mathematics',
  maths: 'mathematics',
  mathematics: 'mathematics',
  arithmetic: 'mathematics',
  algebra: 'mathematics',
  geometry: 'mathematics',
  calculus: 'mathematics',
  trigonometry: 'mathematics',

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
  englishliterature: 'english',
  englishgrammar: 'english',
  englishlanguage: 'english',
  literature: 'english',
  ela: 'english',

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
  coding: 'computerscience',

  pe: 'physicaleducation',
  phyed: 'physicaleducation',
  physicaleducation: 'physicaleducation',
  physicaltraining: 'physicaleducation',
  pt: 'physicaleducation',
  sports: 'physicaleducation',
  games: 'physicaleducation',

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
  commerce: 'commerce',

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
  craft: 'art',
  music: 'music',
};

function stripToAlnum(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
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
