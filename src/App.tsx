import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Camera,
  ClipboardList,
  DatabaseBackup,
  GraduationCap,
  LayoutDashboard,
  Printer,
  Users,
  X,
} from 'lucide-react';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { BackupRestorePanel } from './components/admin/BackupRestorePanel';
import { SchoolSettingsPanel } from './components/admin/SchoolSettingsPanel';
import { StudentMaster } from './components/admin/StudentMaster';
import { TeacherManagement } from './components/admin/TeacherManagement';
import { AppShell, NavMenuItem } from './components/AppShell';
import { AuthTransitionOverlay, AuthTransitionState } from './components/AuthTransitionOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExamManager } from './components/guru/ExamManager';
import { GuruDashboard } from './components/guru/GuruDashboard';
import { LjkPrintPreview } from './components/guru/LjkPrintPreview';
import { OmrScanner } from './components/guru/OmrScanner';
import { ResultsAnalytics } from './components/guru/ResultsAnalytics';
import { LoginScreen } from './components/LoginScreen';
import { SplashScreen } from './components/SplashScreen';
import { DEFAULT_APPEARANCE } from './data/seedData';
import { googleSignIn, initAuth, logoutFirebase } from './lib/firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  HybridAuthCredentials,
  HybridSyncScope,
  bootstrapWorkspaceToHybridCloud,
  clearPendingHybridMutations,
  deleteExamFromHybridCloud,
  deleteScanResultFromHybridCloud,
  deleteStudentsFromHybridCloud,
  deleteTeacherFromHybridCloud,
  fetchHybridCloudData,
  fetchPublicSchoolAppearance,
  flushPendingHybridMutations,
  loadStoredSchoolToken,
  loginWithSchoolCredentials,
  normalizeEmailKey,
  pushAllToHybridCloud,
  pushUnpushedToHybridCloud,
  saveAppearanceToHybridCloud,
  saveExamToHybridCloud,
  saveScanResultToHybridCloud,
  saveSheetLinkToHybridCloud,
  saveStoredSchoolToken,
  saveStudentToHybridCloud,
  saveStudentsBatchToHybridCloud,
  saveTeacherToHybridCloud,
  saveWorkspaceToHybridCloud,
  subscribeToGlobalSyncSignal,
  toHybridAuth,
} from './services/hybridSync';
import {
  ActivityLog,
  AppDatabase,
  AppearanceSettings,
  AuthSession,
  ExamConfig,
  PaperSizeOption,
  ScanResult,
  SchoolSettings,
  StudentRecord,
  UserAccount,
} from './types/omr';
import { applyAppearanceToDocument } from './utils/appearanceHelpers';
import {
  HybridCloudPayload,
  mergeHybridPayload,
  reconcileInitialHybridSync,
} from './utils/hybridMerge';
import {
  loadDatabaseSafely,
  loadSessionSafely,
  resetAllStorageToFactory,
  saveDatabaseSafely,
  saveSessionSafely,
} from './utils/safeStorage';

const ADMIN_MENUS: NavMenuItem[] = [
  { id: 'dashboard', label: 'Dashboard Admin', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'teachers', label: 'Manajemen Akun Guru', icon: <Users className="h-4 w-4" /> },
  { id: 'students', label: 'Master Data Siswa', icon: <GraduationCap className="h-4 w-4" /> },
  { id: 'settings', label: 'Identitas & Kalibrasi', icon: <Building2 className="h-4 w-4" /> },
  { id: 'backup', label: 'Cadangan & Pemulihan', icon: <DatabaseBackup className="h-4 w-4" /> },
];

const GURU_MENUS: NavMenuItem[] = [
  { id: 'dashboard', label: 'Dashboard Guru', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'exams', label: 'Ujian & Kunci Jawaban', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'print', label: 'Cetak Template LJK', icon: <Printer className="h-4 w-4" /> },
  { id: 'scanner', label: 'Pindai Kamera OMR', icon: <Camera className="h-4 w-4" /> },
  { id: 'results', label: 'Rekap & Analisis Soal', icon: <BarChart3 className="h-4 w-4" /> },
];

