import crypto from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  ensureSchema,
  getPool,
  isDatabaseConnectivityError,
  isPostgresConfigured,
  resetPool,
} from './db.ts';
import { verifyBearerToken } from './firebaseAdmin.ts';

const SHARED_SCHOOL_ID = 'utama';
const SHARED_SCOPE_KEY = `school:${SHARED_SCHOOL_ID}`;
const BOOTSTRAP_ADMIN_EMAIL = 'yahyatamtowi8@gmail.com';
const ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const SCHOOL_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface ResolvedScope {
  scopeKey: string;
  uid: string;
  email: string;
  isAdmin: boolean;
  kind: 'school' | 'workspace';
}

interface SchoolTokenPayload {
  uid: string;
  username: string;
  role: 'admin' | 'guru';
  scopeKey: string;
  exp: number;
}

const SEED_AUTH_FALLBACK = [
  {
    id: 'usr-admin-1',
    username: 'admin',
    password: 'admin123',
    role: 'admin' as const,
    fullName: 'Drs. Hendra Wijaya, M.Pd.',
    nip: '197204181998021003',
    googleEmail: undefined,
    subjects: [] as string[],
    classes: [] as string[],
    isActive: true,
    createdAt: '2026-01-10T07:00:00.000Z',
  },
  {
    id: 'usr-guru-1',
    username: 'guru',
    password: 'guru123',
    role: 'guru' as const,
    fullName: 'Budi Santoso, S.Pd., M.Si.',
    nip: '198605122010011014',
    googleEmail: undefined,
    subjects: ['Matematika', 'Fisika'],
    classes: ['X-1', 'X-2', 'XI-IPA-1'],
    isActive: true,
    createdAt: '2026-01-10T07:05:00.000Z',
  },
  {
    id: 'usr-guru-2',
    username: 'siti.rahma',
    password: 'guru123',
    role: 'guru' as const,
    fullName: 'Siti Rahmawati, S.Pd.',
    nip: '199011242015032006',
    googleEmail: undefined,
    subjects: ['Bahasa Indonesia', 'Bahasa Inggris'],
    classes: ['X-1', 'XI-IPA-1', 'XII-IPS-1'],
    isActive: true,
    createdAt: '2026-01-10T07:10:00.000Z',
  },
];

async function getOrCreateSigningSecret(pool: Pool, scopeKey: string): Promise<string> {
  const generated = crypto.randomBytes(32).toString('hex');
  await pool.query(
    `INSERT INTO school_auth_secrets (scope_key, secret, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (scope_key) DO NOTHING`,
    [scopeKey, generated]
  );
  const res = await pool.query<{ secret: string }>(
    'SELECT secret FROM school_auth_secrets WHERE scope_key = $1 LIMIT 1',
    [scopeKey]
  );
  return res.rows[0]?.secret ?? generated;
}

