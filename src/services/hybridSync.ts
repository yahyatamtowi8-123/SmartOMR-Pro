import type { User } from 'firebase/auth';
import {
  Timestamp,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { OperationType, auth as firebaseAuth, db, handleFirestoreError } from '../lib/firebase';
import {
  ActivityLog,
  AppDatabase,
  AppearanceSettings,
  AuthSession,
  ExamConfig,
  ScanResult,
  SchoolSettings,
  StudentRecord,
  UserAccount,
} from '../types/omr';
import { HybridCloudPayload, UnpushedLocalRecords } from '../utils/hybridMerge';

export const NETLIFY_SYNC_ENDPOINT = '/.netlify/functions/omr-sync';
export const BOOTSTRAP_ADMIN_EMAIL = 'yahyatamtowi8@gmail.com';
const SCHOOL_TOKEN_STORAGE_KEY = 'smartomr_school_token_v1';

export interface HybridSyncScope {
  kind: 'school' | 'workspace';
  isAdmin: boolean;
}

export type HybridAuthCredentials =
  | { kind: 'firebase'; user: User }
  | { kind: 'school'; token: string; userId: string; role: 'admin' | 'guru' };

export type HybridAuthInput = User | HybridAuthCredentials | null;

export function normalizeEmailKey(email?: string | null): string {
  return typeof email === 'string' ? email.trim().toLowerCase().slice(0, 200) : '';
}

function createDeviceSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `dev_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
}

export const DEVICE_SESSION_ID = createDeviceSessionId();

export function loadStoredSchoolToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SCHOOL_TOKEN_STORAGE_KEY);
    return raw && raw.includes('.') ? raw : null;
  } catch {
    return null;
  }
}

export function saveStoredSchoolToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!token) {
      window.localStorage.removeItem(SCHOOL_TOKEN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SCHOOL_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function toHybridAuth(
  firebaseUser: User | null,
  session: AuthSession | null,
  schoolToken: string | null
): HybridAuthCredentials | null {
  if (session && schoolToken) {
    return {
      kind: 'school',
      token: schoolToken,
      userId: session.userId,
      role: session.role,
    };
  }
  if (firebaseUser) {
    return { kind: 'firebase', user: firebaseUser };
  }
  return null;
}

function normalizeAuthInput(input: HybridAuthInput): HybridAuthCredentials | null {
  if (!input) return null;
  if ('kind' in input) return input;
  return { kind: 'firebase', user: input };
}

async function buildAuthorizationHeader(authInput: HybridAuthCredentials): Promise<string> {
  if (authInput.kind === 'school') {
    return `School ${authInput.token}`;
  }
  const token = await authInput.user.getIdToken();
  return `Bearer ${token}`;
}

export interface HybridFetchResult {
  configured: boolean;
  unavailable?: boolean;
  unauthorized?: boolean;
  error?: string;
  data: HybridCloudPayload | null;
}

export interface HybridMutationResult {
  configured: boolean;
  synced: boolean;
  serverTime: string | null;
}

export interface PublicAppearanceFetchResult {
  configured: boolean;
  unavailable?: boolean;
  hasWorkspace: boolean;
  schoolSettings: SchoolSettings | null;
  appearance: Partial<AppearanceSettings> | null;
  serverTime: string | null;
}

export type SchoolLoginResult =
  | {
      status: 'ok';
      token: string;
      user: UserAccount;
      scope: HybridSyncScope;
    }
  | {
      status: 'rejected';
      error: string;
    }
  | {
      status: 'offline';
      error?: string;
    };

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

export interface HybridMutationOptions {
  queueIfUnauthenticated?: boolean;
}

export function clearPendingHybridMutations(): void {
  savePendingMutations([]);
}

export function getPendingHybridMutationCount(): number {
  return loadPendingMutations().length;
}

export function enqueuePendingMutation(
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>
): void {
  const existing = loadPendingMutations();
  existing.push({
    id: `mut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    method,
    body,
  });
  savePendingMutations(existing);
}

