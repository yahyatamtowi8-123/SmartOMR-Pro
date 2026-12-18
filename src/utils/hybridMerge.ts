import {
  DEFAULT_APPEARANCE,
  SEED_EXAMS,
  SEED_STUDENTS,
  SEED_USERS,
} from '../data/seedData';
import {
  ActivityLog,
  AppDatabase,
  AppearanceSettings,
  ExamConfig,
  ScanResult,
  SchoolSettings,
  StudentRecord,
  UserAccount,
} from '../types/omr';

export interface HybridCloudPayload {
  ok: boolean;
  incremental: boolean;
  serverTime: string;
  hasWorkspace: boolean;
  scope?: {
    kind: 'school' | 'workspace';
    isAdmin: boolean;
  };
  schoolSettings: SchoolSettings | null;
  appearance: Partial<AppearanceSettings> | null;
  teachers: UserAccount[];
  students: StudentRecord[];
  exams: ExamConfig[];
  scanResults: ScanResult[];
  activities: ActivityLog[];
  deletedIds: {
    teachers: string[];
    students: string[];
    exams: string[];
    scanResults: string[];
  };
}

export interface UnpushedLocalRecords {
  teachers: UserAccount[];
  students: StudentRecord[];
  exams: ExamConfig[];
  scanResults: ScanResult[];
}

const SEED_USER_IDS = new Set(SEED_USERS.map((u) => u.id));
const SEED_STUDENT_IDS = new Set(SEED_STUDENTS.map((s) => s.id));
const SEED_EXAM_IDS = new Set(SEED_EXAMS.map((e) => e.id));
const SEED_RESULT_IDS = new Set<string>();

function upsertById<T extends { id: string }>(
  existing: T[],
  incoming: T[],
  deletedIds: string[],
  prependNew = false
): T[] {
  const deletedSet = new Set(deletedIds);
  const map = new Map<string, T>();

  if (prependNew) {
    for (const item of incoming) {
      if (!deletedSet.has(item.id)) {
        map.set(item.id, item);
      }
    }
    for (const item of existing) {
      if (!deletedSet.has(item.id) && !map.has(item.id)) {
        map.set(item.id, item);
      }
    }
  } else {
    for (const item of existing) {
      if (!deletedSet.has(item.id)) {
        map.set(item.id, item);
      }
    }
    for (const item of incoming) {
      if (!deletedSet.has(item.id)) {
        map.set(item.id, item);
      }
    }
  }

  return Array.from(map.values());
}

function mergeTeachers(
  prevUsers: UserAccount[],
  incomingTeachers: UserAccount[],
  deletedIds: string[],
  incremental: boolean
): UserAccount[] {
  const localById = new Map(prevUsers.map((u) => [u.id, u]));
  const normalizedIncoming = incomingTeachers.map((ct) => {
    const local = localById.get(ct.id);
    return {
      ...ct,
      password: ct.password || local?.password || (ct.role === 'admin' ? 'admin123' : 'guru123'),
      createdAt: local?.createdAt || ct.createdAt,
    };
  });

  if (!incremental) {
    if (normalizedIncoming.length === 0) return prevUsers;
    const deletedSet = new Set(deletedIds);
    const filtered = normalizedIncoming.filter((u) => !deletedSet.has(u.id));
    const hasAdmin = filtered.some((u) => u.role === 'admin');
    const fallbackAdmin = prevUsers.find((u) => u.role === 'admin');
    return hasAdmin || !fallbackAdmin ? filtered : [fallbackAdmin, ...filtered];
  }

  return upsertById(prevUsers, normalizedIncoming, deletedIds, false);
}

export function mergeHybridPayload(
  prev: AppDatabase,
  payload: HybridCloudPayload
): AppDatabase {
  const mergedAppearance: AppearanceSettings | undefined = payload.appearance
    ? {
        ...(prev.appearance ?? DEFAULT_APPEARANCE),
        ...payload.appearance,
        customBackgroundImageDataUrl:
          payload.appearance.customBackgroundImageDataUrl !== undefined
            ? payload.appearance.customBackgroundImageDataUrl
            : prev.appearance?.customBackgroundImageDataUrl,
      }
    : prev.appearance;

  const mergedSchoolSettings: SchoolSettings = payload.schoolSettings
    ? {
        ...prev.schoolSettings,
        ...payload.schoolSettings,
        principalNip:
          payload.schoolSettings.principalNip !== undefined &&
          payload.schoolSettings.principalNip !== ''
            ? payload.schoolSettings.principalNip
            : prev.schoolSettings.principalNip,
        schoolLogoDataUrl:
          payload.schoolSettings.schoolLogoDataUrl !== undefined
            ? payload.schoolSettings.schoolLogoDataUrl
            : prev.schoolSettings.schoolLogoDataUrl,
      }
    : prev.schoolSettings;

  const deleted = payload.deletedIds ?? {
    teachers: [],
    students: [],
    exams: [],
    scanResults: [],
  };

  if (!payload.incremental) {
    if (
      !payload.hasWorkspace &&
      payload.teachers.length === 0 &&
      payload.students.length === 0 &&
      payload.exams.length === 0 &&
      payload.scanResults.length === 0
    ) {
      return prev;
    }

    const delStudents = new Set(deleted.students);
    const delExams = new Set(deleted.exams);
    const delResults = new Set(deleted.scanResults);

    return {
      ...prev,
      schoolSettings: mergedSchoolSettings,
      appearance: mergedAppearance,
      users: mergeTeachers(prev.users, payload.teachers, deleted.teachers, false),
      students: payload.students.filter((s) => !delStudents.has(s.id)),
      exams: payload.exams.filter((e) => !delExams.has(e.id)),
      scanResults: payload.scanResults.filter((r) => !delResults.has(r.id)),
      activities: payload.hasWorkspace
        ? payload.activities.slice(0, 40)
        : payload.activities.length > 0
        ? payload.activities.slice(0, 40)
        : prev.activities,
    };
  }

  const nextStudents = upsertById(prev.students, payload.students, deleted.students, false).sort(
    (a, b) => a.nisn.localeCompare(b.nisn)
  );
  const nextExams = upsertById(prev.exams, payload.exams, deleted.exams, true);
  const nextResults = upsertById(prev.scanResults, payload.scanResults, deleted.scanResults, true);
  const nextActivities = upsertById(prev.activities, payload.activities, [], true)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 40);

  return {
    ...prev,
    schoolSettings: mergedSchoolSettings,
    appearance: mergedAppearance,
    users: mergeTeachers(prev.users, payload.teachers, deleted.teachers, true),
    students: nextStudents,
    exams: nextExams,
    scanResults: nextResults,
    activities: nextActivities,
  };
}