function createSchoolSessionToken(secret: string, payload: SchoolTokenPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${sig}`;
}

async function verifySchoolSessionToken(
  pool: Pool,
  token: string
): Promise<ResolvedScope | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  let parsed: SchoolTokenPayload;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SchoolTokenPayload;
  } catch {
    return null;
  }

  if (
    !parsed ||
    typeof parsed.uid !== 'string' ||
    typeof parsed.scopeKey !== 'string' ||
    typeof parsed.exp !== 'number' ||
    parsed.exp <= Date.now()
  ) {
    return null;
  }

  const secret = await getOrCreateSigningSecret(pool, parsed.scopeKey);
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  const teacherRes = await pool.query<{ role: string; is_active: boolean; google_email: string | null }>(
    'SELECT role, is_active, google_email FROM teachers WHERE scope_key = $1 AND id = $2 LIMIT 1',
    [parsed.scopeKey, parsed.uid]
  );

  if (teacherRes.rows.length > 0) {
    const row = teacherRes.rows[0];
    if (!row.is_active) {
      return null;
    }
    return {
      scopeKey: parsed.scopeKey,
      uid: parsed.uid,
      email: normalizeEmail(row.google_email),
      isAdmin: row.role === 'admin',
      kind: 'school',
    };
  }

  // Allow default seed accounts only while DB has no teachers stored yet
  const countRes = await pool.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM teachers WHERE scope_key = $1',
    [parsed.scopeKey]
  );
  const totalTeachers = Number(countRes.rows[0]?.count ?? 0);
  if (totalTeachers === 0) {
    const seedMatch = SEED_AUTH_FALLBACK.find((u) => u.id === parsed.uid);
    if (seedMatch) {
      return {
        scopeKey: parsed.scopeKey,
        uid: seedMatch.id,
        email: '',
        isAdmin: seedMatch.role === 'admin',
        kind: 'school',
      };
    }
  }

  return null;
}

export interface HttpSyncRequest {
  method: string;
  url: string;
  authorizationHeader?: string | null;
  bodyText?: string;
}

export interface HttpSyncResponse {
  status: number;
  body: Record<string, unknown>;
}

function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

function assertValidId(val: unknown, label: string): string {
  if (typeof val !== 'string' || !ID_REGEX.test(val)) {
    throw new HttpValidationError(`${label} tidak valid.`);
  }
  return val;
}

function boundStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
}

class HttpValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

async function resolveScope(pool: Pool, user: DecodedIdToken): Promise<ResolvedScope> {
  const email = normalizeEmail(user.email);
  if (email === BOOTSTRAP_ADMIN_EMAIL) {
    return {
      scopeKey: SHARED_SCOPE_KEY,
      uid: user.uid,
      email,
      isAdmin: true,
      kind: 'school',
    };
  }

  if (email) {
    const memberRes = await pool.query<{ role: string }>(
      'SELECT role FROM school_members WHERE school_id = $1 AND email = $2 LIMIT 1',
      [SHARED_SCHOOL_ID, email]
    );
    if (memberRes.rows.length > 0) {
      return {
        scopeKey: SHARED_SCOPE_KEY,
        uid: user.uid,
        email,
        isAdmin: memberRes.rows[0].role === 'admin',
        kind: 'school',
      };
    }

    const teacherRes = await pool.query<{ role: string }>(
      'SELECT role FROM teachers WHERE scope_key = $1 AND LOWER(google_email) = $2 AND is_active = TRUE LIMIT 1',
      [SHARED_SCOPE_KEY, email]
    );
    if (teacherRes.rows.length > 0) {
      const role = teacherRes.rows[0].role === 'admin' ? 'admin' : 'guru';
      return {
        scopeKey: SHARED_SCOPE_KEY,
        uid: user.uid,
        email,
        isAdmin: role === 'admin',
        kind: 'school',
      };
    }
  }

  return {
    scopeKey: `workspace:${user.uid}`,
    uid: user.uid,
    email,
    isAdmin: true,
    kind: 'workspace',
  };
}

function mapWorkspaceRow(row: Record<string, unknown>) {
  return {
    schoolSettings: {
      schoolName: String(row.school_name ?? 'SMA Negeri 1 Nusantara'),
      departmentName: String(row.department_name ?? ''),
      schoolAddress: String(row.school_address ?? ''),
      academicYear: String(row.academic_year ?? '2026/2027'),
      semester: row.semester === 'Genap' ? 'Genap' : 'Ganjil',
      principalName: String(row.principal_name ?? ''),
      principalNip: String(row.principal_nip ?? ''),
      defaultKkm: Number(row.default_kkm ?? 75),
      defaultOmrSensitivity: Number(row.default_omr_sensitivity ?? 0.3),
      schoolLogoDataUrl: (row.school_logo_data_url as string | null | undefined) ?? null,
    },
    appearance:
      row.appearance && typeof row.appearance === 'object' ? row.appearance : undefined,
  };
}

function mapTeacherRow(
  row: Record<string, unknown>,
  options?: { isAdmin?: boolean; selfUid?: string }
) {
  const id = String(row.id);
  const canReadPassword = !options || Boolean(options.isAdmin) || options.selfUid === id;
  return {
    id,
    username: String(row.username),
    password: canReadPassword ? String(row.password ?? '') : '',
    role: row.role === 'admin' ? 'admin' : 'guru',
    fullName: String(row.full_name),
    nip: String(row.nip ?? ''),
    googleEmail: (row.google_email as string | null | undefined) ?? undefined,
    subjects: Array.isArray(row.subjects) ? row.subjects.map(String) : [],
    classes: Array.isArray(row.classes) ? row.classes.map(String) : [],
    isActive: Boolean(row.is_active),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? new Date().toISOString()),
  };
}

function mapStudentRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    nisn: String(row.nisn),
    name: String(row.name),
    className: String(row.class_name),
    gender: row.gender === 'P' ? 'P' : 'L',
  };
}

function mapExamRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    teacherId: String(row.teacher_id),
    teacherName: String(row.teacher_name ?? ''),
    teacherNip: String(row.teacher_nip ?? ''),
    name: String(row.name),
    subject: String(row.subject),
    targetClasses: Array.isArray(row.target_classes) ? row.target_classes.map(String) : [],
    examDate: String(row.exam_date ?? ''),
    kkm: Number(row.kkm ?? 75),
    questionCount: Number(row.question_count ?? 20),
    choiceCount: Number(row.choice_count ?? 5) === 4 ? 4 : 5,
    paperSize: row.paper_size === 'half_a4' ? 'half_a4' : 'a4',
    packageMode: row.package_mode === 'multi' ? 'multi' : 'single',
    scoring: row.scoring,
    answerKeys: row.answer_keys,
    bonusQuestions: Array.isArray(row.bonus_questions) ? row.bonus_questions.map(Number) : [],
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? new Date().toISOString()),
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapScanResultRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    examId: String(row.exam_id),
    teacherId: String(row.teacher_id),
    nisn: String(row.nisn),
    studentId: (row.student_id as string | null | undefined) ?? null,
    studentName: String(row.student_name),
    className: String(row.class_name ?? ''),
    packageCode: row.package_code === 'B' || row.package_code === 'C' ? row.package_code : 'A',
    answers: Array.isArray(row.answers) ? row.answers.map(String) : [],
    correctCount: Number(row.correct_count ?? 0),
    wrongCount: Number(row.wrong_count ?? 0),
    blankCount: Number(row.blank_count ?? 0),
    doubleCount: Number(row.double_count ?? 0),
    finalScore: Number(row.final_score ?? 0),
    passed: Boolean(row.passed),
    confidence: Number(row.confidence ?? 0),
    manuallyCorrected: Boolean(row.manually_corrected),
    scannedAt: String(row.scanned_at ?? new Date().toISOString()),
  };
}

function mapActivityRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    actorName: String(row.actor_name),
    actorRole: row.actor_role === 'admin' ? 'admin' : 'guru',
    description: String(row.description),
    timestamp:
      row.timestamp instanceof Date
        ? row.timestamp.toISOString()
        : String(row.timestamp ?? new Date().toISOString()),
  };
}

async function upsertWorkspace(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  schoolSettings: Record<string, unknown>,
  appearance?: Record<string, unknown>
) {
  const hasLogoField = Object.prototype.hasOwnProperty.call(schoolSettings, 'schoolLogoDataUrl');
  const logoVal =
    typeof schoolSettings.schoolLogoDataUrl === 'string'
      ? schoolSettings.schoolLogoDataUrl.slice(0, 600000)
      : null;

  await client.query(
    `INSERT INTO school_workspaces (
      scope_key, owner_uid, school_id, school_name, department_name, school_address,
      academic_year, semester, principal_name, principal_nip,
      default_kkm, default_omr_sensitivity, school_logo_data_url, appearance, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10,
      $11, $12, $13, $14::jsonb, NOW(), NOW()
    )
    ON CONFLICT (scope_key) DO UPDATE SET
      school_name = EXCLUDED.school_name,
      department_name = EXCLUDED.department_name,
      school_address = EXCLUDED.school_address,
      academic_year = EXCLUDED.academic_year,
      semester = EXCLUDED.semester,
      principal_name = EXCLUDED.principal_name,
      principal_nip = EXCLUDED.principal_nip,
      default_kkm = EXCLUDED.default_kkm,
      default_omr_sensitivity = EXCLUDED.default_omr_sensitivity,
      school_logo_data_url = CASE
        WHEN $16::boolean THEN EXCLUDED.school_logo_data_url
        ELSE school_workspaces.school_logo_data_url
      END,
      appearance = CASE
        WHEN $15::boolean THEN EXCLUDED.appearance
        ELSE school_workspaces.appearance
      END,
      updated_at = clock_timestamp()`,
    [
      scope.scopeKey,
      scope.uid,
      scope.kind === 'school' ? SHARED_SCHOOL_ID : null,
      boundStr(schoolSettings.schoolName, 160, 'SMA Negeri 1 Nusantara'),
      boundStr(schoolSettings.departmentName, 160, ''),
      boundStr(schoolSettings.schoolAddress, 240, ''),
      boundStr(schoolSettings.academicYear, 40, '2026/2027'),
      schoolSettings.semester === 'Genap' ? 'Genap' : 'Ganjil',
      boundStr(schoolSettings.principalName, 120, ''),
      boundStr(schoolSettings.principalNip, 40, ''),
      Number(schoolSettings.defaultKkm ?? 75),
      Number(schoolSettings.defaultOmrSensitivity ?? 0.3),
      logoVal,
      JSON.stringify(appearance ?? {}),
      Boolean(appearance),
      hasLogoField,
    ]
  );
}

async function upsertTeacher(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  teacher: Record<string, unknown>
) {
  const id = assertValidId(teacher.id, 'ID guru');
  const googleEmail = normalizeEmail(teacher.googleEmail as string | undefined) || null;
  const role = teacher.role === 'admin' ? 'admin' : 'guru';
  const fullName = boundStr(teacher.fullName, 160, 'Guru');
  const subjects = Array.isArray(teacher.subjects)
    ? teacher.subjects.slice(0, 30).map((s) => boundStr(s, 80))
    : [];
  const classes = Array.isArray(teacher.classes)
    ? teacher.classes.slice(0, 40).map((c) => boundStr(c, 40))
    : [];

  await client.query(
    `INSERT INTO teachers (
      id, scope_key, owner_uid, username, password, role, full_name, nip,
      google_email, subjects, classes, is_active, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10::jsonb, $11::jsonb, $12, NOW(), clock_timestamp()
    )
    ON CONFLICT (scope_key, id) DO UPDATE SET
      username = EXCLUDED.username,
      password = EXCLUDED.password,
      role = EXCLUDED.role,
      full_name = EXCLUDED.full_name,
      nip = EXCLUDED.nip,
      google_email = EXCLUDED.google_email,
      subjects = EXCLUDED.subjects,
      classes = EXCLUDED.classes,
      is_active = EXCLUDED.is_active,
      updated_at = clock_timestamp()`,
    [
      id,
      scope.scopeKey,
      scope.uid,
      boundStr(teacher.username, 80),
      boundStr(teacher.password, 120),
      role,
      fullName,
      boundStr(teacher.nip, 40),
      googleEmail ? googleEmail.slice(0, 200) : null,
      JSON.stringify(subjects),
      JSON.stringify(classes),
      Boolean(teacher.isActive ?? true),
    ]
  );

  if (scope.kind === 'school' && googleEmail) {
    if (teacher.isActive === false) {
      await client.query(
        'DELETE FROM school_members WHERE school_id = $1 AND email = $2',
        [SHARED_SCHOOL_ID, googleEmail]
      );
    } else {
      await client.query(
        `INSERT INTO school_members (school_id, email, role, full_name, added_by_uid, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (school_id, email) DO UPDATE SET
           role = EXCLUDED.role,
           full_name = EXCLUDED.full_name,
           updated_at = NOW()`,
        [SHARED_SCHOOL_ID, googleEmail, role, fullName, scope.uid]
      );
    }
  }
}

async function upsertStudent(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  student: Record<string, unknown>
) {
  const id = assertValidId(student.id, 'ID siswa');
  const nisn = boundStr(student.nisn, 10).replace(/\D/g, '').padStart(10, '0').slice(0, 10);
  await client.query(
    `INSERT INTO students (
      id, scope_key, owner_uid, nisn, name, class_name, gender, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
    ON CONFLICT (scope_key, id) DO UPDATE SET
      nisn = EXCLUDED.nisn,
      name = EXCLUDED.name,
      class_name = EXCLUDED.class_name,
      gender = EXCLUDED.gender,
      updated_at = clock_timestamp()`,
    [
      id,
      scope.scopeKey,
      scope.uid,
      nisn,
      boundStr(student.name, 160, 'Siswa'),
      boundStr(student.className, 40, '-'),
      student.gender === 'P' ? 'P' : 'L',
    ]
  );
}

async function upsertStudentsBatch(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  students: Record<string, unknown>[]
) {
  const chunkSize = 100;
  for (let offset = 0; offset < students.length; offset += chunkSize) {
    const chunk = students.slice(offset, offset + chunkSize);
    const valuesSql: string[] = [];
    const params: unknown[] = [];

    chunk.forEach((student, idx) => {
      const id = assertValidId(student.id, 'ID siswa');
      const nisn = boundStr(student.nisn, 10).replace(/\D/g, '').padStart(10, '0').slice(0, 10);
      const base = idx * 7;
      valuesSql.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, NOW(), clock_timestamp())`
      );
      params.push(
        id,
        scope.scopeKey,
        scope.uid,
        nisn,
        boundStr(student.name, 160, 'Siswa'),
        boundStr(student.className, 40, '-'),
        student.gender === 'P' ? 'P' : 'L'
      );
    });

    if (valuesSql.length > 0) {
      await client.query(
        `INSERT INTO students (
          id, scope_key, owner_uid, nisn, name, class_name, gender, created_at, updated_at
        ) VALUES ${valuesSql.join(', ')}
        ON CONFLICT (scope_key, id) DO UPDATE SET
          nisn = EXCLUDED.nisn,
          name = EXCLUDED.name,
          class_name = EXCLUDED.class_name,
          gender = EXCLUDED.gender,
          updated_at = clock_timestamp()`,
        params
      );
    }
  }
}

