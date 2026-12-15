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
  unavailable?: boolean;
  error?: string;
  data: HybridCloudPayload | null;
}

export interface HybridMutationResult {
  configured: boolean;
  synced: boolean;
  serverTime: string | null;
}

const PENDING_QUEUE_KEY = 'smartomr_hybrid_pending_queue_v1';

interface PendingMutationItem {
  id: string;
  method: 'POST' | 'PUT' | 'DELETE';
  body: Record<string, unknown>;
}

function loadPendingMutations(): PendingMutationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingMutationItem[]) : [];
  } catch {
    return [];
  }
}

function savePendingMutations(items: PendingMutationItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(PENDING_QUEUE_KEY);
    } else {
      window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(items.slice(-40)));
    }
  } catch {
    // Ignore storage quota issues for retry queue
  }
}

function enqueuePendingMutation(method: 'POST' | 'PUT' | 'DELETE', body: Record<string, unknown>): void {
  const existing = loadPendingMutations();
  existing.push({
    id: `mut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    method,
    body,
  });
  savePendingMutations(existing);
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

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        'Cache-Control': 'no-cache',
      },
    });
  } catch {
    return {
      configured: true,
      unavailable: true,
      error: 'Koneksi ke server sinkronisasi Cloud SQL sedang terputus. Mencoba ulang otomatis...',
      data: null,
    };
  }

  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (response.status === 503 && json.code === 'DB_NOT_CONFIGURED') {
    return { configured: false, data: null };
  }

  if (response.status === 503 || response.status === 502 || response.status === 504) {
    return {
      configured: true,
      unavailable: true,
      error:
        typeof json.error === 'string'
          ? json.error
          : 'Database Cloud SQL sedang sibuk atau bangun dari mode hemat. Mencoba ulang otomatis...',
      data: null,
    };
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
    // Retry once after brief backoff for transient mobile network glitches
    await new Promise((r) => setTimeout(r, 600));
    try {
      await setDoc(signalRef, {
        last_updated: serverTimestamp(),
        updated_by: DEVICE_SESSION_ID,
      });
    } catch (retryError) {
      handleFirestoreError(retryError ?? error, OperationType.WRITE, 'sync_signals/global');
    }
  }
}

async function sendHybridRequest(
  user: User,
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>
): Promise<HybridMutationResult> {
  const token = await getVerifiedToken(user);
  const response = await fetch(NETLIFY_SYNC_ENDPOINT, {
    method,
    cache: 'no-store',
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
    const err = new Error(
      typeof json.error === 'string'
        ? json.error
        : `Gagal menyimpan perubahan ke Cloud SQL (${response.status}).`
    );
    (err as Error & { status?: number }).status = response.status;
    throw err;
  }

  // Trigger lightweight Firestore signal only after Cloud SQL write succeeds
  await emitFirestoreSyncSignal();

  return {
    configured: true,
    synced: true,
    serverTime: typeof json.serverTime === 'string' ? json.serverTime : new Date().toISOString(),
  };
}

export async function flushPendingHybridMutations(user: User | null): Promise<number> {
  if (!user) return 0;
  const queue = loadPendingMutations();
  if (queue.length === 0) return 0;

  let flushed = 0;
  const remaining: PendingMutationItem[] = [];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const res = await sendHybridRequest(user, item.method, item.body);
      if (!res.configured) {
        remaining.push(...queue.slice(i));
        break;
      }
      flushed++;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      // Drop unrecoverable 4xx validation errors, keep transient network/5xx errors
      if (!status || status >= 500) {
        remaining.push(...queue.slice(i));
        break;
      }
    }
  }

  savePendingMutations(remaining);
  return flushed;
}

export async function mutateHybridAndSignal(
  user: User | null,
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>
): Promise<HybridMutationResult> {
  if (!user) {
    return { configured: false, synced: false, serverTime: null };
  }

  try {
    // First flush any previously queued mutations in order so updates never land out-of-order
    await flushPendingHybridMutations(user);
    return await sendHybridRequest(user, method, body);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (!status || status >= 500) {
      enqueuePendingMutation(method, body);
    }
    throw err;
  }
}

export function subscribeToGlobalSyncSignal(callbacks: {
  onRemoteChange: () => void;
  onError?: (message: string) => void;
  initialSyncCompletedAtMs?: number;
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
        // If another device wrote to Firestore while our initial Cloud SQL GET was in flight, pull immediately!
        if (
          callbacks.initialSyncCompletedAtMs &&
          updatedMillis > callbacks.initialSyncCompletedAtMs - 3000 &&
          data.updated_by !== DEVICE_SESSION_ID
        ) {
          callbacks.onRemoteChange();
        }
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
  const { schoolLogoDataUrl: _omitLogo, ...restSchoolSettings } = schoolSettings;
  return mutateHybridAndSignal(user, 'PUT', {
    action: 'upsert_appearance',
    schoolSettings: restSchoolSettings,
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
