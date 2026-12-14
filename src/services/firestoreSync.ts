import {
  CollectionReference,
  DocumentReference,
  QueryConstraint,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppDatabase,
  AppearanceSettings,
  BubbleReadState,
  ColorPaletteOption,
  ExamConfig,
  PackageCode,
  ScanResult,
  SchoolSettings,
  StudentRecord,
  UserAccount,
} from '../types/omr';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';

// Validation constants synchronized verbatim with firebase-blueprint.json and firestore.rules
export const SHARED_SCHOOL_ID = 'utama';
export const BOOTSTRAP_ADMIN_EMAIL = 'yahyatamtowi8@gmail.com';

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  NISN_PATTERN: /^[0-9]{10}$/,
  EMAIL_PATTERN: /^[^/\s]+@[^/\s]+\.[^/\s]+$/,
  MAX_ID_LEN: 128,
  MAX_EMAIL_LEN: 200,
  MAX_SCHOOL_NAME: 160,
  MAX_DEPARTMENT_NAME: 160,
  MAX_ADDRESS: 240,
  MAX_ACADEMIC_YEAR: 40,
  MAX_PERSON_NAME: 160,
  MAX_NIP: 40,
  MAX_USERNAME: 80,
  MAX_CLASS_NAME: 40,
  MAX_SUBJECT: 100,
  MAX_EXAM_DATE: 32,
  MAX_SUBJECTS_COUNT: 30,
  MAX_CLASSES_COUNT: 40,
  MAX_QUESTIONS_COUNT: 50,
  MAX_SPREADSHEET_ID: 160,
  MAX_SPREADSHEET_URL: 400,
  MAX_TITLE: 200,
} as const;

export type SyncScope =
  | {
      kind: 'school';
      schoolId: string;
      uid: string;
      email: string | null;
      isAdmin: boolean;
    }
  | {
      kind: 'workspace';
      uid: string;
      email: string | null;
      isAdmin: boolean;
    };

export interface SheetLinkRecord {
  id: string;
  spreadsheetId: string;
  spreadsheetUrl?: string;
  title: string;
  sheetTitle?: string;
  kind: 'students' | 'results';
  examId?: string;
  updatedAt?: string;
}

export interface CloudSyncCallbacks {
  onWorkspaceMeta: (meta: {
    exists: boolean;
    schoolSettings?: Partial<SchoolSettings>;
    appearance?: Partial<AppearanceSettings>;
  }) => void;
  onTeachers: (teachers: UserAccount[]) => void;
  onStudents: (students: StudentRecord[]) => void;
  onExams: (exams: ExamConfig[]) => void;
  onScanResults: (results: ScanResult[]) => void;
  onError?: (message: string) => void;
}

export function sanitizeString(value: unknown, maxLen: number, fallback = ''): string {
  const str = typeof value === 'string' ? value.trim() : fallback;
  return str.slice(0, maxLen);
}

export function normalizeEmailKey(email?: string | null): string {
  return typeof email === 'string' ? email.trim().toLowerCase().slice(0, BLUEPRINT_LIMITS.MAX_EMAIL_LEN) : '';
}

export function isValidEmailKey(email: string): boolean {
  return email.length >= 3 && email.length <= BLUEPRINT_LIMITS.MAX_EMAIL_LEN && BLUEPRINT_LIMITS.EMAIL_PATTERN.test(email);
}

export function toSafeFirestoreId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, BLUEPRINT_LIMITS.MAX_ID_LEN);
  return cleaned.length > 0 ? cleaned : `doc_${Date.now()}`;
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function getScopeRootPath(scope: SyncScope): string {
  return scope.kind === 'school' ? `schools/${scope.schoolId}` : `workspaces/${scope.uid}`;
}

function getScopeRootRef(scope: SyncScope): DocumentReference {
  return scope.kind === 'school'
    ? doc(db, 'schools', scope.schoolId)
    : doc(db, 'workspaces', scope.uid);
}

function getScopeSubCollection(scope: SyncScope, sub: string): CollectionReference {
  return scope.kind === 'school'
    ? collection(db, 'schools', scope.schoolId, sub)
    : collection(db, 'workspaces', scope.uid, sub);
}

function getScopeSubDocRef(scope: SyncScope, sub: string, id: string): DocumentReference {
  return scope.kind === 'school'
    ? doc(db, 'schools', scope.schoolId, sub, id)
    : doc(db, 'workspaces', scope.uid, sub, id);
}

function getScopeListFilter(scope: SyncScope): QueryConstraint {
  return scope.kind === 'school'
    ? where('schoolId', '==', scope.schoolId)
    : where('ownerUid', '==', scope.uid);
}

function normalizeColorPalette(val: unknown): ColorPaletteOption {
  if (
    val === 'emerald' ||
    val === 'indigo' ||
    val === 'ocean' ||
    val === 'plum' ||
    val === 'rose' ||
    val === 'amber'
  ) {
    return val;
  }
  return 'emerald';
}