async function upsertExam(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  exam: Record<string, unknown>
) {
  const id = assertValidId(exam.id, 'ID ujian');
  const targetClasses = Array.isArray(exam.targetClasses)
    ? exam.targetClasses.slice(0, 40).map((c) => boundStr(c, 40))
    : [];
  const bonusQuestions = Array.isArray(exam.bonusQuestions)
    ? exam.bonusQuestions.slice(0, 50).map(Number)
    : [];
  await client.query(
    `INSERT INTO exams (
      id, scope_key, owner_uid, teacher_id, teacher_name, teacher_nip,
      name, subject, target_classes, exam_date, kkm, question_count, choice_count,
      paper_size, package_mode, scoring, answer_keys, bonus_questions, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6,
      $7, $8, $9::jsonb, $10, $11, $12, $13,
      $14, $15, $16::jsonb, $17::jsonb, $18::jsonb, NOW(), clock_timestamp()
    )
    ON CONFLICT (scope_key, id) DO UPDATE SET
      teacher_name = EXCLUDED.teacher_name,
      teacher_nip = EXCLUDED.teacher_nip,
      name = EXCLUDED.name,
      subject = EXCLUDED.subject,
      target_classes = EXCLUDED.target_classes,
      exam_date = EXCLUDED.exam_date,
      kkm = EXCLUDED.kkm,
      question_count = EXCLUDED.question_count,
      choice_count = EXCLUDED.choice_count,
      paper_size = EXCLUDED.paper_size,
      package_mode = EXCLUDED.package_mode,
      scoring = EXCLUDED.scoring,
      answer_keys = EXCLUDED.answer_keys,
      bonus_questions = EXCLUDED.bonus_questions,
      updated_at = clock_timestamp()`,
    [
      id,
      scope.scopeKey,
      scope.uid,
      boundStr(exam.teacherId, 128, scope.uid),
      boundStr(exam.teacherName, 160),
      boundStr(exam.teacherNip, 40),
      boundStr(exam.name, 160, 'Ujian'),
      boundStr(exam.subject, 100, 'Umum'),
      JSON.stringify(targetClasses),
      boundStr(exam.examDate, 32),
      Number(exam.kkm ?? 75),
      Math.min(50, Math.max(20, Number(exam.questionCount ?? 20))),
      Number(exam.choiceCount) === 4 ? 4 : 5,
      exam.paperSize === 'half_a4' ? 'half_a4' : 'a4',
      exam.packageMode === 'multi' ? 'multi' : 'single',
      JSON.stringify(exam.scoring ?? { mode: 'scale100', correctPoints: 1, wrongPoints: 0, blankPoints: 0 }),
      JSON.stringify(exam.answerKeys ?? { A: [] }),
      JSON.stringify(bonusQuestions),
    ]
  );
}

