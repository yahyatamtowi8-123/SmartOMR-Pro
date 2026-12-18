import { createInitialDatabase, DEFAULT_APPEARANCE } from '../data/seedData';
import { AppDatabase, AuthSession } from '../types/omr';

const DB_STORAGE_KEY = 'smartomr_pro_db_v2';
const SESSION_STORAGE_KEY = 'smartomr_pro_session_v2';
const LEGACY_DB_STORAGE_KEY = 'smartomr_pro_db_v1';
const LEGACY_SESSION_STORAGE_KEY = 'smartomr_pro_session_v1';
const IDB_NAME = 'smartomr_pro_media_v1';
const IDB_STORE = 'scan_images';

export interface StorageLoadResult {
  db: AppDatabase;
  recoveredFromCorruption: boolean;
  warningMessage: string | null;
}

function isValidDatabaseShape(candidate: unknown): candidate is AppDatabase {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Partial<AppDatabase>;
  return (
    Array.isArray(obj.users) &&
    Array.isArray(obj.students) &&
    Array.isArray(obj.exams) &&
    Array.isArray(obj.scanResults) &&
    typeof obj.schoolSettings === 'object' &&
    obj.schoolSettings !== null
  );
}

export function loadDatabaseSafely(): StorageLoadResult {
  try {
    const raw = window.localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      const seed = createInitialDatabase();
      saveDatabaseSafely(seed);
      return { db: seed, recoveredFromCorruption: false, warningMessage: null };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidDatabaseShape(parsed)) {
      const fallback = createInitialDatabase();
      saveDatabaseSafely(fallback);
      return {
        db: fallback,
        recoveredFromCorruption: true,
        warningMessage: 'Struktur data lokal tidak lengkap dan telah dipulihkan ke kondisi aman.',
      };
    }
    return {
      db: {
        ...parsed,
        schoolSettings: {
          ...parsed.schoolSettings,
          schoolLogoDataUrl: parsed.schoolSettings.schoolLogoDataUrl ?? null,
        },
        appearance: {
          ...DEFAULT_APPEARANCE,
          ...(parsed.appearance ?? {}),
        },
        activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      },
      recoveredFromCorruption: false,
      warningMessage: null,
    };
  } catch {
    const fallback = createInitialDatabase();
    try {
      window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(fallback));
    } catch {
      // Ignore secondary storage errors
    }
    return {
      db: fallback,
      recoveredFromCorruption: true,
      warningMessage: 'Data lokal rusak terdeteksi. Sistem memulihkan database awal secara otomatis.',
    };
  }
}

export function saveDatabaseSafely(db: AppDatabase): { ok: boolean; error?: string } {
  try {
    const serialized = JSON.stringify(db);
    window.localStorage.setItem(DB_STORAGE_KEY, serialized);
    return { ok: true };
  } catch (err) {
    const isQuotaError =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
    if (isQuotaError) {
      // Attempt to trim old activities & clear IndexedDB image cache, then retry
      void clearOldScanImages(20);
      try {
        const trimmed: AppDatabase = {
          ...db,
          activities: db.activities.slice(0, 25),
        };
        window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(trimmed));
        return {
          ok: true,
          error: 'Kapasitas penyimpanan hampir penuh; log lama dibersihkan otomatis.',
        };
      } catch {
        return {
          ok: false,
          error: 'Penyimpanan browser penuh. Ekspor cadangan JSON terlebih dahulu dan bersihkan hasil lama.',
        };
      }
    }
    return {
      ok: false,
      error: 'Gagal menyimpan data ke penyimpanan lokal browser.',
    };
  }
}

export function loadSessionSafely(): AuthSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY) ?? window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed || !parsed.userId || !parsed.role) return null;
    return parsed as AuthSession;
  } catch {
    return null;
  }
}

export function saveSessionSafely(session: AuthSession | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    const serialized = JSON.stringify(session);
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
    window.localStorage.setItem(SESSION_STORAGE_KEY, serialized);
  } catch {
    // Safe fallback
  }
}

function openMediaDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof window === 'undefined' || !('indexedDB' in window)) {
        resolve(null);
        return;
      }
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveScanImageToIdb(id: string, dataUrl: string): Promise<void> {
  try {
    const db = await openMediaDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ id, dataUrl, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore IDB failures gracefully
  }
}

export async function loadScanImageFromIdb(id: string): Promise<string | null> {
  try {
    const db = await openMediaDb();
    if (!db) return null;
    const result = await new Promise<string | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        const val = req.result as { dataUrl?: string } | undefined;
        resolve(val?.dataUrl ?? null);
      };
      req.onerror = () => resolve(null);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearOldScanImages(keepLatestCount = 30): Promise<void> {
  try {
    const db = await openMediaDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as Array<{ id: string; savedAt?: number }>) || [];
        if (items.length > keepLatestCount) {
          items.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
          for (const item of items.slice(keepLatestCount)) {
            store.delete(item.id);
          }
        }
        resolve();
      };
      req.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function resetAllStorageToFactory(): Promise<AppDatabase> {
  const seed = createInitialDatabase();
  saveSessionSafely(null);
  saveDatabaseSafely(seed);
  try {
    window.localStorage.removeItem(LEGACY_DB_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
    window.localStorage.removeItem('smartomr_hybrid_pending_queue_v1');
  } catch {
    // Ignore legacy cleanup errors
  }
  try {
    const db = await openMediaDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
    }
  } catch {
    // Ignore
  }
  return seed;
}

export function validateImportedDatabaseJson(rawText: string): {
  valid: boolean;
  data?: AppDatabase;
  error?: string;
} {
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!isValidDatabaseShape(parsed)) {
      return {
        valid: false,
        error: 'Format berkas JSON tidak cocok dengan skema cadangan SmartOMR Pro.',
      };
    }
    const hasAdmin = parsed.users.some((u) => u.role === 'admin' && u.isActive);
    if (!hasAdmin) {
      return {
        valid: false,
        error: 'Berkas cadangan ditolak karena tidak memiliki akun Admin aktif.',
      };
    }
    return { valid: true, data: parsed };
  } catch {
    return {
      valid: false,
      error: 'Berkas JSON rusak atau tidak dapat dibaca.',
    };
  }
}