function buildAppearancePayload(appearance?: AppearanceSettings): Record<string, unknown> | undefined {
  if (!appearance) return undefined;
  const fontFamily =
    appearance.fontFamily === 'poppins' ||
    appearance.fontFamily === 'nunito' ||
    appearance.fontFamily === 'ibm_plex'
      ? appearance.fontFamily
      : 'jakarta';

  return {
    themeMode: appearance.themeMode === 'dark' ? 'dark' : 'light',
    colorPalette: normalizeColorPalette(appearance.colorPalette),
    fontFamily,
    backgroundImageMode: sanitizeString(appearance.backgroundImageMode, 32, 'none') || 'none',
    backgroundOpacity: clampNumber(Number(appearance.backgroundOpacity ?? 25), 5, 80),
    backgroundAnimation: sanitizeString(appearance.backgroundAnimation, 32, 'none') || 'none',
  };
}

function buildWorkspacePayload(
  scope: SyncScope,
  settings: SchoolSettings,
  includeCreatedAt: boolean,
  appearance?: AppearanceSettings
) {
  const base: Record<string, unknown> = {
    schoolName: sanitizeString(settings.schoolName, BLUEPRINT_LIMITS.MAX_SCHOOL_NAME, 'Sekolah'),
    departmentName: sanitizeString(settings.departmentName, BLUEPRINT_LIMITS.MAX_DEPARTMENT_NAME, ''),
    schoolAddress: sanitizeString(settings.schoolAddress, BLUEPRINT_LIMITS.MAX_ADDRESS, ''),
    academicYear: sanitizeString(settings.academicYear, BLUEPRINT_LIMITS.MAX_ACADEMIC_YEAR, '2025/2026'),
    semester: settings.semester === 'Genap' ? 'Genap' : 'Ganjil',
    principalName: sanitizeString(settings.principalName, 120, ''),
    principalNip: sanitizeString(settings.principalNip, BLUEPRINT_LIMITS.MAX_NIP, ''),
    defaultKkm: clampNumber(settings.defaultKkm, 0, 100),
    defaultOmrSensitivity: clampNumber(settings.defaultOmrSensitivity, 0.1, 0.8),
    updatedAt: serverTimestamp(),
  };

  const appearancePayload = buildAppearancePayload(appearance);
  if (appearancePayload) {
    base.appearance = appearancePayload;
  }

  if (includeCreatedAt) {
    base.ownerUid = scope.uid;
    base.createdAt = serverTimestamp();
    if (scope.kind === 'school') {
      base.schoolId = scope.schoolId;
    }
  }
  return base;
}

function buildStudentPayload(scope: SyncScope, student: StudentRecord, includeCreatedAt: boolean) {
  const cleanNisn = student.nisn.replace(/\D/g, '').padStart(10, '0').slice(0, 10);
  const base: Record<string, unknown> = {
    nisn: BLUEPRINT_LIMITS.NISN_PATTERN.test(cleanNisn) ? cleanNisn : '0000000000',
    name: sanitizeString(student.name, BLUEPRINT_LIMITS.MAX_PERSON_NAME, 'Siswa'),
    className: sanitizeString(student.className, BLUEPRINT_LIMITS.MAX_CLASS_NAME, 'X-1'),
    gender: student.gender === 'P' ? 'P' : 'L',
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    base.ownerUid = scope.uid;
    base.createdAt = serverTimestamp();
    if (scope.kind === 'school') {
      base.schoolId = scope.schoolId;
    }
  }
  return base;
}

function buildTeacherPayload(scope: SyncScope, user: UserAccount, includeCreatedAt: boolean) {
  const base: Record<string, unknown> = {
    username: sanitizeString(user.username, BLUEPRINT_LIMITS.MAX_USERNAME, 'guru'),
    role: user.role === 'admin' ? 'admin' : 'guru',
    fullName: sanitizeString(user.fullName, BLUEPRINT_LIMITS.MAX_PERSON_NAME, 'Guru'),
    nip: sanitizeString(user.nip, BLUEPRINT_LIMITS.MAX_NIP, ''),
    googleEmail: normalizeEmailKey(user.googleEmail),
    subjects: (user.subjects ?? [])
      .slice(0, BLUEPRINT_LIMITS.MAX_SUBJECTS_COUNT)
      .map((s) => sanitizeString(s, 80)),
    classes: (user.classes ?? [])
      .slice(0, BLUEPRINT_LIMITS.MAX_CLASSES_COUNT)
      .map((c) => sanitizeString(c, BLUEPRINT_LIMITS.MAX_CLASS_NAME)),
    isActive: Boolean(user.isActive),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    base.ownerUid = scope.uid;
    base.createdAt = serverTimestamp();
    if (scope.kind === 'school') {
      base.schoolId = scope.schoolId;
    }
  }
  return base;
}