async function upsertScanResult(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  result: Record<string, unknown>
) {
  const id = assertValidId(result.id, 'ID hasil pindai');
  const examId = assertValidId(result.examId, 'ID ujian');
  const answers = Array.isArray(result.answers)
    ? result.answers.slice(0, 50).map((a) => boundStr(a, 10))
    : [];
  const pkg = result.packageCode === 'B' || result.packageCode === 'C' ? result.packageCode : 'A';
  await client.query(
    `INSERT INTO scan_results (
      id, scope_key, owner_uid, exam_id, teacher_id, nisn, student_id,
      student_name, class_name, package_code, answers,
      correct_count, wrong_count, blank_count, double_count,
      final_score, passed, confidence, manually_corrected, scanned_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11::jsonb,
      $12, $13, $14, $15,
      $16, $17, $18, $19, $20, clock_timestamp()
    )
    ON CONFLICT (scope_key, id) DO UPDATE SET
      nisn = EXCLUDED.nisn,
      student_id = EXCLUDED.student_id,
      student_name = EXCLUDED.student_name,
      class_name = EXCLUDED.class_name,
      package_code = EXCLUDED.package_code,
      answers = EXCLUDED.answers,
      correct_count = EXCLUDED.correct_count,
      wrong_count = EXCLUDED.wrong_count,
      blank_count = EXCLUDED.blank_count,
      double_count = EXCLUDED.double_count,
      final_score = EXCLUDED.final_score,
      passed = EXCLUDED.passed,
      confidence = EXCLUDED.confidence,
      manually_corrected = EXCLUDED.manually_corrected,
      scanned_at = EXCLUDED.scanned_at,
      updated_at = clock_timestamp()`,
    [
      id,
      scope.scopeKey,
      scope.uid,
      examId,
      boundStr(result.teacherId, 128, scope.uid),
      boundStr(result.nisn, 20),
      typeof result.studentId === 'string' ? result.studentId.slice(0, 128) : null,
      boundStr(result.studentName, 160, 'Peserta'),
      boundStr(result.className, 40),
      pkg,
      JSON.stringify(answers),
      Number(result.correctCount ?? 0),
      Number(result.wrongCount ?? 0),
      Number(result.blankCount ?? 0),
      Number(result.doubleCount ?? 0),
      Number(result.finalScore ?? 0),
      Boolean(result.passed),
      Number(result.confidence ?? 0),
      Boolean(result.manuallyCorrected),
      boundStr(result.scannedAt, 64, new Date().toISOString()),
    ]
  );
}

async function upsertSheetLink(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  link: Record<string, unknown>
) {
  const id = assertValidId(link.id, 'ID tautan spreadsheet');
  await client.query(
    `INSERT INTO sheet_links (
      id, scope_key, owner_uid, spreadsheet_id, spreadsheet_url, title, sheet_title, kind, exam_id, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
    ON CONFLICT (scope_key, id) DO UPDATE SET
      spreadsheet_url = EXCLUDED.spreadsheet_url,
      title = EXCLUDED.title,
      sheet_title = EXCLUDED.sheet_title,
      kind = EXCLUDED.kind,
      exam_id = EXCLUDED.exam_id,
      updated_at = NOW()`,
    [
      id,
      scope.scopeKey,
      scope.uid,
      boundStr(link.spreadsheetId, 160),
      typeof link.spreadsheetUrl === 'string' ? link.spreadsheetUrl.slice(0, 400) : null,
      boundStr(link.title, 200, 'Google Sheets'),
      typeof link.sheetTitle === 'string' ? link.sheetTitle.slice(0, 120) : null,
      link.kind === 'results' ? 'results' : 'students',
      typeof link.examId === 'string' ? link.examId.slice(0, 128) : null,
    ]
  );
}