export async function fetchPublicSchoolAppearance(): Promise<PublicAppearanceFetchResult> {
  let response: Response;
  try {
    const timeoutSignal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(10500)
        : undefined;
    response = await fetch(`${NETLIFY_SYNC_ENDPOINT}?mode=public`, {
      method: 'GET',
      cache: 'no-store',
      signal: timeoutSignal,
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
  } catch {
    return {
      configured: true,
      unavailable: true,
      hasWorkspace: false,
      schoolSettings: null,
      appearance: null,
      serverTime: null,
    };
  }

  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (response.status === 503 && json.code === 'DB_NOT_CONFIGURED') {
    return {
      configured: false,
      hasWorkspace: false,
      schoolSettings: null,
      appearance: null,
      serverTime: null,
    };
  }

  if (!response.ok) {
    return {
      configured: true,
      unavailable: true,
      hasWorkspace: false,
      schoolSettings: null,
      appearance: null,
      serverTime: null,
    };
  }

  return {
    configured: true,
    hasWorkspace: Boolean(json.hasWorkspace),
    schoolSettings: (json.schoolSettings as SchoolSettings | null | undefined) ?? null,
    appearance: (json.appearance as Partial<AppearanceSettings> | null | undefined) ?? null,
    serverTime: typeof json.serverTime === 'string' ? json.serverTime : null,
  };
}

export async function loginWithSchoolCredentials(
  username: string,
  password: string
): Promise<SchoolLoginResult> {
  let response: Response;
  try {
    const timeoutSignal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(10500)
        : undefined;
    response = await fetch(NETLIFY_SYNC_ENDPOINT, {
      method: 'POST',
      cache: 'no-store',
      signal: timeoutSignal,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
      body: JSON.stringify({
        action: 'login',
        username,
        password,
      }),
    });
  } catch {
    return { status: 'offline', error: 'Tidak dapat terhubung ke server Cloud SQL.' };
  }

  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (
    (response.status === 503 || response.status === 502 || response.status === 504) ||
    json.code === 'DB_NOT_CONFIGURED' ||
    json.code === 'DB_UNAVAILABLE'
  ) {
    return {
      status: 'offline',
      error: typeof json.error === 'string' ? json.error : undefined,
    };
  }

  if (response.status === 400 || response.status === 401 || response.status === 403) {
    return {
      status: 'rejected',
      error:
        typeof json.error === 'string'
          ? json.error
          : 'Username atau kata sandi tidak valid.',
    };
  }

  if (!response.ok || typeof json.token !== 'string' || !json.user) {
    return {
      status: 'offline',
      error: typeof json.error === 'string' ? json.error : undefined,
    };
  }

  return {
    status: 'ok',
    token: json.token,
    user: json.user as UserAccount,
    scope: (json.scope as HybridSyncScope | undefined) ?? {
      kind: 'school',
      isAdmin: (json.user as UserAccount).role === 'admin',
    },
  };
}

export async function fetchHybridCloudData(
  authInput: HybridAuthInput,
  since?: string | null
): Promise<HybridFetchResult> {
  const credentials = normalizeAuthInput(authInput);
  if (!credentials) {
    return { configured: true, unauthorized: true, data: null };
  }

  const authHeader = await buildAuthorizationHeader(credentials);
  const url = since
    ? `${NETLIFY_SYNC_ENDPOINT}?since=${encodeURIComponent(since)}`
    : NETLIFY_SYNC_ENDPOINT;

  let response: Response;
  try {
    const timeoutSignal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(10500)
        : undefined;
    response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: timeoutSignal,
      headers: {
        Authorization: authHeader,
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

  if (response.status === 401) {
    return {
      configured: true,
      unauthorized: true,
      error:
        typeof json.error === 'string'
          ? json.error
          : 'Sesi sinkronisasi berakhir. Memperbarui sesi...',
      data: null,
    };
  }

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
  // Firestore rules strictly permit signal writes from verified Firebase Auth users
  if (firebaseAuth.currentUser?.emailVerified !== true) {
    return;
  }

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
  credentials: HybridAuthCredentials,
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>
): Promise<HybridMutationResult> {
  const authHeader = await buildAuthorizationHeader(credentials);
  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(10500)
      : undefined;
  const response = await fetch(NETLIFY_SYNC_ENDPOINT, {
    method,
    cache: 'no-store',
    signal: timeoutSignal,
    headers: {
      Authorization: authHeader,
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

  // Trigger lightweight Firestore signal only after Cloud SQL write succeeds (when verified Firebase user active)
  await emitFirestoreSyncSignal().catch((err) =>
    console.warn('Firestore sync signal notice:', err)
  );

  return {
    configured: true,
    synced: true,
    serverTime: typeof json.serverTime === 'string' ? json.serverTime : new Date().toISOString(),
  };
}

export async function flushPendingHybridMutations(authInput: HybridAuthInput): Promise<number> {
  const credentials = normalizeAuthInput(authInput);
  if (!credentials) return 0;
  const queue = loadPendingMutations();
  if (queue.length === 0) return 0;

  let flushed = 0;
  const remaining: PendingMutationItem[] = [];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const res = await sendHybridRequest(credentials, item.method, item.body);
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
  authInput: HybridAuthInput,
  method: 'POST' | 'PUT' | 'DELETE',
  body: Record<string, unknown>,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  const credentials = normalizeAuthInput(authInput);
  if (!credentials) {
    if (options?.queueIfUnauthenticated) {
      enqueuePendingMutation(method, body);
    }
    return { configured: false, synced: false, serverTime: null };
  }

  try {
    // First flush any previously queued mutations in order so updates never land out-of-order
    await flushPendingHybridMutations(credentials);
    if (loadPendingMutations().length > 0) {
      enqueuePendingMutation(method, body);
      return { configured: true, synced: false, serverTime: null };
    }
    return await sendHybridRequest(credentials, method, body);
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
  authInput: HybridAuthInput,
  appDb: AppDatabase,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'POST',
    {
      action: 'sync_all',
      db: appDb,
    },
    options
  );
}

export async function bootstrapWorkspaceToHybridCloud(
  authInput: HybridAuthInput,
  appDb: AppDatabase
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(authInput, 'POST', {
    action: 'bootstrap_workspace',
    db: appDb,
  });
}

export async function pushUnpushedToHybridCloud(
  authInput: HybridAuthInput,
  unpushed: UnpushedLocalRecords
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(authInput, 'POST', {
    action: 'push_unpushed',
    teachers: unpushed.teachers,
    students: unpushed.students,
    exams: unpushed.exams,
    scanResults: unpushed.scanResults,
  });
}

export async function saveWorkspaceToHybridCloud(
  authInput: HybridAuthInput,
  schoolSettings: SchoolSettings,
  appearance?: AppearanceSettings,
  activity?: ActivityLog,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'PUT',
    {
      action: 'upsert_workspace',
      schoolSettings,
      appearance,
      activity,
    },
    options
  );
}

export async function saveAppearanceToHybridCloud(
  authInput: HybridAuthInput,
  schoolSettings: SchoolSettings,
  appearance: AppearanceSettings,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  const { schoolLogoDataUrl: _omitLogo, ...restSchoolSettings } = schoolSettings;
  return mutateHybridAndSignal(
    authInput,
    'PUT',
    {
      action: 'upsert_appearance',
      schoolSettings: restSchoolSettings,
      appearance,
    },
    options
  );
}

export async function saveTeacherToHybridCloud(
  authInput: HybridAuthInput,
  teacher: UserAccount,
  previousGoogleEmail?: string,
  activity?: ActivityLog,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'POST',
    {
      action: 'upsert_teacher',
      teacher,
      previousGoogleEmail,
      activity,
    },
    options
  );
}

export async function deleteTeacherFromHybridCloud(
  authInput: HybridAuthInput,
  teacherId: string,
  googleEmail?: string,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'DELETE',
    {
      entityType: 'teacher',
      ids: [teacherId],
      googleEmail,
    },
    options
  );
}

export async function saveStudentToHybridCloud(
  authInput: HybridAuthInput,
  student: StudentRecord,
  activity?: ActivityLog,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'POST',
    {
      action: 'upsert_student',
      student,
      activity,
    },
    options
  );
}

export async function saveStudentsBatchToHybridCloud(
  authInput: HybridAuthInput,
  students: StudentRecord[],
  activity?: ActivityLog,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'POST',
    {
      action: 'upsert_students_batch',
      students,
      activity,
    },
    options
  );
}

export async function deleteStudentsFromHybridCloud(
  authInput: HybridAuthInput,
  ids: string[],
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'DELETE',
    {
      entityType: 'student',
      ids,
    },
    options
  );
}

export async function saveExamToHybridCloud(
  authInput: HybridAuthInput,
  exam: ExamConfig,
  activity?: ActivityLog,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'POST',
    {
      action: 'upsert_exam',
      exam,
      activity,
    },
    options
  );
}

export async function deleteExamFromHybridCloud(
  authInput: HybridAuthInput,
  examId: string,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'DELETE',
    {
      entityType: 'exam',
      ids: [examId],
    },
    options
  );
}

export async function saveScanResultToHybridCloud(
  authInput: HybridAuthInput,
  result: ScanResult,
  activity?: ActivityLog,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'POST',
    {
      action: 'upsert_scan_result',
      result,
      activity,
    },
    options
  );
}

export async function deleteScanResultFromHybridCloud(
  authInput: HybridAuthInput,
  resultId: string,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'DELETE',
    {
      entityType: 'scan_result',
      ids: [resultId],
    },
    options
  );
}

export async function saveSheetLinkToHybridCloud(
  authInput: HybridAuthInput,
  link: {
    id: string;
    spreadsheetId: string;
    spreadsheetUrl?: string;
    title: string;
    sheetTitle?: string;
    kind: 'students' | 'results';
    examId?: string;
  },
  activity?: ActivityLog,
  options?: HybridMutationOptions
): Promise<HybridMutationResult> {
  return mutateHybridAndSignal(
    authInput,
    'POST',
    {
      action: 'upsert_sheet_link',
      link,
      activity,
    },
    options
  );
}