function buildExamPayload(scope: SyncScope, exam: ExamConfig, includeCreatedAt: boolean) {
  const sanitizedKeys: Partial<Record<PackageCode, string[]>> = {};
  (['A', 'B', 'C'] as PackageCode[]).forEach((pkg) => {
    const list = exam.answerKeys?.[pkg];
    if (Array.isArray(list)) {
      sanitizedKeys[pkg] = list
        .slice(0, BLUEPRINT_LIMITS.MAX_QUESTIONS_COUNT)
        .map((k) => sanitizeString(k, 10, 'A'));
    }
  });

  const base: Record<string, unknown> = {
    teacherName: sanitizeString(exam.teacherName, BLUEPRINT_LIMITS.MAX_PERSON_NAME, ''),
    teacherNip: sanitizeString(exam.teacherNip, BLUEPRINT_LIMITS.MAX_NIP, ''),
    name: sanitizeString(exam.name, BLUEPRINT_LIMITS.MAX_PERSON_NAME, 'Ujian'),
    subject: sanitizeString(exam.subject, BLUEPRINT_LIMITS.MAX_SUBJECT, 'Umum'),
    targetClasses: (exam.targetClasses ?? [])
      .slice(0, BLUEPRINT_LIMITS.MAX_CLASSES_COUNT)
      .map((c) => sanitizeString(c, BLUEPRINT_LIMITS.MAX_CLASS_NAME)),
    examDate: sanitizeString(exam.examDate, BLUEPRINT_LIMITS.MAX_EXAM_DATE, ''),
    kkm: clampNumber(exam.kkm, 0, 100),
    questionCount: clampNumber(exam.questionCount, 20, 50),
    choiceCount: exam.choiceCount === 5 ? 5 : 4,
    paperSize: exam.paperSize === 'half_a4' ? 'half_a4' : 'a4',
    packageMode: exam.packageMode === 'multi' ? 'multi' : 'single',
    scoring: {
      mode: exam.scoring?.mode === 'custom' ? 'custom' : 'scale100',
      correctPoints: Number(exam.scoring?.correctPoints ?? 1),
      wrongPoints: Number(exam.scoring?.wrongPoints ?? 0),
      blankPoints: Number(exam.scoring?.blankPoints ?? 0),
    },
    answerKeys: sanitizedKeys,
    bonusQuestions: (exam.bonusQuestions ?? [])
      .slice(0, BLUEPRINT_LIMITS.MAX_QUESTIONS_COUNT)
      .map((n) => Math.trunc(Number(n) || 0)),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    base.ownerUid = scope.uid;
    base.teacherId = sanitizeString(exam.teacherId, BLUEPRINT_LIMITS.MAX_ID_LEN, 'user-guru-1');
    base.createdAt = serverTimestamp();
    if (scope.kind === 'school') {
      base.schoolId = scope.schoolId;
    }
  }
  return base;
}

function buildScanResultPayload(scope: SyncScope, result: ScanResult, includeCreatedAt: boolean) {
  const base: Record<string, unknown> = {
    nisn: sanitizeString(result.nisn, 20, '0000000000'),
    studentId: result.studentId ? sanitizeString(result.studentId, BLUEPRINT_LIMITS.MAX_ID_LEN) : null,
    studentName: sanitizeString(result.studentName, BLUEPRINT_LIMITS.MAX_PERSON_NAME, 'Siswa'),
    className: sanitizeString(result.className, BLUEPRINT_LIMITS.MAX_CLASS_NAME, '-'),
    packageCode: result.packageCode === 'B' || result.packageCode === 'C' ? result.packageCode : 'A',
    answers: (result.answers ?? [])
      .slice(0, BLUEPRINT_LIMITS.MAX_QUESTIONS_COUNT)
      .map((a) => sanitizeString(a, 10, 'KOSONG')),
    correctCount: Math.max(0, Math.trunc(result.correctCount)),
    wrongCount: Math.max(0, Math.trunc(result.wrongCount)),
    blankCount: Math.max(0, Math.trunc(result.blankCount)),
    doubleCount: Math.max(0, Math.trunc(result.doubleCount)),
    finalScore: Number(result.finalScore) || 0,
    passed: Boolean(result.passed),
    confidence: clampNumber(result.confidence, 0, 100),
    manuallyCorrected: Boolean(result.manuallyCorrected),
    scannedAt: sanitizeString(result.scannedAt, 64, new Date().toISOString()),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    base.ownerUid = scope.uid;
    base.examId = toSafeFirestoreId(result.examId);
    base.teacherId = sanitizeString(result.teacherId, BLUEPRINT_LIMITS.MAX_ID_LEN, 'user-guru-1');
    base.createdAt = serverTimestamp();
    if (scope.kind === 'school') {
      base.schoolId = scope.schoolId;
    }
  }
  return base;
}

