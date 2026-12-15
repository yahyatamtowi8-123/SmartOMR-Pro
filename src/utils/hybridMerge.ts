import { DEFAULT_APPEARANCE } from '../data/seedData';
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
    const hasAdmin = normalizedIncoming.some((u) => u.role === 'admin');
    const fallbackAdmin = prevUsers.find((u) => u.role === 'admin');
    return hasAdmin || !fallbackAdmin ? normalizedIncoming : [fallbackAdmin, ...normalizedIncoming];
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
        schoolLogoDataUrl:
          payload.schoolSettings.schoolLogoDataUrl !== undefined
            ? payload.schoolSettings.schoolLogoDataUrl
            : prev.schoolSettings.schoolLogoDataUrl,
      }
    : prev.schoolSettings;

  if (!payload.incremental) {
    if (!payload.hasWorkspace && payload.teachers.length === 0 && payload.students.length === 0) {
      return prev;
    }

    return {
      ...prev,
      schoolSettings: mergedSchoolSettings,
      appearance: mergedAppearance,
      users: mergeTeachers(prev.users, payload.teachers, [], false),
      students: payload.students,
      exams: payload.exams,
      scanResults: payload.scanResults,
      activities: payload.activities.length > 0 ? payload.activities.slice(0, 40) : prev.activities,
    };
  }

  const deleted = payload.deletedIds ?? {
    teachers: [],
    students: [],
    exams: [],
    scanResults: [],
  };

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