async function upsertActivity(
  client: Pool | PoolClient,
  scope: ResolvedScope,
  activity: Record<string, unknown>
) {
  const id = assertValidId(activity.id, 'ID aktivitas');
  await client.query(
    `INSERT INTO activities (id, scope_key, actor_name, actor_role, description, timestamp, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6::timestamptz, NOW())
     ON CONFLICT (scope_key, id) DO NOTHING`,
    [
      id,
      scope.scopeKey,
      boundStr(activity.actorName, 160, 'Pengguna'),
      activity.actorRole === 'admin' ? 'admin' : 'guru',
      boundStr(activity.description, 400),
      boundStr(activity.timestamp, 64, new Date().toISOString()),
    ]
  );
}

export async function handleOmrSyncHttpRequest(req: HttpSyncRequest): Promise<HttpSyncResponse> {
  if (!isPostgresConfigured()) {
    return {
      status: 503,
      body: {
        error: 'Database Cloud SQL PostgreSQL belum dikonfigurasi pada environment server.',
        code: 'DB_NOT_CONFIGURED',
      },
    };
  }

  try {
    const pool = getPool();
    await ensureSchema(pool);
    const parsedUrl = new URL(req.url, 'http://localhost');

    // Public branding & appearance endpoint for LoginScreen (zero PII)
    if (req.method === 'GET' && parsedUrl.searchParams.get('mode') === 'public') {
      const [timeRes, wsRes] = await Promise.all([
        pool.query<{ server_time: string }>(
          "SELECT TO_CHAR(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS server_time"
        ),
        pool.query('SELECT * FROM school_workspaces WHERE scope_key = $1 LIMIT 1', [SHARED_SCOPE_KEY]),
      ]);
      const serverTime = timeRes.rows[0]?.server_time ?? new Date().toISOString();
      const wsMapped = wsRes.rows[0] ? mapWorkspaceRow(wsRes.rows[0]) : null;
      return {
        status: 200,
        body: {
          ok: true,
          hasWorkspace: Boolean(wsMapped),
          serverTime,
          schoolSettings: wsMapped
            ? {
                ...wsMapped.schoolSettings,
                principalNip: '',
              }
            : null,
          appearance: wsMapped?.appearance ?? null,
        },
      };
    }

    const payload =
      req.method !== 'GET' && req.method !== 'HEAD' && req.bodyText
        ? (JSON.parse(req.bodyText) as Record<string, unknown>)
        : {};

    // Username / NIP + password authentication endpoint for school sync
    if (req.method === 'POST' && payload.action === 'login') {
      const usernameInput = boundStr(payload.username, 120).trim().toLowerCase();
      const passwordInput = boundStr(payload.password, 160);
      if (!usernameInput || !passwordInput) {
        return {
          status: 400,
          body: { error: 'Harap isi Username / NIP dan Kata Sandi.' },
        };
      }

      const teachersRes = await pool.query(
        'SELECT * FROM teachers WHERE scope_key = $1 ORDER BY created_at ASC',
        [SHARED_SCOPE_KEY]
      );

      let matchedUser:
        | (typeof SEED_AUTH_FALLBACK)[number]
        | ReturnType<typeof mapTeacherRow>
        | undefined;

      if (teachersRes.rows.length > 0) {
        const mappedTeachers = teachersRes.rows.map((row) => mapTeacherRow(row));
        matchedUser = mappedTeachers.find(
          (u) =>
            u.username.toLowerCase() === usernameInput ||
            u.nip.toLowerCase() === usernameInput
        );
      } else {
        matchedUser = SEED_AUTH_FALLBACK.find(
          (u) =>
            u.username.toLowerCase() === usernameInput ||
            u.nip.toLowerCase() === usernameInput
        );
      }

      if (!matchedUser) {
        return {
          status: 401,
          body: { error: 'Akun tidak ditemukan. Periksa kembali Username / NIP Anda.' },
        };
      }
      if (!matchedUser.isActive) {
        return {
          status: 403,
          body: { error: 'Akun ini sedang dinonaktifkan oleh Administrator sekolah.' },
        };
      }
      if (matchedUser.password !== passwordInput) {
        return {
          status: 401,
          body: { error: 'Kata sandi salah. Silakan periksa kembali kata sandi Anda.' },
        };
      }

      const secret = await getOrCreateSigningSecret(pool, SHARED_SCOPE_KEY);
      const token = createSchoolSessionToken(secret, {
        uid: matchedUser.id,
        username: matchedUser.username,
        role: matchedUser.role === 'admin' ? 'admin' : 'guru',
        scopeKey: SHARED_SCOPE_KEY,
        exp: Date.now() + SCHOOL_TOKEN_TTL_MS,
      });

      return {
        status: 200,
        body: {
          ok: true,
          token,
          user: matchedUser,
          scope: { kind: 'school', isAdmin: matchedUser.role === 'admin' },
        },
      };
    }

    const authHeader = req.authorizationHeader ?? '';
    let scope: ResolvedScope | null = null;
    if (authHeader.startsWith('School ')) {
      const schoolToken = authHeader.slice('School '.length).trim();
      scope = schoolToken ? await verifySchoolSessionToken(pool, schoolToken) : null;
    } else {
      const user = await verifyBearerToken(authHeader);
      if (user) {
        scope = await resolveScope(pool, user);
      }
    }

    if (!scope) {
      return {
        status: 401,
        body: { error: 'Unauthorized: Token autentikasi tidak valid atau belum masuk.' },
      };
    }

    if (req.method === 'GET') {
      const sinceParam = parsedUrl.searchParams.get('since');
      let sinceDate: Date | null = null;
      if (sinceParam) {
        const d = new Date(sinceParam);
        if (Number.isNaN(d.getTime())) {
          return { status: 400, body: { error: 'Parameter since harus berupa timestamp ISO yang valid.' } };
        }
        sinceDate = d;
      }

      const timeRes = await pool.query<{ server_time: string }>(
        "SELECT TO_CHAR(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS server_time"
      );
      const serverTime = timeRes.rows[0]?.server_time ?? new Date().toISOString();

      if (!sinceDate) {
        const [wsRes, teachersRes, studentsRes, examsRes, resultsRes, activitiesRes, delRes] =
          await Promise.all([
            pool.query('SELECT * FROM school_workspaces WHERE scope_key = $1 LIMIT 1', [scope.scopeKey]),
            pool.query('SELECT * FROM teachers WHERE scope_key = $1 ORDER BY created_at ASC', [scope.scopeKey]),
            pool.query('SELECT * FROM students WHERE scope_key = $1 ORDER BY nisn ASC', [scope.scopeKey]),
            pool.query('SELECT * FROM exams WHERE scope_key = $1 ORDER BY updated_at DESC', [scope.scopeKey]),
            pool.query('SELECT * FROM scan_results WHERE scope_key = $1 ORDER BY updated_at DESC', [scope.scopeKey]),
            pool.query('SELECT * FROM activities WHERE scope_key = $1 ORDER BY timestamp DESC LIMIT 40', [scope.scopeKey]),
            pool.query<{ entity_type: string; entity_id: string }>(
              'SELECT entity_type, entity_id FROM sync_deletions WHERE scope_key = $1',
              [scope.scopeKey]
            ),
          ]);

        const deletedIds = {
          teachers: [] as string[],
          students: [] as string[],
          exams: [] as string[],
          scanResults: [] as string[],
        };
        for (const row of delRes.rows) {
          if (row.entity_type === 'teacher') deletedIds.teachers.push(row.entity_id);
          if (row.entity_type === 'student') deletedIds.students.push(row.entity_id);
          if (row.entity_type === 'exam') deletedIds.exams.push(row.entity_id);
          if (row.entity_type === 'scan_result') deletedIds.scanResults.push(row.entity_id);
        }

        const wsMapped = wsRes.rows[0] ? mapWorkspaceRow(wsRes.rows[0]) : null;
        return {
          status: 200,
          body: {
            ok: true,
            incremental: false,
            serverTime,
            scope: { kind: scope.kind, isAdmin: scope.isAdmin },
            hasWorkspace: Boolean(wsMapped),
            schoolSettings: wsMapped?.schoolSettings ?? null,
            appearance: wsMapped?.appearance ?? null,
            teachers: teachersRes.rows.map((row) =>
              mapTeacherRow(row, { isAdmin: scope.isAdmin, selfUid: scope.uid })
            ),
            students: studentsRes.rows.map(mapStudentRow),
            exams: examsRes.rows.map(mapExamRow),
            scanResults: resultsRes.rows.map(mapScanResultRow),
            activities: activitiesRes.rows.map(mapActivityRow),
            deletedIds,
          },
        };
      }

      // Apply 2-second safety overlap to prevent missing concurrent commits across transactions
      const sinceIso = new Date(Math.max(0, sinceDate.getTime() - 2000)).toISOString();
      const [wsRes, teachersRes, studentsRes, examsRes, resultsRes, activitiesRes, delRes] =
        await Promise.all([
          pool.query(
            'SELECT * FROM school_workspaces WHERE scope_key = $1 AND updated_at > $2::timestamptz LIMIT 1',
            [scope.scopeKey, sinceIso]
          ),
          pool.query(
            'SELECT * FROM teachers WHERE scope_key = $1 AND updated_at > $2::timestamptz ORDER BY created_at ASC',
            [scope.scopeKey, sinceIso]
          ),
          pool.query(
            'SELECT * FROM students WHERE scope_key = $1 AND updated_at > $2::timestamptz ORDER BY nisn ASC',
            [scope.scopeKey, sinceIso]
          ),
          pool.query(
            'SELECT * FROM exams WHERE scope_key = $1 AND updated_at > $2::timestamptz ORDER BY updated_at DESC',
            [scope.scopeKey, sinceIso]
          ),
          pool.query(
            'SELECT * FROM scan_results WHERE scope_key = $1 AND updated_at > $2::timestamptz ORDER BY updated_at DESC',
            [scope.scopeKey, sinceIso]
          ),
          pool.query(
            'SELECT * FROM activities WHERE scope_key = $1 AND updated_at > $2::timestamptz ORDER BY timestamp DESC LIMIT 40',
            [scope.scopeKey, sinceIso]
          ),
          pool.query<{ entity_type: string; entity_id: string }>(
            'SELECT entity_type, entity_id FROM sync_deletions WHERE scope_key = $1 AND deleted_at > $2::timestamptz',
            [scope.scopeKey, sinceIso]
          ),
        ]);

      const deletedIds = {
        teachers: [] as string[],
        students: [] as string[],
        exams: [] as string[],
        scanResults: [] as string[],
      };
      for (const row of delRes.rows) {
        if (row.entity_type === 'teacher') deletedIds.teachers.push(row.entity_id);
        if (row.entity_type === 'student') deletedIds.students.push(row.entity_id);
        if (row.entity_type === 'exam') deletedIds.exams.push(row.entity_id);
        if (row.entity_type === 'scan_result') deletedIds.scanResults.push(row.entity_id);
      }

      const wsMapped = wsRes.rows[0] ? mapWorkspaceRow(wsRes.rows[0]) : null;
      return {
        status: 200,
        body: {
          ok: true,
          incremental: true,
          serverTime,
          scope: { kind: scope.kind, isAdmin: scope.isAdmin },
          hasWorkspace: Boolean(wsMapped),
          schoolSettings: wsMapped?.schoolSettings ?? null,
          appearance: wsMapped?.appearance ?? null,
          teachers: teachersRes.rows.map((row) =>
            mapTeacherRow(row, { isAdmin: scope.isAdmin, selfUid: scope.uid })
          ),
          students: studentsRes.rows.map(mapStudentRow),
          exams: examsRes.rows.map(mapExamRow),
          scanResults: resultsRes.rows.map(mapScanResultRow),
          activities: activitiesRes.rows.map(mapActivityRow),
          deletedIds,
        },
      };
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const action = payload.action;
      if (typeof action !== 'string') {
        throw new HttpValidationError('Field action wajib diisi.');
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        if (action === 'sync_all') {
          if (!scope.isAdmin && scope.kind === 'school') {
            throw new HttpValidationError('Hanya Administrator yang dapat menyinkronkan seluruh master sekolah.', 403);
          }
          const dbPayload = (payload.db ?? {}) as Record<string, unknown>;
          const schoolSettings = (dbPayload.schoolSettings ?? {}) as Record<string, unknown>;
          const appearance = dbPayload.appearance as Record<string, unknown> | undefined;
          await upsertWorkspace(client, scope, schoolSettings, appearance);

          const teachers = Array.isArray(dbPayload.users) ? dbPayload.users : [];
          for (const t of teachers) {
            await upsertTeacher(client, scope, t as Record<string, unknown>);
          }
          const students = Array.isArray(dbPayload.students) ? dbPayload.students : [];
          await upsertStudentsBatch(client, scope, students as Record<string, unknown>[]);
          const exams = Array.isArray(dbPayload.exams) ? dbPayload.exams : [];
          for (const e of exams) {
            await upsertExam(client, scope, e as Record<string, unknown>);
          }
          const scanResults = Array.isArray(dbPayload.scanResults) ? dbPayload.scanResults : [];
          for (const r of scanResults) {
            await upsertScanResult(client, scope, r as Record<string, unknown>);
          }
          const activities = Array.isArray(dbPayload.activities) ? dbPayload.activities.slice(0, 40) : [];
          for (const a of activities) {
            await upsertActivity(client, scope, a as Record<string, unknown>);
          }
        } else if (action === 'bootstrap_workspace') {
          const existingWs = await client.query(
            'SELECT 1 FROM school_workspaces WHERE scope_key = $1 LIMIT 1 FOR UPDATE',
            [scope.scopeKey]
          );
          const dbPayload = (payload.db ?? {}) as Record<string, unknown>;
          if (existingWs.rows.length === 0) {
            const schoolSettings = (dbPayload.schoolSettings ?? {}) as Record<string, unknown>;
            const appearance = dbPayload.appearance as Record<string, unknown> | undefined;
            await upsertWorkspace(client, scope, schoolSettings, appearance);

            const teachers = Array.isArray(dbPayload.users) ? dbPayload.users : [];
            for (const t of teachers) {
              await upsertTeacher(client, scope, t as Record<string, unknown>);
            }
            const students = Array.isArray(dbPayload.students) ? dbPayload.students : [];
            await upsertStudentsBatch(client, scope, students as Record<string, unknown>[]);
          }
          const exams = Array.isArray(dbPayload.exams) ? dbPayload.exams : [];
          for (const e of exams) {
            await upsertExam(client, scope, e as Record<string, unknown>);
          }
          const scanResults = Array.isArray(dbPayload.scanResults) ? dbPayload.scanResults : [];
          for (const r of scanResults) {
            await upsertScanResult(client, scope, r as Record<string, unknown>);
          }
          const activities = Array.isArray(dbPayload.activities) ? dbPayload.activities.slice(0, 40) : [];
          for (const a of activities) {
            await upsertActivity(client, scope, a as Record<string, unknown>);
          }
        } else if (action === 'push_unpushed') {
          const exams = Array.isArray(payload.exams) ? payload.exams : [];
          for (const e of exams) {
            await upsertExam(client, scope, e as Record<string, unknown>);
          }
          const scanResults = Array.isArray(payload.scanResults) ? payload.scanResults : [];
          for (const r of scanResults) {
            await upsertScanResult(client, scope, r as Record<string, unknown>);
          }
          if (scope.isAdmin || scope.kind === 'workspace') {
            const teachers = Array.isArray(payload.teachers) ? payload.teachers : [];
            for (const t of teachers) {
              await upsertTeacher(client, scope, t as Record<string, unknown>);
            }
            const students = Array.isArray(payload.students) ? payload.students : [];
            if (students.length > 0) {
              await upsertStudentsBatch(client, scope, students as Record<string, unknown>[]);
            }
          }
          const activities = Array.isArray(payload.activities) ? payload.activities.slice(0, 20) : [];
          for (const a of activities) {
            await upsertActivity(client, scope, a as Record<string, unknown>);
          }
        } else if (action === 'upsert_workspace') {
          if (!scope.isAdmin && scope.kind === 'school') {
            throw new HttpValidationError('Hanya Administrator yang dapat mengubah identitas sekolah.', 403);
          }
          await upsertWorkspace(
            client,
            scope,
            (payload.schoolSettings ?? {}) as Record<string, unknown>,
            payload.appearance as Record<string, unknown> | undefined
          );
        } else if (action === 'upsert_appearance') {
          if (!scope.isAdmin && scope.kind === 'school') {
            throw new HttpValidationError('Hanya Administrator yang dapat mengubah pengaturan tampilan.', 403);
          }
          await upsertWorkspace(
            client,
            scope,
            (payload.schoolSettings ?? {}) as Record<string, unknown>,
            (payload.appearance ?? {}) as Record<string, unknown>
          );
        } else if (action === 'upsert_teacher') {
          if (!scope.isAdmin && scope.kind === 'school') {
            throw new HttpValidationError('Hanya Administrator yang dapat mengelola akun guru.', 403);
          }
          const prevEmail = normalizeEmail(payload.previousGoogleEmail as string | undefined);
          const teacher = (payload.teacher ?? {}) as Record<string, unknown>;
          const nextEmail = normalizeEmail(teacher.googleEmail as string | undefined);
          if (scope.kind === 'school' && prevEmail && prevEmail !== nextEmail) {
            await client.query(
              'DELETE FROM school_members WHERE school_id = $1 AND email = $2',
              [SHARED_SCHOOL_ID, prevEmail]
            );
          }
          await upsertTeacher(client, scope, teacher);
        } else if (action === 'upsert_student') {
          await upsertStudent(client, scope, (payload.student ?? {}) as Record<string, unknown>);
        } else if (action === 'upsert_students_batch') {
          const students = Array.isArray(payload.students) ? payload.students : [];
          await upsertStudentsBatch(client, scope, students as Record<string, unknown>[]);
        } else if (action === 'upsert_exam') {
          await upsertExam(client, scope, (payload.exam ?? {}) as Record<string, unknown>);
        } else if (action === 'upsert_scan_result') {
          await upsertScanResult(client, scope, (payload.result ?? {}) as Record<string, unknown>);
        } else if (action === 'upsert_sheet_link') {
          await upsertSheetLink(client, scope, (payload.link ?? {}) as Record<string, unknown>);
        } else {
          throw new HttpValidationError('Aksi tidak dikenali.');
        }

        if (payload.activity && typeof payload.activity === 'object') {
          await upsertActivity(client, scope, payload.activity as Record<string, unknown>);
        }

        const timeRes = await client.query<{ server_time: string }>(
          "SELECT TO_CHAR(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS server_time"
        );
        await client.query('COMMIT');
        return {
          status: 200,
          body: {
            ok: true,
            serverTime: timeRes.rows[0]?.server_time ?? new Date().toISOString(),
          },
        };
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      } finally {
        client.release();
      }
    }

    if (req.method === 'DELETE') {
      const entityType =
        (typeof payload.entityType === 'string' && payload.entityType) ||
        parsedUrl.searchParams.get('entityType');
      const idsRaw = Array.isArray(payload.ids)
        ? payload.ids
        : parsedUrl.searchParams.get('id')
        ? [parsedUrl.searchParams.get('id')]
        : [];
      const ids = idsRaw.map((id) => assertValidId(id, 'ID entitas'));

      if (ids.length === 0) {
        throw new HttpValidationError('Daftar ID untuk dihapus tidak boleh kosong.');
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        if (entityType === 'teacher') {
          if (!scope.isAdmin && scope.kind === 'school') {
            throw new HttpValidationError('Hanya Administrator yang dapat menghapus akun guru.', 403);
          }
          const prevEmail = normalizeEmail(payload.googleEmail as string | undefined);
          if (scope.kind === 'school' && prevEmail) {
            await client.query(
              'DELETE FROM school_members WHERE school_id = $1 AND email = $2',
              [SHARED_SCHOOL_ID, prevEmail]
            );
          }
          await client.query('DELETE FROM teachers WHERE scope_key = $1 AND id = ANY($2::text[])', [
            scope.scopeKey,
            ids,
          ]);
          for (const id of ids) {
            await client.query(
              'INSERT INTO sync_deletions (scope_key, entity_type, entity_id) VALUES ($1, $2, $3)',
              [scope.scopeKey, 'teacher', id]
            );
          }
        } else if (entityType === 'student') {
          await client.query('DELETE FROM students WHERE scope_key = $1 AND id = ANY($2::text[])', [
            scope.scopeKey,
            ids,
          ]);
          for (const id of ids) {
            await client.query(
              'INSERT INTO sync_deletions (scope_key, entity_type, entity_id) VALUES ($1, $2, $3)',
              [scope.scopeKey, 'student', id]
            );
          }
        } else if (entityType === 'exam') {
          const childResults = await client.query<{ id: string }>(
            'SELECT id FROM scan_results WHERE scope_key = $1 AND exam_id = ANY($2::text[])',
            [scope.scopeKey, ids]
          );
          await client.query(
            'DELETE FROM scan_results WHERE scope_key = $1 AND exam_id = ANY($2::text[])',
            [scope.scopeKey, ids]
          );
          for (const row of childResults.rows) {
            await client.query(
              'INSERT INTO sync_deletions (scope_key, entity_type, entity_id) VALUES ($1, $2, $3)',
              [scope.scopeKey, 'scan_result', row.id]
            );
          }
          await client.query('DELETE FROM exams WHERE scope_key = $1 AND id = ANY($2::text[])', [
            scope.scopeKey,
            ids,
          ]);
          for (const id of ids) {
            await client.query(
              'INSERT INTO sync_deletions (scope_key, entity_type, entity_id) VALUES ($1, $2, $3)',
              [scope.scopeKey, 'exam', id]
            );
          }
        } else if (entityType === 'scan_result') {
          await client.query(
            'DELETE FROM scan_results WHERE scope_key = $1 AND id = ANY($2::text[])',
            [scope.scopeKey, ids]
          );
          for (const id of ids) {
            await client.query(
              'INSERT INTO sync_deletions (scope_key, entity_type, entity_id) VALUES ($1, $2, $3)',
              [scope.scopeKey, 'scan_result', id]
            );
          }
        } else {
          throw new HttpValidationError('Jenis entitas penghapusan tidak valid.');
        }

        const timeRes = await client.query<{ server_time: string }>(
          "SELECT TO_CHAR(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') AS server_time"
        );
        await client.query('COMMIT');
        return {
          status: 200,
          body: {
            ok: true,
            serverTime: timeRes.rows[0]?.server_time ?? new Date().toISOString(),
          },
        };
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      } finally {
        client.release();
      }
    }

    return { status: 405, body: { error: 'Method tidak didukung.' } };
  } catch (err) {
    if (err instanceof HttpValidationError) {
      return { status: err.status, body: { error: err.message } };
    }
    if (isDatabaseConnectivityError(err)) {
      await resetPool();
      console.warn(
        'Cloud SQL OMR sync connectivity warning:',
        err instanceof Error ? err.message : err
      );
      return {
        status: 503,
        body: {
          error:
            'Koneksi ke database Cloud SQL PostgreSQL sedang sibuk atau timeout. Pastikan instance Cloud SQL aktif & Authorized Networks mengizinkan koneksi server.',
          code: 'DB_UNAVAILABLE',
        },
      };
    }
    console.error('Cloud SQL OMR sync error:', err);
    return {
      status: 500,
      body: { error: 'Terjadi kesalahan pada layanan database server. Silakan coba lagi.' },
    };
  }
}