export async function resolveActiveScope(
  uid: string,
  rawEmail: string | null | undefined,
  emailVerified = true
): Promise<SyncScope> {
  const normalizedEmail = normalizeEmailKey(rawEmail);
  if (!emailVerified) {
    return { kind: 'workspace', uid, email: normalizedEmail || null, isAdmin: false };
  }

  if (normalizedEmail === BOOTSTRAP_ADMIN_EMAIL) {
    return {
      kind: 'school',
      schoolId: SHARED_SCHOOL_ID,
      uid,
      email: normalizedEmail,
      isAdmin: true,
    };
  }

  try {
    const adminMarker = await getDoc(doc(db, 'admins', uid));
    if (adminMarker.exists()) {
      return {
        kind: 'school',
        schoolId: SHARED_SCHOOL_ID,
        uid,
        email: normalizedEmail || null,
        isAdmin: true,
      };
    }
  } catch {
    // Non-admins cannot inspect other markers; continue to member check
  }

  if (normalizedEmail && isValidEmailKey(normalizedEmail)) {
    try {
      const memberSnap = await getDoc(
        doc(db, 'schools', SHARED_SCHOOL_ID, 'members', normalizedEmail)
      );
      if (memberSnap.exists()) {
        const role = memberSnap.data()?.role === 'admin' ? 'admin' : 'guru';
        return {
          kind: 'school',
          schoolId: SHARED_SCHOOL_ID,
          uid,
          email: normalizedEmail,
          isAdmin: role === 'admin',
        };
      }
    } catch {
      // Not registered in shared school members; fall back safely to personal workspace
    }
  }

  return {
    kind: 'workspace',
    uid,
    email: normalizedEmail || null,
    isAdmin: false,
  };
}