export function findUnpushedLocalRecords(
  localDb: AppDatabase,
  remotePayload: HybridCloudPayload,
  options: { isAdmin: boolean; userId: string }
): UnpushedLocalRecords {
  const deleted = remotePayload.deletedIds ?? {
    teachers: [],
    students: [],
    exams: [],
    scanResults: [],
  };

  const deletedExamIds = new Set(deleted.exams);
  const deletedScanIds = new Set(deleted.scanResults);
  const deletedStudentIds = new Set(deleted.students);
  const deletedTeacherIds = new Set(deleted.teachers);

  const remoteExamById = new Map(remotePayload.exams.map((e) => [e.id, e]));
  const remoteScanIds = new Set(remotePayload.scanResults.map((r) => r.id));
  const remoteStudentIds = new Set(remotePayload.students.map((s) => s.id));
  const remoteTeacherIds = new Set(remotePayload.teachers.map((t) => t.id));

  const exams = localDb.exams.filter((exam) => {
    if (!options.isAdmin && options.userId && exam.teacherId !== options.userId) {
      return false;
    }
    if (deletedExamIds.has(exam.id)) return false;

    const remoteExam = remoteExamById.get(exam.id);
    if (!remoteExam) {
      return !SEED_EXAM_IDS.has(exam.id);
    }

    const localTs = Date.parse(exam.updatedAt || '');
    const remoteTs = Date.parse(remoteExam.updatedAt || '');
    return Number.isFinite(localTs) && Number.isFinite(remoteTs) && localTs > remoteTs + 1000;
  });

  const scanResults = localDb.scanResults.filter((result) => {
    if (!options.isAdmin && options.userId && result.teacherId !== options.userId) {
      return false;
    }
    if (deletedScanIds.has(result.id)) return false;
    if (remoteScanIds.has(result.id)) return false;
    return !SEED_RESULT_IDS.has(result.id);
  });

  const teachers = options.isAdmin
    ? localDb.users.filter(
        (u) =>
          !deletedTeacherIds.has(u.id) &&
          !remoteTeacherIds.has(u.id) &&
          !SEED_USER_IDS.has(u.id)
      )
    : [];

  const students = options.isAdmin
    ? localDb.students.filter(
        (s) =>
          !deletedStudentIds.has(s.id) &&
          !remoteStudentIds.has(s.id) &&
          !SEED_STUDENT_IDS.has(s.id)
      )
    : [];

  return { teachers, students, exams, scanResults };
}

export function reconcileInitialHybridSync(
  localDb: AppDatabase,
  remotePayload: HybridCloudPayload,
  options: { isAdmin: boolean; userId: string }
): {
  mergedDb: AppDatabase;
  unpushed: UnpushedLocalRecords;
  hasUnpushed: boolean;
} {
  const hydrated = mergeHybridPayload(localDb, remotePayload);
  const unpushed = findUnpushedLocalRecords(localDb, remotePayload, options);
  const hasUnpushed =
    unpushed.teachers.length > 0 ||
    unpushed.students.length > 0 ||
    unpushed.exams.length > 0 ||
    unpushed.scanResults.length > 0;

  if (!hasUnpushed) {
    return { mergedDb: hydrated, unpushed, hasUnpushed: false };
  }

  const deleted = remotePayload.deletedIds ?? {
    teachers: [],
    students: [],
    exams: [],
    scanResults: [],
  };

  const mergedDb: AppDatabase = {
    ...hydrated,
    users: upsertById(hydrated.users, unpushed.teachers, deleted.teachers, false),
    students: upsertById(hydrated.students, unpushed.students, deleted.students, false).sort(
      (a, b) => a.nisn.localeCompare(b.nisn)
    ),
    exams: upsertById(hydrated.exams, unpushed.exams, deleted.exams, true),
    scanResults: upsertById(hydrated.scanResults, unpushed.scanResults, deleted.scanResults, true),
  };

  return { mergedDb, unpushed, hasUnpushed: true };
}