export default function App() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const initialLoad = useMemo(() => loadDatabaseSafely(), []);
  const [db, setDb] = useState<AppDatabase>(initialLoad.db);
  const [session, setSession] = useState<AuthSession | null>(() => loadSessionSafely());
  const [showSplash, setShowSplash] = useState(!autostart);
  const [storageWarning, setStorageWarning] = useState<string | null>(initialLoad.warningMessage);

  const [adminMenuId, setAdminMenuId] = useState('dashboard');
  const [guruMenuId, setGuruMenuId] = useState('dashboard');
  const [selectedExamId, setSelectedExamId] = useState<string>(initialLoad.db.exams[0]?.id ?? '');
  const [openCreateExam, setOpenCreateExam] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [schoolToken, setSchoolToken] = useState<string | null>(() => loadStoredSchoolToken());
  const [authReady, setAuthReady] = useState(false);
  const [syncScope, setSyncScope] = useState<HybridSyncScope | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [authTransition, setAuthTransition] = useState<AuthTransitionState | null>(null);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [loginThemeOverride, setLoginThemeOverride] = useState<'light' | 'dark' | null>(null);

  const activeSyncAuth = useMemo(
    () => toHybridAuth(firebaseUser, session, schoolToken),
    [firebaseUser, session, schoolToken]
  );

  const dbRef = useRef(db);
  dbRef.current = db;
  const sessionRef = useRef<AuthSession | null>(session);
  sessionRef.current = session;
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const activeSyncAuthRef = useRef<HybridAuthCredentials | null>(activeSyncAuth);
  activeSyncAuthRef.current = activeSyncAuth;
  const syncScopeRef = useRef<HybridSyncScope | null>(syncScope);
  syncScopeRef.current = syncScope;
  const lastSyncTimeRef = useRef<string | null>(null);
  const appearanceTimerRef = useRef<number | null>(null);
  const pendingAppearanceRef = useRef<AppearanceSettings | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth((user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Sync database changes safely to localStorage
  const updateDatabase = useCallback((updater: (prev: AppDatabase) => AppDatabase) => {
    setDb((prev) => {
      const next = updater(prev);
      const res = saveDatabaseSafely(next);
      if (!res.ok && res.error) {
        setStorageWarning(res.error);
      } else if (res.error) {
        setStorageWarning(res.error);
      }
      return next;
    });
  }, []);

  const createActivityEntry = (
    actor: Pick<AuthSession, 'fullName' | 'role'>,
    description: string
  ): ActivityLog => ({
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorName: actor.fullName,
    actorRole: actor.role,
    description,
    timestamp: new Date().toISOString(),
  });

  const appendActivity = (
    prev: AppDatabase,
    actor: Pick<AuthSession, 'fullName' | 'role'>,
    description: string,
    precreatedEntry?: ActivityLog
  ): ActivityLog[] => {
    const entry = precreatedEntry ?? createActivityEntry(actor, description);
    return [entry, ...prev.activities].slice(0, 40);
  };

  const baseAppearance: AppearanceSettings = db.appearance ?? DEFAULT_APPEARANCE;
  const activeAppearance: AppearanceSettings =
    !session && loginThemeOverride
      ? { ...baseAppearance, themeMode: loginThemeOverride }
      : baseAppearance;

  useEffect(() => {
    applyAppearanceToDocument(activeAppearance);
  }, [activeAppearance]);

  const flushPendingAppearanceSync = useCallback(async () => {
    if (appearanceTimerRef.current) {
      window.clearTimeout(appearanceTimerRef.current);
      appearanceTimerRef.current = null;
    }
    const pending = pendingAppearanceRef.current;
    if (pending && sessionRef.current) {
      pendingAppearanceRef.current = null;
      await saveAppearanceToHybridCloud(
        activeSyncAuthRef.current,
        dbRef.current.schoolSettings,
        pending,
        { queueIfUnauthenticated: true }
      ).catch((err) => console.warn('Hybrid appearance sync queued:', err));
    }
  }, []);

  const handleUpdateAppearance = useCallback(
    (nextAppearance: AppearanceSettings) => {
      pendingAppearanceRef.current = nextAppearance;
      updateDatabase((prev) => ({
        ...prev,
        appearance: nextAppearance,
      }));
      if (appearanceTimerRef.current) {
        window.clearTimeout(appearanceTimerRef.current);
      }
      appearanceTimerRef.current = window.setTimeout(() => {
        appearanceTimerRef.current = null;
        void flushPendingAppearanceSync();
      }, 300);
    },
    [flushPendingAppearanceSync, updateDatabase]
  );

  // Flush pending debounced appearance edits if tab closes or goes hidden
  useEffect(() => {
    const onPageHide = () => {
      if (pendingAppearanceRef.current) {
        void flushPendingAppearanceSync();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [flushPendingAppearanceSync]);

  // Keep multiple tabs on the same browser synchronized instantly
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'smartomr_pro_db_v2' && event.newValue) {
        const reloaded = loadDatabaseSafely();
        setDb(reloaded.db);
      } else if (event.key === 'smartomr_pro_session_v2') {
        setSession(loadSessionSafely());
      } else if (event.key === 'smartomr_school_token_v1') {
        setSchoolToken(loadStoredSchoolToken());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Sync public school branding & appearance while on LoginScreen (before login)
  useEffect(() => {
    if (!authReady || session || activeSyncAuth) return;
    let cancelled = false;
    let retryTimerId: number | undefined;
    let retryAttempts = 0;

    const pullPublicBranding = async () => {
      const res = await fetchPublicSchoolAppearance();
      if (cancelled) return;
      if (!res.configured) return;
      if (res.unavailable) {
        if (retryAttempts < 5) {
          retryAttempts += 1;
          const delayMs = Math.min(15000, retryAttempts * 4000);
          if (retryTimerId) window.clearTimeout(retryTimerId);
          retryTimerId = window.setTimeout(() => {
            if (!cancelled) void pullPublicBranding();
          }, delayMs);
        }
        return;
      }
      retryAttempts = 0;
      if (!res.hasWorkspace) return;
      setLoginThemeOverride(null);
      updateDatabase((prev) => ({
        ...prev,
        schoolSettings: res.schoolSettings
          ? {
              ...prev.schoolSettings,
              ...res.schoolSettings,
              principalNip: prev.schoolSettings.principalNip,
              schoolLogoDataUrl:
                res.schoolSettings.schoolLogoDataUrl !== undefined
                  ? res.schoolSettings.schoolLogoDataUrl
                  : prev.schoolSettings.schoolLogoDataUrl,
            }
          : prev.schoolSettings,
        appearance: res.appearance
          ? {
              ...(prev.appearance ?? DEFAULT_APPEARANCE),
              ...res.appearance,
              customBackgroundImageDataUrl:
                res.appearance.customBackgroundImageDataUrl !== undefined
                  ? res.appearance.customBackgroundImageDataUrl
                  : prev.appearance?.customBackgroundImageDataUrl,
            }
          : prev.appearance,
      }));
    };

    void pullPublicBranding();
    const onVisibleOrFocus = () => {
      if (!cancelled && document.visibilityState !== 'hidden') {
        void pullPublicBranding();
      }
    };
    const pollId = window.setInterval(() => {
      if (!cancelled && document.visibilityState === 'visible' && navigator.onLine !== false) {
        void pullPublicBranding();
      }
    }, 15000);

    window.addEventListener('focus', onVisibleOrFocus);
    window.addEventListener('online', onVisibleOrFocus);
    document.addEventListener('visibilitychange', onVisibleOrFocus);
    return () => {
      cancelled = true;
      if (retryTimerId) window.clearTimeout(retryTimerId);
      window.clearInterval(pollId);
      window.removeEventListener('focus', onVisibleOrFocus);
      window.removeEventListener('online', onVisibleOrFocus);
      document.removeEventListener('visibilitychange', onVisibleOrFocus);
    };
  }, [authReady, session, activeSyncAuth, updateDatabase]);

  // Silently acquire Cloud SQL school session token when an offline/local session is restored (with automatic retry)
  useEffect(() => {
    if (!authReady || !session || firebaseUser || schoolToken) return;
    const localAccount = dbRef.current.users.find(
      (u) => u.id === session.userId && u.isActive
    );
    if (!localAccount || !localAccount.password) return;

    let cancelled = false;
    let inFlight = false;
    let retryTimerId: number | undefined;
    let retryCount = 0;

    const attemptAcquireToken = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await loginWithSchoolCredentials(localAccount.username, localAccount.password);
        if (cancelled) return;
        if (res.status === 'ok') {
          saveStoredSchoolToken(res.token);
          setSchoolToken(res.token);
          return;
        }
        if (res.status === 'rejected') {
          return;
        }
        retryCount += 1;
        const delayMs = Math.min(20000, Math.max(5000, retryCount * 4000));
        if (retryTimerId) window.clearTimeout(retryTimerId);
        retryTimerId = window.setTimeout(() => {
          if (!cancelled) void attemptAcquireToken();
        }, delayMs);
      } finally {
        inFlight = false;
      }
    };

    void attemptAcquireToken();
    const onReconnectTrigger = () => {
      if (!cancelled && document.visibilityState !== 'hidden') {
        void attemptAcquireToken();
      }
    };
    window.addEventListener('focus', onReconnectTrigger);
    window.addEventListener('online', onReconnectTrigger);
    document.addEventListener('visibilitychange', onReconnectTrigger);
    return () => {
      cancelled = true;
      if (retryTimerId) window.clearTimeout(retryTimerId);
      window.removeEventListener('focus', onReconnectTrigger);
      window.removeEventListener('online', onReconnectTrigger);
      document.removeEventListener('visibilitychange', onReconnectTrigger);
    };
  }, [authReady, session, firebaseUser, schoolToken]);

  // Automatic Hybrid real-time sync (Cloud SQL PostgreSQL + Firestore signal) & cross-device sync
  useEffect(() => {
    if (!authReady) return;
    if (!activeSyncAuth) {
      setSyncScope(null);
      lastSyncTimeRef.current = null;
      return;
    }

    let cancelled = false;
    let unsubSignal: (() => void) | undefined;
    let pullInFlight = false;
    let pendingPull = false;
    let initialSynced = false;
    let retryTimerId: number | undefined;
    let retryAttempts = 0;

    const fbUser = activeSyncAuth.kind === 'firebase' ? activeSyncAuth.user : null;
    const isGoogleVerified = Boolean(firebaseUserRef.current?.emailVerified === true);

    const resolveFallbackScope = (): HybridSyncScope => {
      if (activeSyncAuth.kind === 'school') {
        return { kind: 'school', isAdmin: activeSyncAuth.role === 'admin' };
      }
      const emailLower = fbUser ? normalizeEmailKey(fbUser.email) : '';
      return {
        kind: emailLower === BOOTSTRAP_ADMIN_EMAIL ? 'school' : 'workspace',
        isAdmin: emailLower === BOOTSTRAP_ADMIN_EMAIL || fbUser?.emailVerified === true,
      };
    };

    const restoreAutoSession = (resolvedScope: HybridSyncScope) => {
      if (!fbUser) return;
      setSession((prevSession) => {
        if (prevSession) return prevSession;
        const currentDb = dbRef.current;
        const emailLower = normalizeEmailKey(fbUser.email);
        const matchedByGoogle = emailLower
          ? currentDb.users.find(
              (u) => u.isActive && normalizeEmailKey(u.googleEmail) === emailLower
            )
          : undefined;
        const matchedUser =
          matchedByGoogle ??
          currentDb.users.find(
            (u) => u.isActive && (resolvedScope.isAdmin ? u.role === 'admin' : u.role === 'guru')
          ) ??
          currentDb.users[0];

        if (!matchedUser) {
          const fallbackRole = resolvedScope.isAdmin ? 'admin' : 'guru';
          const fallbackSession: AuthSession = {
            userId: fbUser.uid || (fallbackRole === 'admin' ? 'usr-admin-1' : 'usr-google-user'),
            username: fbUser.email ?? 'google-user',
            role: fallbackRole,
            fullName: fbUser.displayName || fbUser.email || 'Pengguna Google',
            nip: '',
            loggedInAt: new Date().toISOString(),
          };
          saveSessionSafely(fallbackSession);
          return fallbackSession;
        }
        const autoSession: AuthSession = {
          userId: matchedUser.id,
          username: fbUser.email ?? matchedUser.username,
          role: resolvedScope.isAdmin ? 'admin' : matchedUser.role,
          fullName: fbUser.displayName || matchedUser.fullName,
          nip: matchedUser.nip,
          loggedInAt: new Date().toISOString(),
        };
        saveSessionSafely(autoSession);
        return autoSession;
      });
    };

    const resolveCurrentUserId = (resolvedScope: HybridSyncScope): string => {
      if (activeSyncAuth.kind === 'school') {
        return activeSyncAuth.userId;
      }
      const emailLower = normalizeEmailKey(fbUser?.email);
      const matchedByGoogle = emailLower
        ? dbRef.current.users.find(
            (u) => u.isActive && normalizeEmailKey(u.googleEmail) === emailLower
          )
        : undefined;
      if (matchedByGoogle) return matchedByGoogle.id;
      const fallback = dbRef.current.users.find(
        (u) => u.isActive && (resolvedScope.isAdmin ? u.role === 'admin' : u.role === 'guru')
      );
      return fallback?.id ?? '';
    };

    const applyFullCloudPayload = async (
      cloudPayload: HybridCloudPayload,
      fallbackScope: HybridSyncScope
    ) => {
      initialSynced = true;
      const resolvedScope: HybridSyncScope = cloudPayload.scope ?? fallbackScope;
      setSyncScope(resolvedScope);

      if (!cloudPayload.hasWorkspace) {
        const pushRes = await bootstrapWorkspaceToHybridCloud(activeSyncAuth, dbRef.current);
        if (cancelled) return;
        lastSyncTimeRef.current = pushRes.serverTime ?? cloudPayload.serverTime;
      } else {
        const userIdForMerge = resolveCurrentUserId(resolvedScope);
        const reconciled = reconcileInitialHybridSync(dbRef.current, cloudPayload, {
          isAdmin: resolvedScope.isAdmin,
          userId: userIdForMerge,
        });
        updateDatabase(() => reconciled.mergedDb);
        lastSyncTimeRef.current = cloudPayload.serverTime;

        if (reconciled.hasUnpushed) {
          const pushRes = await pushUnpushedToHybridCloud(activeSyncAuth, reconciled.unpushed);
          if (!cancelled && pushRes.serverTime) {
            lastSyncTimeRef.current = pushRes.serverTime;
          }
        }
      }

      restoreAutoSession(resolvedScope);
    };

    const attemptInitialHydration = async (fallbackScope: HybridSyncScope): Promise<void> => {
      try {
        await flushPendingHybridMutations(activeSyncAuth);
        const initial = await fetchHybridCloudData(activeSyncAuth);
        if (cancelled) return;

        if (initial.unauthorized) {
          if (activeSyncAuth.kind === 'school') {
            saveStoredSchoolToken(null);
            setSchoolToken(null);
          }
          return;
        }

        if (!initial.configured) {
          initialSynced = true;
          setSyncScope(fallbackScope);
          restoreAutoSession(fallbackScope);
          return;
        }

        if (initial.unavailable || !initial.data) {
          setSyncScope(fallbackScope);
          restoreAutoSession(fallbackScope);
          retryAttempts += 1;
          const delayMs = Math.min(15000, Math.max(4000, retryAttempts * 4000));
          if (!cancelled) {
            if (retryTimerId) window.clearTimeout(retryTimerId);
            retryTimerId = window.setTimeout(() => {
              if (!cancelled && !initialSynced) {
                void attemptInitialHydration(fallbackScope);
              }
            }, delayMs);
          }
          return;
        }

        await applyFullCloudPayload(initial.data, fallbackScope);
      } catch (err) {
        console.warn('Initial hybrid cloud sync notice:', err);
        if (!cancelled) {
          setSyncScope(fallbackScope);
          restoreAutoSession(fallbackScope);
        }
      }
    };

    const runIncrementalPull = async () => {
      if (cancelled) return;
      if (pullInFlight) {
        pendingPull = true;
        return;
      }
      pullInFlight = true;
      try {
        await flushPendingHybridMutations(activeSyncAuth);
        do {
          pendingPull = false;
          const delta = await fetchHybridCloudData(activeSyncAuth, lastSyncTimeRef.current);
          if (cancelled) break;
          if (delta.unauthorized) {
            if (activeSyncAuth.kind === 'school') {
              saveStoredSchoolToken(null);
              setSchoolToken(null);
            }
            break;
          }
          if (!delta.configured || delta.unavailable || !delta.data) break;
          if (!initialSynced || !lastSyncTimeRef.current || !delta.data.incremental) {
            await applyFullCloudPayload(delta.data, resolveFallbackScope());
          } else {
            updateDatabase((prev) => mergeHybridPayload(prev, delta.data!));
            lastSyncTimeRef.current = delta.data.serverTime;
          }
        } while (pendingPull && !cancelled);
      } catch (err) {
        console.warn('Hybrid incremental sync warning:', err);
      } finally {
        pullInFlight = false;
      }
    };

    const startHybridSync = async () => {
      const fallbackScope = resolveFallbackScope();
      const syncStartedAtMs = Date.now();

      await attemptInitialHydration(fallbackScope);
      if (cancelled) return;

      if (isGoogleVerified) {
        unsubSignal = subscribeToGlobalSyncSignal({
          initialSyncCompletedAtMs: syncStartedAtMs,
          onRemoteChange: () => {
            void runIncrementalPull();
          },
          onError: (msg) => {
            console.warn('Firestore sync signal listener notice:', msg);
          },
        });
      }
    };

    void startHybridSync();

    let lastAutoResyncMs = Date.now();
    const triggerAutoResync = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastAutoResyncMs < 1200) return;
      lastAutoResyncMs = now;
      void runIncrementalPull();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerAutoResync();
      }
    };
    const onOnline = () => {
      lastAutoResyncMs = 0;
      triggerAutoResync();
    };
    const onFocus = () => {
      triggerAutoResync();
    };
    const onPageShow = () => {
      lastAutoResyncMs = 0;
      triggerAutoResync();
    };

    const pollIntervalMs = activeSyncAuth.kind === 'school' ? 5000 : 12000;
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void runIncrementalPull();
      }
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      if (retryTimerId) window.clearTimeout(retryTimerId);
      if (unsubSignal) unsubSignal();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(heartbeatId);
    };
  }, [authReady, activeSyncAuth, firebaseUser?.emailVerified, updateDatabase]);

  // Keep active session synchronized with cloud teacher mapping & active status
  useEffect(() => {
    if (!session) return;
    if (firebaseUser?.email) {
      const emailLower = normalizeEmailKey(firebaseUser.email);
      const matchedByGoogle = emailLower
        ? db.users.find((u) => normalizeEmailKey(u.googleEmail) === emailLower)
        : undefined;
      if (matchedByGoogle) {
        if (!matchedByGoogle.isActive) {
          setSession(null);
          saveSessionSafely(null);
          return;
        }
        const targetRole = syncScope?.isAdmin ? 'admin' : matchedByGoogle.role;
        if (matchedByGoogle.id !== session.userId || targetRole !== session.role) {
          const upgraded: AuthSession = {
            ...session,
            userId: matchedByGoogle.id,
            role: targetRole,
            fullName: matchedByGoogle.fullName || session.fullName,
            nip: matchedByGoogle.nip || session.nip,
          };
          setSession(upgraded);
          saveSessionSafely(upgraded);
          return;
        }
      }
    }
    const validUser = db.users.find((u) => u.id === session.userId && u.isActive);
    if (!validUser && !firebaseUser) {
      setSession(null);
      saveSessionSafely(null);
    }
  }, [db.users, session, firebaseUser, syncScope]);

  const handleLoginSuccess = async (user: UserAccount, nextSchoolToken?: string | null) => {
    setAuthTransition({
      mode: 'login',
      title: `Selamat Datang, ${user.fullName}`,
      subtitle:
        user.role === 'admin'
          ? 'Mempersiapkan Portal Administrator & sinkronisasi sistem...'
          : 'Mempersiapkan Portal Guru & ruang kerja LJK...',
    });

    await new Promise((resolve) => window.setTimeout(resolve, 700));

    updateDatabase((prev) => {
      const exists = prev.users.some((u) => u.id === user.id);
      return {
        ...prev,
        users: exists
          ? prev.users.map((u) => (u.id === user.id ? user : u))
          : [...prev.users, user],
      };
    });

    if (firebaseUserRef.current) {
      void logoutFirebase().catch(() => undefined);
      setFirebaseUser(null);
    }

    const tokenToStore = nextSchoolToken ?? null;
    saveStoredSchoolToken(tokenToStore);
    setSchoolToken(tokenToStore);
    setLoginThemeOverride(null);

    const newSession: AuthSession = {
      userId: user.id,
      username: user.username,
      role: user.role,
      fullName: user.fullName,
      nip: user.nip,
      loggedInAt: new Date().toISOString(),
    };
    setSession(newSession);
    saveSessionSafely(newSession);
    setAdminMenuId('dashboard');
    setGuruMenuId('dashboard');
    setOpenCreateExam(false);
    setAuthTransition(null);
  };

  const handleGoogleLogin = async () => {
    const { user } = await googleSignIn();
    setAuthTransition({
      mode: 'login',
      title: `Masuk sebagai ${user.displayName || user.email || 'Pengguna Google'}`,
      subtitle: 'Menyelaraskan data otomatis dari Cloud SQL & membuka portal...',
    });

    try {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      const emailLower = normalizeEmailKey(user.email);
      const isBootstrapAdmin = emailLower === BOOTSTRAP_ADMIN_EMAIL;
      const matchedByGoogle = emailLower
        ? db.users.find((u) => u.isActive && normalizeEmailKey(u.googleEmail) === emailLower)
        : undefined;
      const matchedUser =
        matchedByGoogle ??
        db.users.find((u) => u.isActive && (isBootstrapAdmin ? u.role === 'admin' : u.role === 'guru')) ??
        db.users[0];

      saveStoredSchoolToken(null);
      setSchoolToken(null);
      setLoginThemeOverride(null);

      const displaySession: AuthSession = matchedUser
        ? {
            userId: matchedUser.id,
            username: user.email ?? matchedUser.username,
            role: isBootstrapAdmin ? 'admin' : matchedUser.role,
            fullName: user.displayName || matchedUser.fullName,
            nip: matchedUser.nip,
            loggedInAt: new Date().toISOString(),
          }
        : {
            userId: user.uid || (isBootstrapAdmin ? 'usr-admin-1' : 'usr-google-user'),
            username: user.email ?? 'google-user',
            role: isBootstrapAdmin ? 'admin' : 'guru',
            fullName: user.displayName || user.email || 'Pengguna Google',
            nip: '',
            loggedInAt: new Date().toISOString(),
          };
      setSession(displaySession);
      saveSessionSafely(displaySession);
      setAdminMenuId('dashboard');
      setGuruMenuId('dashboard');
      setOpenCreateExam(false);

      setFirebaseUser(user);
    } finally {
      setAuthTransition(null);
    }
  };

  const handleGoogleConnect = async () => {
    setCloudBusy(true);
    setCloudNotice(null);
    try {
      const { user } = await googleSignIn();
      setFirebaseUser(user);
      setCloudNotice(`Terhubung ke akun Google ${user.email ?? user.displayName ?? ''}.`);
    } catch (err) {
      setCloudNotice(err instanceof Error ? err.message : 'Gagal menghubungkan akun Google.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPush = async () => {
    const syncAuth = activeSyncAuthRef.current;
    if (!syncAuth) return;
    setCloudBusy(true);
    setCloudNotice(null);
    try {
      const res = await pushAllToHybridCloud(syncAuth, db);
      if (!res.configured) {
        setCloudNotice(
          'Database Cloud SQL PostgreSQL belum dikonfigurasi pada server. Data tetap tersimpan aman di perangkat ini.'
        );
      } else {
        if (res.serverTime) lastSyncTimeRef.current = res.serverTime;
        setCloudNotice(
          'Seluruh data berhasil disimpan ke Cloud SQL PostgreSQL dan siap disinkronkan ke perangkat lain.'
        );
      }
    } catch (err) {
      setCloudNotice(err instanceof Error ? err.message : 'Gagal menyimpan data ke Cloud SQL.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPull = async () => {
    const syncAuth = activeSyncAuthRef.current;
    if (!syncAuth) return;
    setCloudBusy(true);
    setCloudNotice(null);
    try {
      const res = await fetchHybridCloudData(syncAuth);
      if (!res.configured) {
        setCloudNotice('Database Cloud SQL PostgreSQL belum dikonfigurasi pada server.');
        return;
      }
      if (res.unavailable || !res.data) {
        setCloudNotice(
          res.error ??
            'Database Cloud SQL PostgreSQL sedang sibuk atau belum merespons. Silakan coba lagi.'
        );
        return;
      }
      if (res.data.scope) setSyncScope(res.data.scope);
      if (!res.data.hasWorkspace && res.data.students.length === 0 && res.data.teachers.length === 0) {
        setCloudNotice('Belum ada data tersimpan di Cloud SQL untuk akun ini.');
        return;
      }
      updateDatabase((prev) => mergeHybridPayload(prev, res.data!));
      lastSyncTimeRef.current = res.data.serverTime;
      setCloudNotice('Data terbaru berhasil dimuat dari Cloud SQL PostgreSQL.');
    } catch (err) {
      setCloudNotice(err instanceof Error ? err.message : 'Gagal memuat data dari Cloud SQL.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleLogout = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    setAuthTransition({
      mode: 'logout',
      title: 'Keluar dari SmartOMR Pro',
      subtitle: 'Menyimpan sinkronisasi terakhir & menutup sesi dengan aman...',
    });

    try {
      await Promise.all([
        flushPendingAppearanceSync(),
        flushPendingHybridMutations(activeSyncAuthRef.current).catch(() => 0),
        logoutFirebase().catch(() => undefined),
        new Promise((resolve) => window.setTimeout(resolve, 700)),
      ]);
    } finally {
      saveStoredSchoolToken(null);
      setSchoolToken(null);
      setSession(null);
      saveSessionSafely(null);
      setOpenCreateExam(false);
      lastSyncTimeRef.current = null;
      setLogoutBusy(false);
      setAuthTransition(null);
    }
  };

  const handleSafeRecover = async () => {
    saveStoredSchoolToken(null);
    setSchoolToken(null);
    clearPendingHybridMutations();
    const fresh = await resetAllStorageToFactory();
    setDb(fresh);
    setSession(null);
    setStorageWarning('Data aplikasi berhasil dipulihkan ke kondisi awal yang aman.');
  };

  // Admin Handlers
  const handleSaveTeacher = (teacher: UserAccount, isNew: boolean) => {
    if (!session || session.role !== 'admin') return;
    const prevTeacher = dbRef.current.users.find((u) => u.id === teacher.id);
    const activity = createActivityEntry(
      session,
      `${isNew ? 'Menambahkan' : 'Memperbarui'} akun guru ${teacher.fullName}`
    );
    updateDatabase((prev) => ({
      ...prev,
      users: isNew
        ? [...prev.users, teacher]
        : prev.users.map((u) => (u.id === teacher.id ? teacher : u)),
      activities: appendActivity(prev, session, activity.description, activity),
    }));
    void saveTeacherToHybridCloud(
      activeSyncAuthRef.current,
      teacher,
      prevTeacher?.googleEmail,
      activity,
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid teacher sync error:', err));
  };

  const handleDeleteTeacher = (userId: string) => {
    if (!session || session.role !== 'admin') return;
    const target = dbRef.current.users.find((u) => u.id === userId);
    updateDatabase((prev) => {
      const localTarget = prev.users.find((u) => u.id === userId);
      return {
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
        activities: localTarget
          ? appendActivity(prev, session, `Menghapus akun guru ${localTarget.fullName}`)
          : prev.activities,
      };
    });
    if (target) {
      void deleteTeacherFromHybridCloud(
        activeSyncAuthRef.current,
        userId,
        target.googleEmail,
        { queueIfUnauthenticated: true }
      ).catch((err) => console.warn('Hybrid teacher delete error:', err));
    }
  };

  const handleSaveStudent = (student: StudentRecord, isNew: boolean) => {
    if (!session || session.role !== 'admin') return;
    const activity = createActivityEntry(
      session,
      `${isNew ? 'Menambahkan' : 'Memperbarui'} data siswa ${student.name} (${student.nisn})`
    );
    updateDatabase((prev) => ({
      ...prev,
      students: isNew
        ? [...prev.students, student]
        : prev.students.map((s) => (s.id === student.id ? student : s)),
      activities: appendActivity(prev, session, activity.description, activity),
    }));
    void saveStudentToHybridCloud(
      activeSyncAuthRef.current,
      student,
      activity,
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid student sync error:', err));
  };

  const handleBulkUpsertStudents = (
    incoming: Omit<StudentRecord, 'id'>[],
    sheetMeta?: { spreadsheetId: string; title: string; sheetTitle: string }
  ) => {
    if (!session || session.role !== 'admin') return;
    const mapByNisn = new Map<string, StudentRecord>(
      dbRef.current.students.map((s) => [s.nisn, s])
    );
    const upsertedList: StudentRecord[] = [];
    const ts = Date.now();
    incoming.forEach((item, idx) => {
      const existing = mapByNisn.get(item.nisn);
      if (existing) {
        const updated = { ...existing, ...item };
        mapByNisn.set(item.nisn, updated);
        upsertedList.push(updated);
      } else {
        const created: StudentRecord = {
          id: `std-${ts}-${idx}`,
          ...item,
        };
        mapByNisn.set(item.nisn, created);
        upsertedList.push(created);
      }
    });
    const nextStudents = Array.from(mapByNisn.values());
    const activity = createActivityEntry(
      session,
      sheetMeta
        ? `Mengimpor ${incoming.length} siswa dari Google Sheets "${sheetMeta.title}"`
        : `Mengimpor ${incoming.length} data siswa ke Master Data`
    );

    updateDatabase((prev) => ({
      ...prev,
      students: nextStudents,
      activities: appendActivity(prev, session, activity.description, activity),
    }));

    const syncAuth = activeSyncAuthRef.current;
    if (sheetMeta) {
      void saveSheetLinkToHybridCloud(
        syncAuth,
        {
          id: `link_students_${sheetMeta.spreadsheetId}`,
          spreadsheetId: sheetMeta.spreadsheetId,
          title: sheetMeta.title,
          sheetTitle: sheetMeta.sheetTitle,
          kind: 'students',
        },
        undefined,
        { queueIfUnauthenticated: true }
      ).catch((err) => console.warn('Hybrid sheet link error:', err));
    }
    if (upsertedList.length > 0) {
      void saveStudentsBatchToHybridCloud(
        syncAuth,
        upsertedList,
        activity,
        { queueIfUnauthenticated: true }
      ).catch((err) => console.warn('Hybrid bulk student sync error:', err));
    }
  };

  const handleDeleteStudent = (studentId: string) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => ({
      ...prev,
      students: prev.students.filter((s) => s.id !== studentId),
    }));
    void deleteStudentsFromHybridCloud(
      activeSyncAuthRef.current,
      [studentId],
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid student delete error:', err));
  };

  const handlePromoteOrDeleteClass = (
    sourceClass: string,
    action: 'promote' | 'delete',
    targetClass?: string
  ) => {
    if (!session || session.role !== 'admin') return;
    const affected = dbRef.current.students.filter((s) => s.className === sourceClass);
    const activity = createActivityEntry(
      session,
      action === 'delete'
        ? `Menghapus seluruh siswa di kelas ${sourceClass}`
        : `Memindahkan siswa kelas ${sourceClass} ke ${targetClass}`
    );
    updateDatabase((prev) => ({
      ...prev,
      students:
        action === 'delete'
          ? prev.students.filter((s) => s.className !== sourceClass)
          : prev.students.map((s) =>
              s.className === sourceClass && targetClass
                ? { ...s, className: targetClass }
                : s
            ),
      activities: appendActivity(prev, session, activity.description, activity),
    }));
    const syncAuth = activeSyncAuthRef.current;
    if (affected.length > 0) {
      if (action === 'delete') {
        void deleteStudentsFromHybridCloud(
          syncAuth,
          affected.map((s) => s.id),
          { queueIfUnauthenticated: true }
        ).catch((err) => console.warn('Hybrid class delete error:', err));
      } else if (targetClass) {
        void saveStudentsBatchToHybridCloud(
          syncAuth,
          affected.map((s) => ({ ...s, className: targetClass })),
          activity,
          { queueIfUnauthenticated: true }
        ).catch((err) => console.warn('Hybrid class promote error:', err));
      }
    }
  };

  const handleSaveSchoolSettings = (updated: SchoolSettings) => {
    if (!session || session.role !== 'admin') return;
    const activity = createActivityEntry(
      session,
      'Memperbarui identitas sekolah dan kalibrasi sistem'
    );
    updateDatabase((prev) => ({
      ...prev,
      schoolSettings: updated,
      activities: appendActivity(prev, session, activity.description, activity),
    }));
    void saveWorkspaceToHybridCloud(
      activeSyncAuthRef.current,
      updated,
      dbRef.current.appearance,
      activity,
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid school settings sync error:', err));
  };

  const handleUpdateAdminCredentials = (
    username: string,
    password: string,
    fullName: string
  ) => {
    if (!session || session.role !== 'admin') return;
    const currentUser = dbRef.current.users.find((u) => u.id === session.userId);
    updateDatabase((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === session.userId ? { ...u, username, password, fullName } : u
      ),
    }));
    const updatedSession = { ...session, username, fullName };
    setSession(updatedSession);
    saveSessionSafely(updatedSession);

    if (currentUser) {
      void saveTeacherToHybridCloud(
        activeSyncAuthRef.current,
        { ...currentUser, username, password, fullName },
        currentUser.googleEmail,
        undefined,
        { queueIfUnauthenticated: true }
      ).catch((err) => console.warn('Hybrid admin credentials sync error:', err));
    }
  };

  const handleRestoreDatabase = (nextDb: AppDatabase) => {
    saveDatabaseSafely(nextDb);
    setDb(nextDb);
    setSelectedExamId(nextDb.exams[0]?.id ?? '');
    void pushAllToHybridCloud(activeSyncAuthRef.current, nextDb, {
      queueIfUnauthenticated: Boolean(session),
    }).catch((err) => console.warn('Hybrid restore sync error:', err));
  };

  const handleFactoryReset = async () => {
    saveStoredSchoolToken(null);
    setSchoolToken(null);
    clearPendingHybridMutations();
    const fresh = await resetAllStorageToFactory();
    setDb(fresh);
    setSelectedExamId(fresh.exams[0]?.id ?? '');
    setSession(null);
  };

  // Guru Handlers
  const handleSaveExam = (exam: ExamConfig, isNew: boolean) => {
    if (!session || session.role !== 'guru') return;
    const activity = createActivityEntry(
      session,
      `${isNew ? 'Membuat' : 'Memperbarui'} ujian ${exam.name} (${exam.subject})`
    );
    updateDatabase((prev) => ({
      ...prev,
      exams: isNew
        ? [exam, ...prev.exams]
        : prev.exams.map((e) => (e.id === exam.id ? exam : e)),
      activities: appendActivity(prev, session, activity.description, activity),
    }));
    setSelectedExamId(exam.id);
    setOpenCreateExam(false);
    void saveExamToHybridCloud(
      activeSyncAuthRef.current,
      exam,
      activity,
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid exam sync error:', err));
  };

  const handleDeleteExam = (examId: string) => {
    if (!session || session.role !== 'guru') return;
    updateDatabase((prev) => ({
      ...prev,
      exams: prev.exams.filter((e) => e.id !== examId),
      scanResults: prev.scanResults.filter((r) => r.examId !== examId),
    }));
    void deleteExamFromHybridCloud(
      activeSyncAuthRef.current,
      examId,
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid exam delete error:', err));
  };

  const handleSaveScanResult = (result: ScanResult, replaceExistingId?: string) => {
    if (!session || session.role !== 'guru') return;
    const activity = createActivityEntry(
      session,
      `Memindai LJK ${result.studentName} (${result.nisn}) — Nilai ${result.finalScore}`
    );
    updateDatabase((prev) => {
      const nextResults = replaceExistingId
        ? prev.scanResults.map((r) => (r.id === replaceExistingId ? result : r))
        : [result, ...prev.scanResults];
      return {
        ...prev,
        scanResults: nextResults,
        activities: appendActivity(prev, session, activity.description, activity),
      };
    });
    void saveScanResultToHybridCloud(
      activeSyncAuthRef.current,
      result,
      activity,
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid scan result sync error:', err));
  };

  const handleDeleteScanResult = (resultId: string) => {
    if (!session || session.role !== 'guru') return;
    updateDatabase((prev) => ({
      ...prev,
      scanResults: prev.scanResults.filter((r) => r.id !== resultId),
    }));
    void deleteScanResultFromHybridCloud(
      activeSyncAuthRef.current,
      resultId,
      { queueIfUnauthenticated: true }
    ).catch((err) => console.warn('Hybrid scan delete error:', err));
  };

  const handleGoogleSheetExported = (
    examId: string,
    meta: { spreadsheetId: string; spreadsheetUrl: string; title: string }
  ) => {
    const activity = session
      ? createActivityEntry(session, `Mengirim rekap nilai ke Google Sheets "${meta.title}"`)
      : undefined;
    if (session && activity) {
      updateDatabase((prev) => ({
        ...prev,
        activities: appendActivity(prev, session, activity.description, activity),
      }));
    }
    void saveSheetLinkToHybridCloud(
      activeSyncAuthRef.current,
      {
        id: `link_results_${meta.spreadsheetId}`,
        spreadsheetId: meta.spreadsheetId,
        spreadsheetUrl: meta.spreadsheetUrl,
        title: meta.title,
        kind: 'results',
        examId,
      },
      activity,
      { queueIfUnauthenticated: Boolean(session) }
    ).catch((err) => console.warn('Hybrid sheet link error:', err));
  };

  const masterClasses = useMemo(
    () => Array.from(new Set(db.students.map((s) => s.className))).sort(),
    [db.students]
  );

  // Scoped teacher data
  const currentTeacherAccount = db.users.find((u) => u.id === session?.userId);
  const teacherExams = useMemo(
    () =>
      session?.role === 'guru'
        ? db.exams.filter((e) => e.teacherId === session.userId)
        : [],
    [db.exams, session]
  );
  const teacherResults = useMemo(() => {
    if (session?.role !== 'guru') return [];
    const examIds = new Set(teacherExams.map((e) => e.id));
    return db.scanResults.filter((r) => examIds.has(r.examId));
  }, [db.scanResults, session, teacherExams]);

  const effectiveExamId =
    teacherExams.find((e) => e.id === selectedExamId)?.id ?? teacherExams[0]?.id ?? '';

  return (
    <ErrorBoundary moduleName="Utama" onSafeRecover={() => void handleSafeRecover()}>
      <AuthTransitionOverlay
        transition={authTransition}
        logoUrl={db.schoolSettings.schoolLogoDataUrl}
        schoolName={db.schoolSettings.schoolName}
      />

      {showSplash ? (
        <SplashScreen
          logoUrl={db.schoolSettings.schoolLogoDataUrl}
          onFinish={() => setShowSplash(false)}
        />
      ) : !session ? (
        <LoginScreen
          school={db.schoolSettings}
          appearance={activeAppearance}
          users={db.users}
          onLoginSuccess={handleLoginSuccess}
          onGoogleLogin={handleGoogleLogin}
          onToggleTheme={() =>
            setLoginThemeOverride((prev) => {
              const current = prev ?? baseAppearance.themeMode;
              return current === 'dark' ? 'light' : 'dark';
            })
          }
        />
      ) : session.role === 'admin' ? (
        <AppShell
          session={session}
          school={db.schoolSettings}
          appearance={activeAppearance}
          onUpdateAppearance={handleUpdateAppearance}
          menuItems={ADMIN_MENUS}
          activeMenuId={adminMenuId}
          onSelectMenu={setAdminMenuId}
          onLogout={() => void handleLogout()}
          logoutBusy={logoutBusy}
          firebaseUser={firebaseUser}
          cloudSyncActive={Boolean(activeSyncAuth)}
          onGoogleConnect={handleGoogleConnect}
          onCloudPush={handleCloudPush}
          onCloudPull={handleCloudPull}
          cloudBusy={cloudBusy}
          cloudNotice={cloudNotice}
        >
          {storageWarning && (
            <div
              role="alert"
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {storageWarning}
              </span>
              <button
                type="button"
                onClick={() => setStorageWarning(null)}
                aria-label="Tutup peringatan penyimpanan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {adminMenuId === 'dashboard' && (
            <AdminDashboard db={db} onNavigate={setAdminMenuId} />
          )}

          {adminMenuId === 'teachers' && (
            <TeacherManagement
              users={db.users}
              availableClasses={masterClasses}
              onSaveTeacher={handleSaveTeacher}
              onDeleteTeacher={handleDeleteTeacher}
            />
          )}

          {adminMenuId === 'students' && (
            <ErrorBoundary moduleName="Import & Master Data Siswa">
              <StudentMaster
                students={db.students}
                onSaveStudent={handleSaveStudent}
                onBulkUpsertStudents={handleBulkUpsertStudents}
                onDeleteStudent={handleDeleteStudent}
                onPromoteOrDeleteClass={handlePromoteOrDeleteClass}
              />
            </ErrorBoundary>
          )}

          {adminMenuId === 'settings' &&
            (currentTeacherAccount ?? db.users.find((u) => u.role === 'admin') ?? db.users[0]) && (
              <SchoolSettingsPanel
                settings={db.schoolSettings}
                appearance={activeAppearance}
                adminUser={
                  (currentTeacherAccount ??
                    db.users.find((u) => u.role === 'admin') ??
                    db.users[0])!
                }
                onSaveSettings={handleSaveSchoolSettings}
                onUpdateAppearance={handleUpdateAppearance}
                onUpdateAdminCredentials={handleUpdateAdminCredentials}
              />
            )}

          {adminMenuId === 'backup' && (
            <BackupRestorePanel
              db={db}
              onRestoreDatabase={handleRestoreDatabase}
              onFactoryReset={handleFactoryReset}
            />
          )}
        </AppShell>
      ) : (
        <AppShell
          session={session}
          school={db.schoolSettings}
          appearance={activeAppearance}
          menuItems={GURU_MENUS}
          activeMenuId={guruMenuId}
          onSelectMenu={(menuId) => {
            setOpenCreateExam(false);
            setGuruMenuId(menuId);
          }}
          onLogout={() => void handleLogout()}
          logoutBusy={logoutBusy}
        >
          {storageWarning && (
            <div
              role="alert"
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {storageWarning}
              </span>
              <button
                type="button"
                onClick={() => setStorageWarning(null)}
                aria-label="Tutup peringatan penyimpanan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {guruMenuId === 'dashboard' && (
            <GuruDashboard
              session={session}
              exams={teacherExams}
              scanResults={teacherResults}
              students={db.students}
              onNavigate={(menuId, examId) => {
                if (examId) setSelectedExamId(examId);
                setGuruMenuId(menuId);
              }}
              onStartNewExam={() => {
                setOpenCreateExam(true);
                setGuruMenuId('exams');
              }}
            />
          )}

          {guruMenuId === 'exams' && (
            <ExamManager
              session={session}
              teacherSubjects={currentTeacherAccount?.subjects ?? []}
              teacherClasses={currentTeacherAccount?.classes ?? []}
              masterClasses={masterClasses}
              school={db.schoolSettings}
              exams={teacherExams}
              openCreateInitially={openCreateExam}
              onSaveExam={handleSaveExam}
              onDeleteExam={handleDeleteExam}
              onNavigateToPrint={(examId) => {
                setSelectedExamId(examId);
                setGuruMenuId('print');
              }}
            />
          )}

          {guruMenuId === 'print' && (
            <ErrorBoundary moduleName="Generator PDF LJK">
              <LjkPrintPreview
                exams={teacherExams}
                selectedExamId={effectiveExamId}
                onSelectExam={setSelectedExamId}
                onChangePaperSize={(examId, paperSize: PaperSizeOption) => {
                  let updatedExam: ExamConfig | undefined;
                  updateDatabase((prev) => ({
                    ...prev,
                    exams: prev.exams.map((e) => {
                      if (e.id === examId) {
                        updatedExam = { ...e, paperSize, updatedAt: new Date().toISOString() };
                        return updatedExam;
                      }
                      return e;
                    }),
                  }));
                  if (updatedExam) {
                    void saveExamToHybridCloud(
                      activeSyncAuthRef.current,
                      updatedExam,
                      undefined,
                      { queueIfUnauthenticated: Boolean(session) }
                    ).catch((err) => console.warn('Hybrid paper size sync error:', err));
                  }
                }}
                school={db.schoolSettings}
              />
            </ErrorBoundary>
          )}

          {guruMenuId === 'scanner' && (
            <ErrorBoundary moduleName="Kamera & Pemindai OMR">
              <OmrScanner
                session={session}
                exams={teacherExams}
                selectedExamId={effectiveExamId}
                onSelectExam={setSelectedExamId}
                students={db.students}
                existingResults={teacherResults}
                school={db.schoolSettings}
                onSaveScanResult={handleSaveScanResult}
              />
            </ErrorBoundary>
          )}

          {guruMenuId === 'results' && (
            <ErrorBoundary moduleName="Rekap Nilai & Generator PDF/Excel">
              <ResultsAnalytics
                exams={teacherExams}
                selectedExamId={effectiveExamId}
                onSelectExam={setSelectedExamId}
                scanResults={teacherResults}
                school={db.schoolSettings}
                onDeleteResult={handleDeleteScanResult}
                onGoogleSheetExported={handleGoogleSheetExported}
              />
            </ErrorBoundary>
          )}
        </AppShell>
      )}
    </ErrorBoundary>
  );
}