export async function ensureScopeMeta(
  scope: SyncScope,
  settings: SchoolSettings,
  appearance?: AppearanceSettings
): Promise<void> {
  const path = getScopeRootPath(scope);
  try {
    const ref = getScopeRootRef(scope);
    const snap = await getDoc(ref);

    if (scope.kind === 'school' && !scope.isAdmin) {
      // Teachers in shared school can only update appearance, never overwrite school master metadata
      return;
    }

    if (!snap.exists()) {
      await setDoc(ref, buildWorkspacePayload(scope, settings, true, appearance));
    } else {
      await setDoc(ref, buildWorkspacePayload(scope, settings, false, appearance), { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAppearanceToScope(
  scope: SyncScope,
  settings: SchoolSettings,
  appearance: AppearanceSettings
): Promise<void> {
  const path = getScopeRootPath(scope);
  const appearancePayload = buildAppearancePayload(appearance);
  if (!appearancePayload) return;

  try {
    const ref = getScopeRootRef(scope);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      if (scope.kind === 'school' && !scope.isAdmin) return;
      await setDoc(ref, buildWorkspacePayload(scope, settings, true, appearance));
      return;
    }
    await setDoc(
      ref,
      {
        appearance: appearancePayload,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncMemberAccess(
  scope: SyncScope,
  email: string,
  role: 'admin' | 'guru',
  fullName: string
): Promise<void> {
  if (scope.kind !== 'school' || !scope.isAdmin) return;
  const cleanEmail = normalizeEmailKey(email);
  if (!isValidEmailKey(cleanEmail)) return;

  const path = `schools/${scope.schoolId}/members/${cleanEmail}`;
  try {
    const ref = doc(db, 'schools', scope.schoolId, 'members', cleanEmail);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        schoolId: scope.schoolId,
        email: cleanEmail,
        role,
        fullName: sanitizeString(fullName, BLUEPRINT_LIMITS.MAX_PERSON_NAME, 'Guru'),
        addedByUid: scope.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          role,
          fullName: sanitizeString(fullName, BLUEPRINT_LIMITS.MAX_PERSON_NAME, 'Guru'),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeMemberAccess(scope: SyncScope, email: string): Promise<void> {
  if (scope.kind !== 'school' || !scope.isAdmin) return;
  const cleanEmail = normalizeEmailKey(email);
  if (!isValidEmailKey(cleanEmail)) return;
  const path = `schools/${scope.schoolId}/members/${cleanEmail}`;
  try {
    await deleteDoc(doc(db, 'schools', scope.schoolId, 'members', cleanEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveTeacherToScope(
  scope: SyncScope,
  settings: SchoolSettings,
  teacher: UserAccount,
  previousGoogleEmail?: string
): Promise<void> {
  if (scope.kind === 'school' && !scope.isAdmin) return;
  await ensureScopeMeta(scope, settings);

  const safeId = toSafeFirestoreId(teacher.id);
  const path = `${getScopeRootPath(scope)}/teachers/${safeId}`;
  try {
    const ref = getScopeSubDocRef(scope, 'teachers', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await setDoc(ref, buildTeacherPayload(scope, teacher, false), { merge: true });
    } else {
      await setDoc(ref, buildTeacherPayload(scope, teacher, true));
    }

    const prevEmail = normalizeEmailKey(previousGoogleEmail);
    const nextEmail = normalizeEmailKey(teacher.googleEmail);
    if (prevEmail && prevEmail !== nextEmail) {
      await removeMemberAccess(scope, prevEmail);
    }
    if (nextEmail && isValidEmailKey(nextEmail)) {
      await syncMemberAccess(scope, nextEmail, teacher.role, teacher.fullName);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTeacherFromScope(
  scope: SyncScope,
  teacherId: string,
  googleEmail?: string
): Promise<void> {
  if (scope.kind === 'school' && !scope.isAdmin) return;
  const safeId = toSafeFirestoreId(teacherId);
  const path = `${getScopeRootPath(scope)}/teachers/${safeId}`;
  try {
    await deleteDoc(getScopeSubDocRef(scope, 'teachers', safeId));
    const cleanEmail = normalizeEmailKey(googleEmail);
    if (cleanEmail && isValidEmailKey(cleanEmail)) {
      await removeMemberAccess(scope, cleanEmail);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncAllToScope(scope: SyncScope, appDb: AppDatabase): Promise<number> {
  await ensureScopeMeta(scope, appDb.schoolSettings, appDb.appearance);

  const ops: Array<{
    sub: string;
    id: string;
    createData: Record<string, unknown>;
    updateData: Record<string, unknown>;
  }> = [];

  if (scope.kind === 'workspace' || scope.isAdmin) {
    for (const teacher of appDb.users.slice(0, 100)) {
      ops.push({
        sub: 'teachers',
        id: toSafeFirestoreId(teacher.id),
        createData: buildTeacherPayload(scope, teacher, true),
        updateData: buildTeacherPayload(scope, teacher, false),
      });
    }
  }

  for (const student of appDb.students.slice(0, 400)) {
    ops.push({
      sub: 'students',
      id: toSafeFirestoreId(student.id),
      createData: buildStudentPayload(scope, student, true),
      updateData: buildStudentPayload(scope, student, false),
    });
  }

  for (const exam of appDb.exams.slice(0, 100)) {
    ops.push({
      sub: 'exams',
      id: toSafeFirestoreId(exam.id),
      createData: buildExamPayload(scope, exam, true),
      updateData: buildExamPayload(scope, exam, false),
    });
  }

  for (const scan of appDb.scanResults.slice(0, 400)) {
    ops.push({
      sub: 'scanResults',
      id: toSafeFirestoreId(scan.id),
      createData: buildScanResultPayload(scope, scan, true),
      updateData: buildScanResultPayload(scope, scan, false),
    });
  }

  let written = 0;
  for (let i = 0; i < ops.length; i += 200) {
    const chunk = ops.slice(i, i + 200);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = getScopeSubDocRef(scope, op.sub, op.id);
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          batch.set(ref, op.updateData, { merge: true });
        } else {
          batch.set(ref, op.createData);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `${getScopeRootPath(scope)}/${op.sub}/${op.id}`);
      }
    }
    try {
      await batch.commit();
      written += chunk.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, getScopeRootPath(scope));
    }
  }

  if (scope.kind === 'school' && scope.isAdmin) {
    for (const teacher of appDb.users) {
      const email = normalizeEmailKey(teacher.googleEmail);
      if (email && isValidEmailKey(email)) {
        await syncMemberAccess(scope, email, teacher.role, teacher.fullName);
      }
    }
  }

  return written;
}

function mapStudentDoc(id: string, d: Record<string, unknown>): StudentRecord {
  return {
    id,
    nisn: String(d.nisn ?? ''),
    name: String(d.name ?? ''),
    className: String(d.className ?? ''),
    gender: d.gender === 'P' ? 'P' : 'L',
  };
}

function mapTeacherDoc(id: string, d: Record<string, unknown>): UserAccount {
  return {
    id,
    username: String(d.username ?? ''),
    password: '',
    role: d.role === 'admin' ? 'admin' : 'guru',
    fullName: String(d.fullName ?? ''),
    nip: String(d.nip ?? ''),
    googleEmail: d.googleEmail ? String(d.googleEmail) : undefined,
    subjects: Array.isArray(d.subjects) ? d.subjects.map(String) : [],
    classes: Array.isArray(d.classes) ? d.classes.map(String) : [],
    isActive: d.isActive !== false,
    createdAt: new Date().toISOString(),
  };
}

function mapExamDoc(id: string, d: Record<string, unknown>): ExamConfig {
  const scoring = (d.scoring ?? {}) as Record<string, unknown>;
  const answerKeys = (d.answerKeys ?? {}) as ExamConfig['answerKeys'];
  return {
    id,
    teacherId: String(d.teacherId ?? 'user-guru-1'),
    teacherName: String(d.teacherName ?? ''),
    teacherNip: String(d.teacherNip ?? ''),
    name: String(d.name ?? ''),
    subject: String(d.subject ?? ''),
    targetClasses: Array.isArray(d.targetClasses) ? d.targetClasses.map(String) : [],
    examDate: String(d.examDate ?? ''),
    kkm: Number(d.kkm ?? 75),
    questionCount: (Number(d.questionCount) || 20) as ExamConfig['questionCount'],
    choiceCount: d.choiceCount === 5 ? 5 : 4,
    paperSize: d.paperSize === 'half_a4' ? 'half_a4' : 'a4',
    packageMode: d.packageMode === 'multi' ? 'multi' : 'single',
    scoring: {
      mode: scoring.mode === 'custom' ? 'custom' : 'scale100',
      correctPoints: Number(scoring.correctPoints ?? 1),
      wrongPoints: Number(scoring.wrongPoints ?? 0),
      blankPoints: Number(scoring.blankPoints ?? 0),
    },
    answerKeys: answerKeys ?? { A: [], B: [], C: [] },
    bonusQuestions: Array.isArray(d.bonusQuestions) ? d.bonusQuestions.map(Number) : [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function mapScanResultDoc(id: string, d: Record<string, unknown>): ScanResult {
  return {
    id,
    examId: String(d.examId ?? ''),
    teacherId: String(d.teacherId ?? 'user-guru-1'),
    nisn: String(d.nisn ?? ''),
    studentId: d.studentId ? String(d.studentId) : null,
    studentName: String(d.studentName ?? ''),
    className: String(d.className ?? ''),
    packageCode: d.packageCode === 'B' || d.packageCode === 'C' ? d.packageCode : 'A',
    answers: Array.isArray(d.answers)
      ? d.answers.map((v): BubbleReadState => {
          const s = String(v).toUpperCase();
          if (s === 'A' || s === 'B' || s === 'C' || s === 'D' || s === 'E' || s === 'GANDA') {
            return s;
          }
          return 'KOSONG';
        })
      : [],
    correctCount: Number(d.correctCount ?? 0),
    wrongCount: Number(d.wrongCount ?? 0),
    blankCount: Number(d.blankCount ?? 0),
    doubleCount: Number(d.doubleCount ?? 0),
    finalScore: Number(d.finalScore ?? 0),
    passed: Boolean(d.passed),
    confidence: Number(d.confidence ?? 0),
    manuallyCorrected: Boolean(d.manuallyCorrected),
    scannedAt: String(d.scannedAt ?? new Date().toISOString()),
  };
}

function mapWorkspaceMeta(d: Record<string, unknown>): {
  schoolSettings: Partial<SchoolSettings>;
  appearance?: Partial<AppearanceSettings>;
} {
  const schoolSettings: Partial<SchoolSettings> = {
    schoolName: String(d.schoolName ?? 'Sekolah'),
    departmentName: String(d.departmentName ?? ''),
    schoolAddress: String(d.schoolAddress ?? ''),
    academicYear: String(d.academicYear ?? '2025/2026'),
    semester: d.semester === 'Genap' ? 'Genap' : 'Ganjil',
    principalName: String(d.principalName ?? ''),
    principalNip: String(d.principalNip ?? ''),
    defaultKkm: Number(d.defaultKkm ?? 75),
    defaultOmrSensitivity: Number(d.defaultOmrSensitivity ?? 0.25),
  };

  let appearance: Partial<AppearanceSettings> | undefined;
  if (d.appearance && typeof d.appearance === 'object') {
    const app = d.appearance as Record<string, unknown>;
    appearance = {
      themeMode: app.themeMode === 'dark' ? 'dark' : 'light',
      colorPalette: normalizeColorPalette(app.colorPalette),
      fontFamily:
        app.fontFamily === 'poppins' || app.fontFamily === 'nunito' || app.fontFamily === 'ibm_plex'
          ? app.fontFamily
          : 'jakarta',
      backgroundImageMode: (app.backgroundImageMode ?? 'none') as AppearanceSettings['backgroundImageMode'],
      backgroundOpacity: clampNumber(Number(app.backgroundOpacity ?? 25), 5, 80),
      backgroundAnimation: (app.backgroundAnimation ?? 'none') as AppearanceSettings['backgroundAnimation'],
    };
  }

  return { schoolSettings, appearance };
}

export async function loadScopeFromFirestore(scope: SyncScope): Promise<{
  hasWorkspace: boolean;
  schoolSettings?: Partial<SchoolSettings>;
  appearance?: Partial<AppearanceSettings>;
  teachers: UserAccount[];
  students: StudentRecord[];
  exams: ExamConfig[];
  scanResults: ScanResult[];
  sheetLinks: SheetLinkRecord[];
}> {
  const rootPath = getScopeRootPath(scope);
  let hasWorkspace = false;
  let schoolSettings: Partial<SchoolSettings> | undefined;
  let appearance: Partial<AppearanceSettings> | undefined;

  try {
    const wsSnap = await getDoc(getScopeRootRef(scope));
    if (wsSnap.exists()) {
      hasWorkspace = true;
      const mapped = mapWorkspaceMeta(wsSnap.data() as Record<string, unknown>);
      schoolSettings = mapped.schoolSettings;
      appearance = mapped.appearance;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, rootPath);
  }

  if (!hasWorkspace) {
    return {
      hasWorkspace: false,
      teachers: [],
      students: [],
      exams: [],
      scanResults: [],
      sheetLinks: [],
    };
  }

  const filterConstraint = getScopeListFilter(scope);

  const teachers: UserAccount[] = [];
  try {
    const q = query(getScopeSubCollection(scope, 'teachers'), filterConstraint, limit(150));
    const snaps = await getDocs(q);
    snaps.forEach((s) => teachers.push(mapTeacherDoc(s.id, s.data() as Record<string, unknown>)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${rootPath}/teachers`);
  }

  const students: StudentRecord[] = [];
  try {
    const q = query(getScopeSubCollection(scope, 'students'), filterConstraint, limit(500));
    const snaps = await getDocs(q);
    snaps.forEach((s) => students.push(mapStudentDoc(s.id, s.data() as Record<string, unknown>)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${rootPath}/students`);
  }

  const exams: ExamConfig[] = [];
  try {
    const q = query(getScopeSubCollection(scope, 'exams'), filterConstraint, limit(150));
    const snaps = await getDocs(q);
    snaps.forEach((s) => exams.push(mapExamDoc(s.id, s.data() as Record<string, unknown>)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${rootPath}/exams`);
  }

  const scanResults: ScanResult[] = [];
  try {
    const q = query(getScopeSubCollection(scope, 'scanResults'), filterConstraint, limit(500));
    const snaps = await getDocs(q);
    snaps.forEach((s) => scanResults.push(mapScanResultDoc(s.id, s.data() as Record<string, unknown>)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${rootPath}/scanResults`);
  }

  const sheetLinks: SheetLinkRecord[] = [];
  try {
    const q = query(getScopeSubCollection(scope, 'sheetLinks'), filterConstraint, limit(50));
    const snaps = await getDocs(q);
    snaps.forEach((s) => {
      const d = s.data();
      sheetLinks.push({
        id: s.id,
        spreadsheetId: String(d.spreadsheetId ?? ''),
        spreadsheetUrl: d.spreadsheetUrl ? String(d.spreadsheetUrl) : undefined,
        title: String(d.title ?? ''),
        sheetTitle: d.sheetTitle ? String(d.sheetTitle) : undefined,
        kind: d.kind === 'students' ? 'students' : 'results',
        examId: d.examId ? String(d.examId) : undefined,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${rootPath}/sheetLinks`);
  }

  return {
    hasWorkspace,
    schoolSettings,
    appearance,
    teachers,
    students,
    exams,
    scanResults,
    sheetLinks,
  };
}

export function subscribeToCloudScope(
  scope: SyncScope,
  callbacks: CloudSyncCallbacks
): () => void {
  const rootPath = getScopeRootPath(scope);
  const filterConstraint = getScopeListFilter(scope);

  const unsubMeta = onSnapshot(
    getScopeRootRef(scope),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onWorkspaceMeta({ exists: false });
        return;
      }
      const mapped = mapWorkspaceMeta(snap.data() as Record<string, unknown>);
      callbacks.onWorkspaceMeta({
        exists: true,
        schoolSettings: mapped.schoolSettings,
        appearance: mapped.appearance,
      });
    },
    (err) => {
      callbacks.onError?.(err.message);
      console.error('Firestore meta listener error:', rootPath, err);
    }
  );

  const unsubTeachers = onSnapshot(
    query(getScopeSubCollection(scope, 'teachers'), filterConstraint, limit(150)),
    (snaps) => {
      const list: UserAccount[] = [];
      snaps.forEach((s) => list.push(mapTeacherDoc(s.id, s.data() as Record<string, unknown>)));
      callbacks.onTeachers(list);
    },
    (err) => {
      callbacks.onError?.(err.message);
      console.error('Firestore teachers listener error:', `${rootPath}/teachers`, err);
    }
  );

  const unsubStudents = onSnapshot(
    query(getScopeSubCollection(scope, 'students'), filterConstraint, limit(500)),
    (snaps) => {
      const list: StudentRecord[] = [];
      snaps.forEach((s) => list.push(mapStudentDoc(s.id, s.data() as Record<string, unknown>)));
      callbacks.onStudents(list);
    },
    (err) => {
      callbacks.onError?.(err.message);
      console.error('Firestore students listener error:', `${rootPath}/students`, err);
    }
  );

  const unsubExams = onSnapshot(
    query(getScopeSubCollection(scope, 'exams'), filterConstraint, limit(150)),
    (snaps) => {
      const list: ExamConfig[] = [];
      snaps.forEach((s) => list.push(mapExamDoc(s.id, s.data() as Record<string, unknown>)));
      callbacks.onExams(list);
    },
    (err) => {
      callbacks.onError?.(err.message);
      console.error('Firestore exams listener error:', `${rootPath}/exams`, err);
    }
  );

  const unsubResults = onSnapshot(
    query(getScopeSubCollection(scope, 'scanResults'), filterConstraint, limit(500)),
    (snaps) => {
      const list: ScanResult[] = [];
      snaps.forEach((s) => list.push(mapScanResultDoc(s.id, s.data() as Record<string, unknown>)));
      callbacks.onScanResults(list);
    },
    (err) => {
      callbacks.onError?.(err.message);
      console.error('Firestore scanResults listener error:', `${rootPath}/scanResults`, err);
    }
  );

  return () => {
    unsubMeta();
    unsubTeachers();
    unsubStudents();
    unsubExams();
    unsubResults();
  };
}

export async function saveStudentToScope(
  scope: SyncScope,
  settings: SchoolSettings,
  student: StudentRecord
): Promise<void> {
  await ensureScopeMeta(scope, settings);
  const safeId = toSafeFirestoreId(student.id);
  const path = `${getScopeRootPath(scope)}/students/${safeId}`;
  try {
    const ref = getScopeSubDocRef(scope, 'students', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await setDoc(ref, buildStudentPayload(scope, student, false), { merge: true });
    } else {
      await setDoc(ref, buildStudentPayload(scope, student, true));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveStudentsBatchToScope(
  scope: SyncScope,
  settings: SchoolSettings,
  students: StudentRecord[]
): Promise<void> {
  if (students.length === 0) return;
  await ensureScopeMeta(scope, settings);

  const rootPath = getScopeRootPath(scope);
  for (let i = 0; i < students.length; i += 200) {
    const chunk = students.slice(i, i + 200);
    const batch = writeBatch(db);
    for (const student of chunk) {
      const safeId = toSafeFirestoreId(student.id);
      const ref = getScopeSubDocRef(scope, 'students', safeId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        batch.set(ref, buildStudentPayload(scope, student, false), { merge: true });
      } else {
        batch.set(ref, buildStudentPayload(scope, student, true));
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${rootPath}/students`);
    }
  }
}

export async function deleteStudentsBatchFromScope(
  scope: SyncScope,
  studentIds: string[]
): Promise<void> {
  if (studentIds.length === 0) return;
  const rootPath = getScopeRootPath(scope);
  for (let i = 0; i < studentIds.length; i += 200) {
    const chunk = studentIds.slice(i, i + 200);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.delete(getScopeSubDocRef(scope, 'students', toSafeFirestoreId(id)));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${rootPath}/students`);
    }
  }
}

export async function deleteStudentFromScope(scope: SyncScope, studentId: string): Promise<void> {
  const safeId = toSafeFirestoreId(studentId);
  const path = `${getScopeRootPath(scope)}/students/${safeId}`;
  try {
    await deleteDoc(getScopeSubDocRef(scope, 'students', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveExamToScope(
  scope: SyncScope,
  settings: SchoolSettings,
  exam: ExamConfig
): Promise<void> {
  await ensureScopeMeta(scope, settings);
  const safeId = toSafeFirestoreId(exam.id);
  const path = `${getScopeRootPath(scope)}/exams/${safeId}`;
  try {
    const ref = getScopeSubDocRef(scope, 'exams', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await setDoc(ref, buildExamPayload(scope, exam, false), { merge: true });
    } else {
      await setDoc(ref, buildExamPayload(scope, exam, true));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteExamFromScope(scope: SyncScope, examId: string): Promise<void> {
  const safeId = toSafeFirestoreId(examId);
  const path = `${getScopeRootPath(scope)}/exams/${safeId}`;
  try {
    await deleteDoc(getScopeSubDocRef(scope, 'exams', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveScanResultToScope(
  scope: SyncScope,
  settings: SchoolSettings,
  exam: ExamConfig | undefined,
  result: ScanResult
): Promise<void> {
  await ensureScopeMeta(scope, settings);
  if (exam) {
    await saveExamToScope(scope, settings, exam);
  }
  const safeId = toSafeFirestoreId(result.id);
  const path = `${getScopeRootPath(scope)}/scanResults/${safeId}`;
  try {
    const ref = getScopeSubDocRef(scope, 'scanResults', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await setDoc(ref, buildScanResultPayload(scope, result, false), { merge: true });
    } else {
      await setDoc(ref, buildScanResultPayload(scope, result, true));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteScanResultFromScope(scope: SyncScope, resultId: string): Promise<void> {
  const safeId = toSafeFirestoreId(resultId);
  const path = `${getScopeRootPath(scope)}/scanResults/${safeId}`;
  try {
    await deleteDoc(getScopeSubDocRef(scope, 'scanResults', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSheetLinkToScope(
  scope: SyncScope,
  settings: SchoolSettings,
  link: SheetLinkRecord
): Promise<void> {
  await ensureScopeMeta(scope, settings);
  const safeId = toSafeFirestoreId(link.id);
  const path = `${getScopeRootPath(scope)}/sheetLinks/${safeId}`;
  try {
    const ref = getScopeSubDocRef(scope, 'sheetLinks', safeId);
    const snap = await getDoc(ref);
    const base: Record<string, unknown> = {
      spreadsheetUrl: sanitizeString(link.spreadsheetUrl, BLUEPRINT_LIMITS.MAX_SPREADSHEET_URL),
      title: sanitizeString(link.title, BLUEPRINT_LIMITS.MAX_TITLE, 'Google Sheet'),
      sheetTitle: sanitizeString(link.sheetTitle, 120),
      kind: link.kind === 'students' ? 'students' : 'results',
      examId: sanitizeString(link.examId, BLUEPRINT_LIMITS.MAX_ID_LEN),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await setDoc(ref, base, { merge: true });
    } else {
      const createBase: Record<string, unknown> = {
        ...base,
        ownerUid: scope.uid,
        spreadsheetId: sanitizeString(link.spreadsheetId, BLUEPRINT_LIMITS.MAX_SPREADSHEET_ID),
        createdAt: serverTimestamp(),
      };
      if (scope.kind === 'school') {
        createBase.schoolId = scope.schoolId;
      }
      await setDoc(ref, createBase);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
