import type { User } from 'firebase/auth';
import {
  Timestamp,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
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
import { HybridCloudPayload } from '../utils/hybridMerge';

export const NETLIFY_SYNC_ENDPOINT = '/.netlify/functions/omr-sync';
export const BOOTSTRAP_ADMIN_EMAIL = 'yahyatamtowi8@gmail.com';

export interface HybridSyncScope {
  kind: 'school' | 'workspace';
  isAdmin: boolean;
}

export function normalizeEmailKey(email?: string | null): string {
  return typeof email === 'string' ? email.trim().toLowerCase().slice(0, 200) : '';
}

function createDeviceSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `dev_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
}

export const DEVICE_SESSION_ID = createDeviceSessionId();

export interface HybridFetchResult {
  configured: boolean;
  data: HybridCloudPayload | null;
}

export interface HybridMutationResult {
  configured: boolean;
  synced: boolean;
  serverTime: string | null;
}

async function getVerifiedToken(user: User): Promise<string> {
  return user.getIdToken();
}

export async function fetchHybridCloudData(
  user: User,
  since?: string | null
): Promise<HybridFetchResult> {
  const token = await getVerifiedToken(user);
  const url = since
    ? `${NETLIFY_SYNC_ENDPOINT}?since=${encodeURIComponent(since)}`
    : NETLIFY_SYNC_ENDPOINT;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (response.status === 503 && json.code === 'DB_NOT_CONFIGURED') {
    return { configured: false, data: null };
  }

  if (!response.ok) {
    throw new Error(
      typeof json.error === 'string'
        ? json.error
        : `Gagal memuat data Cloud SQL (${response.status}).`
    );
  }

  return {
    configured: true,
    data: json as unknown as HybridCloudPayload,
  };
}

export async function emitFirestoreSyncSignal(): Promise<void> {
  const signalRef = doc(db, 'sync_signals', 'global');
  try {
    await setDoc(signalRef, {
      last_updated: serverTimestamp(),
      updated_by: DEVICE_SESSION_ID,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sync_signals/global');
  }
}

export async function mutateHybridAndSignal(
  user: User | null,
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>
): Promise<HybridMutationResult> {
  if (!user) {
    return { configured: false, synced: false, serverTime: null };
  }

  const token = await getVerifiedToken(user);
  const response = await fetch(NETLIFY_SYNC_ENDPOINT, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (response.status === 503 && json.code === 'DB_NOT_CONFIGURED') {
    return { configured: false, synced: false, serverTime: null };
  }

  if (!response.ok) {
    throw new Error(
      typeof json.error === 'string'
        ? json.error
        : `Gagal menyimpan perubahan ke Cloud SQL (${response.status}).`
    );
  }

  // Trigger lightweight Firestore signal only after Cloud SQL write succeeds
  await emitFirestoreSyncSignal();

  return {
    configured: true,
    synced: true,
    serverTime: typeof json.serverTime === 'string' ? json.serverTime : new Date().toISOString(),
  };
}

export function subscribeToGlobalSyncSignal(callbacks: {
  onRemoteChange: () => void;
  onError?: (message: string) => void;
}): () => void {
  const signalRef = doc(db, 'sync_signals', 'global');
  let initialSeen = false;
  let lastSeenMillis = 0;

  return onSnapshot(
    signalRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        initialSeen = true;
        return;
      }

      const data = snapshot.data() as {
        last_updated?: Timestamp | null;
        updated_by?: string;
      };

      const updatedMillis = data.last_updated?.toMillis?.() ?? 0;

      if (!initialSeen) {
        initialSeen = true;
        lastSeenMillis = updatedMillis;
        return;
      }

      if (updatedMillis > 0 && updatedMillis === lastSeenMillis) {
        return;
      }
      lastSeenMillis = updatedMillis;

      if (data.updated_by && data.updated_by === DEVICE_SESSION_ID) {
        return;
      }

      callbacks.onRemoteChange();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'sync_signals/global');
      } catch (wrapped) {
        callbacks.onError?.(
          wrapped instanceof Error ? wrapped.message : 'Gagal memantau sinyal sinkronisasi.'
        );
      }
    }
  );
}

export async function pushAllToHybridCloud(
  user: User,
  appDb: AppDatabase
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'POST', {
    action: 'sync_all',
    db: appDb,
  });
}

export async function saveWorkspaceToHybridCloud(
  user: User | null,
  schoolSettings: SchoolSettings,
  appearance?: AppearanceSettings,
  activity?: ActivityLog
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'PUT', {
    action: 'upsert_workspace',
    schoolSettings,
    appearance,
    activity,
  });
}

export async function saveAppearanceToHybridCloud(
  user: User | null,
  schoolSettings: SchoolSettings,
  appearance: AppearanceSettings
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'PUT', {
    action: 'upsert_appearance',
    schoolSettings,
    appearance,
  });
}

export async function saveTeacherToHybridCloud(
  user: User | null,
  teacher: UserAccount,
  previousGoogleEmail?: string,
  activity?: ActivityLog
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'POST', {
    action: 'upsert_teacher',
    teacher,
    previousGoogleEmail,
    activity,
  });
}

export async function deleteTeacherFromHybridCloud(
  user: User | null,
  teacherId: string,
  googleEmail?: string
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'DELETE', {
    entityType: 'teacher',
    ids: [teacherId],
    googleEmail,
  });
}

export async function saveStudentToHybridCloud(
  user: User | null,
  student: StudentRecord,
  activity?: ActivityLog
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'POST', {
    action: 'upsert_student',
    student,
    activity,
  });
}

export async function saveStudentsBatchToHybridCloud(
  user: User | null,
  students: StudentRecord[],
  activity?: ActivityLog
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'POST', {
    action: 'upsert_students_batch',
    students,
    activity,
  });
}

export async function deleteStudentsFromHybridCloud(
  user: User | null,
  ids: string[]
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'DELETE', {
    entityType: 'student',
    ids,
  });
}

export async function saveExamToHybridCloud(
  user: User | null,
  exam: ExamConfig,
  activity?: ActivityLog
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'POST', {
    action: 'upsert_exam',
    exam,
    activity,
  });
}

export async function deleteExamFromHybridCloud(
  user: User | null,
  examId: string
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'DELETE', {
    entityType: 'exam',
    ids: [examId],
  });
}

export async function saveScanResultToHybridCloud(
  user: User | null,
  result: ScanResult,
  activity?: ActivityLog
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'POST', {
    action: 'upsert_scan_result',
    result,
    activity,
  });
}

export async function deleteScanResultFromHybridCloud(
  user: User | null,
  resultId: string
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'DELETE', {
    entityType: 'scan_result',
    ids: [resultId],
  });
}

export async function saveSheetLinkToHybridCloud(
  user: User | null,
  link: {
    id: string;
    spreadsheetId: string;
    spreadsheetUrl?: string;
    title: string;
    sheetTitle?: string;
    kind: 'students' | 'results';
    examId?: string;
  },
  activity?: ActivityLog
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(user, 'POST', {
    action: 'upsert_sheet_link',
    link,
    activity,
  });
}
