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
  SyncScope,
  deleteExamFromScope,
  deleteScanResultFromScope,
  deleteStudentFromScope,
  deleteStudentsBatchFromScope,
  deleteTeacherFromScope,
  ensureScopeMeta,
  loadScopeFromFirestore,
  normalizeEmailKey,
  resolveActiveScope,
  saveAppearanceToScope,
  saveExamToScope,
  saveScanResultToScope,
  saveSheetLinkToScope,
  saveStudentToScope,
  saveStudentsBatchToScope,
  saveTeacherToScope,
  subscribeToCloudScope,
  syncAllToScope,
} from './services/firestoreSync';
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
  const [authReady, setAuthReady] = useState(false);
  const [syncScope, setSyncScope] = useState<SyncScope | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  const dbRef = useRef(db);
  dbRef.current = db;
  const syncScopeRef = useRef<SyncScope | null>(syncScope);
  syncScopeRef.current = syncScope;
  const appearanceTimerRef = useRef<number | null>(null);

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

  const appendActivity = (
    prev: AppDatabase,
    actor: Pick<AuthSession, 'fullName' | 'role'>,
    description: string
  ): ActivityLog[] => {
    const entry: ActivityLog = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorName: actor.fullName,
      actorRole: actor.role,
      description,
      timestamp: new Date().toISOString(),
    };
    return [entry, ...prev.activities].slice(0, 40);
  };

  const activeAppearance: AppearanceSettings = db.appearance ?? DEFAULT_APPEARANCE;

  useEffect(() => {
    applyAppearanceToDocument(activeAppearance);
  }, [activeAppearance]);

  const handleUpdateAppearance = useCallback(
    (nextAppearance: AppearanceSettings) => {
      updateDatabase((prev) => ({
        ...prev,
        appearance: nextAppearance,
      }));
      if (appearanceTimerRef.current) {
        window.clearTimeout(appearanceTimerRef.current);
      }
      appearanceTimerRef.current = window.setTimeout(() => {
        const activeScope = syncScopeRef.current;
        if (activeScope) {
          void saveAppearanceToScope(
            activeScope,
            dbRef.current.schoolSettings,
            nextAppearance
          ).catch((err) => console.error('Firestore appearance sync error:', err));
        }
      }, 900);
    },
    [updateDatabase]
  );

  // Automatic real-time cloud subscription & cross-device login restoration
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      setSyncScope(null);
      return;
    }

    let cancelled = false;
    let unsubCloud: (() => void) | undefined;

    const startRealtimeSync = async () => {
      const scope = await resolveActiveScope(
        firebaseUser.uid,
        firebaseUser.email,
        firebaseUser.emailVerified
      );
      if (cancelled) return;
      setSyncScope(scope);

      // Automatically enter portal when persisted Firebase session is active (no manual re-login)
      setSession((prevSession) => {
        if (prevSession) return prevSession;
        const currentDb = dbRef.current;
        const emailLower = normalizeEmailKey(firebaseUser.email);
        const matchedByGoogle = emailLower
          ? currentDb.users.find(
              (u) => u.isActive && normalizeEmailKey(u.googleEmail) === emailLower
            )
          : undefined;
        const matchedUser =
          matchedByGoogle ??
          currentDb.users.find(
            (u) => u.isActive && (scope.isAdmin ? u.role === 'admin' : u.role === 'guru')
          ) ??
          currentDb.users[0];

        if (!matchedUser) return prevSession;
        const autoSession: AuthSession = {
          userId: matchedUser.id,
          username: firebaseUser.email ?? matchedUser.username,
          role: scope.isAdmin ? 'admin' : matchedUser.role,
          fullName: firebaseUser.displayName || matchedUser.fullName,
          nip: matchedUser.nip,
          loggedInAt: new Date().toISOString(),
        };
        saveSessionSafely(autoSession);
        return autoSession;
      });

      let cloudHasWorkspace = false;
      try {
        const existing = await loadScopeFromFirestore(scope);
        if (cancelled) return;
        cloudHasWorkspace = existing.hasWorkspace;
        if (!existing.hasWorkspace && (scope.kind === 'workspace' || scope.isAdmin)) {
          await syncAllToScope(scope, dbRef.current);
          cloudHasWorkspace = true;
        }
      } catch (err) {
        console.error('Initial cloud sync check warning:', err);
      }

      if (cancelled) return;

      unsubCloud = subscribeToCloudScope(scope, {
        onWorkspaceMeta: (meta) => {
          if (!meta.exists) return;
          cloudHasWorkspace = true;
          updateDatabase((prev) => ({
            ...prev,
            schoolSettings: meta.schoolSettings
              ? { ...prev.schoolSettings, ...meta.schoolSettings }
              : prev.schoolSettings,
            appearance: meta.appearance
              ? {
                  ...(prev.appearance ?? DEFAULT_APPEARANCE),
                  ...meta.appearance,
                  customBackgroundImageDataUrl:
                    prev.appearance?.customBackgroundImageDataUrl,
                }
              : prev.appearance,
          }));
        },
        onTeachers: (cloudTeachers) => {
          if (!cloudHasWorkspace && cloudTeachers.length === 0) return;
          updateDatabase((prev) => {
            const localById = new Map(prev.users.map((u) => [u.id, u]));
            const merged = cloudTeachers.map((ct) => {
              const local = localById.get(ct.id);
              return {
                ...ct,
                password: local?.password || (ct.role === 'admin' ? 'admin123' : 'guru123'),
                createdAt: local?.createdAt || ct.createdAt,
              };
            });
            const hasAdmin = merged.some((u) => u.role === 'admin');
            const fallbackAdmin = prev.users.find((u) => u.role === 'admin');
            return {
              ...prev,
              users: hasAdmin || !fallbackAdmin ? merged : [fallbackAdmin, ...merged],
            };
          });
        },
        onStudents: (cloudStudents) => {
          if (!cloudHasWorkspace && cloudStudents.length === 0) return;
          updateDatabase((prev) => ({
            ...prev,
            students: cloudStudents,
          }));
        },
        onExams: (cloudExams) => {
          if (!cloudHasWorkspace && cloudExams.length === 0) return;
          updateDatabase((prev) => ({
            ...prev,
            exams: cloudExams,
          }));
        },
        onScanResults: (cloudResults) => {
          if (!cloudHasWorkspace && cloudResults.length === 0) return;
          updateDatabase((prev) => ({
            ...prev,
            scanResults: cloudResults,
          }));
        },
        onError: (msg) => {
          console.warn('Cloud real-time listener notice:', msg);
        },
      });
    };

    void startRealtimeSync();

    return () => {
      cancelled = true;
      if (unsubCloud) unsubCloud();
    };
  }, [authReady, firebaseUser, updateDatabase]);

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

  const handleLoginSuccess = (user: UserAccount) => {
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
  };

  const applyCloudLoad = useCallback(
    async (scope: SyncScope) => {
      const cloud = await loadScopeFromFirestore(scope);
      if (!cloud.hasWorkspace) return false;
      updateDatabase((prev) => {
        const localById = new Map(prev.users.map((u) => [u.id, u]));
        const mergedUsers =
          cloud.teachers.length > 0
            ? cloud.teachers.map((ct) => {
                const local = localById.get(ct.id);
                return {
                  ...ct,
                  password: local?.password || (ct.role === 'admin' ? 'admin123' : 'guru123'),
                  createdAt: local?.createdAt || ct.createdAt,
                };
              })
            : prev.users;
        return {
          ...prev,
          users: mergedUsers,
          schoolSettings: cloud.schoolSettings
            ? { ...prev.schoolSettings, ...cloud.schoolSettings }
            : prev.schoolSettings,
          appearance: cloud.appearance
            ? {
                ...(prev.appearance ?? DEFAULT_APPEARANCE),
                ...cloud.appearance,
                customBackgroundImageDataUrl:
                  prev.appearance?.customBackgroundImageDataUrl,
              }
            : prev.appearance,
          students: cloud.students,
          exams: cloud.exams,
          scanResults: cloud.scanResults,
        };
      });
      return true;
    },
    [updateDatabase]
  );

  const handleGoogleLogin = async () => {
    const { user } = await googleSignIn();
    const scope = await resolveActiveScope(user.uid, user.email, user.emailVerified);
    const emailLower = normalizeEmailKey(user.email);
    const matchedByGoogle = emailLower
      ? db.users.find((u) => u.isActive && normalizeEmailKey(u.googleEmail) === emailLower)
      : undefined;
    const matchedUser =
      matchedByGoogle ??
      db.users.find((u) => u.isActive && (scope.isAdmin ? u.role === 'admin' : u.role === 'guru')) ??
      db.users[0];

    if (matchedUser) {
      const displaySession: AuthSession = {
        userId: matchedUser.id,
        username: user.email ?? matchedUser.username,
        role: scope.isAdmin ? 'admin' : matchedUser.role,
        fullName: user.displayName || matchedUser.fullName,
        nip: matchedUser.nip,
        loggedInAt: new Date().toISOString(),
      };
      setSession(displaySession);
      saveSessionSafely(displaySession);
      setAdminMenuId('dashboard');
      setGuruMenuId('dashboard');
      setOpenCreateExam(false);
    }

    setSyncScope(scope);
    setFirebaseUser(user);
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
    if (!firebaseUser) return;
    setCloudBusy(true);
    setCloudNotice(null);
    try {
      const scope =
        syncScope ??
        (await resolveActiveScope(firebaseUser.uid, firebaseUser.email, firebaseUser.emailVerified));
      const count = await syncAllToScope(scope, db);
      setCloudNotice(`Berhasil menyinkronkan ${count} data ke cloud.`);
    } catch (err) {
      setCloudNotice(err instanceof Error ? err.message : 'Gagal menyimpan data ke cloud.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudPull = async () => {
    if (!firebaseUser) return;
    setCloudBusy(true);
    setCloudNotice(null);
    try {
      const scope =
        syncScope ??
        (await resolveActiveScope(firebaseUser.uid, firebaseUser.email, firebaseUser.emailVerified));
      const loaded = await applyCloudLoad(scope);
      setCloudNotice(
        loaded
          ? 'Data berhasil dimuat dari cloud.'
          : 'Belum ada data tersimpan di cloud untuk akun ini.'
      );
    } catch (err) {
      setCloudNotice(err instanceof Error ? err.message : 'Gagal memuat data dari cloud.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleLogout = () => {
    setSession(null);
    saveSessionSafely(null);
    setOpenCreateExam(false);
    void logoutFirebase();
  };

  const handleSafeRecover = async () => {
    const fresh = await resetAllStorageToFactory();
    setDb(fresh);
    setSession(null);
    setStorageWarning('Data aplikasi berhasil dipulihkan ke kondisi awal yang aman.');
  };

  // Admin Handlers
  const handleSaveTeacher = (teacher: UserAccount, isNew: boolean) => {
    if (!session || session.role !== 'admin') return;
    const prevTeacher = dbRef.current.users.find((u) => u.id === teacher.id);
    updateDatabase((prev) => ({
      ...prev,
      users: isNew
        ? [...prev.users, teacher]
        : prev.users.map((u) => (u.id === teacher.id ? teacher : u)),
      activities: appendActivity(
        prev,
        session,
        `${isNew ? 'Menambahkan' : 'Memperbarui'} akun guru ${teacher.fullName}`
      ),
    }));
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void saveTeacherToScope(
        activeScope,
        dbRef.current.schoolSettings,
        teacher,
        prevTeacher?.googleEmail
      ).catch((err) => console.error('Firestore teacher sync error:', err));
    }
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
    const activeScope = syncScopeRef.current;
    if (activeScope && target) {
      void deleteTeacherFromScope(activeScope, userId, target.googleEmail).catch((err) =>
        console.error('Firestore teacher delete error:', err)
      );
    }
  };

  const handleSaveStudent = (student: StudentRecord, isNew: boolean) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => ({
      ...prev,
      students: isNew
        ? [...prev.students, student]
        : prev.students.map((s) => (s.id === student.id ? student : s)),
      activities: appendActivity(
        prev,
        session,
        `${isNew ? 'Menambahkan' : 'Memperbarui'} data siswa ${student.name} (${student.nisn})`
      ),
    }));
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void saveStudentToScope(activeScope, dbRef.current.schoolSettings, student).catch((err) =>
        console.error('Firestore student sync error:', err)
      );
    }
  };

  const handleBulkUpsertStudents = (
    incoming: Omit<StudentRecord, 'id'>[],
    sheetMeta?: { spreadsheetId: string; title: string; sheetTitle: string }
  ) => {
    if (!session || session.role !== 'admin') return;
    const upsertedList: StudentRecord[] = [];
    updateDatabase((prev) => {
      const mapByNisn = new Map<string, StudentRecord>();
      for (const s of prev.students) {
        mapByNisn.set(s.nisn, s);
      }
      incoming.forEach((item, idx) => {
        const existing = mapByNisn.get(item.nisn);
        if (existing) {
          const updated = { ...existing, ...item };
          mapByNisn.set(item.nisn, updated);
          upsertedList.push(updated);
        } else {
          const created = {
            id: `std-${Date.now()}-${idx}`,
            ...item,
          };
          mapByNisn.set(item.nisn, created);
          upsertedList.push(created);
        }
      });
      return {
        ...prev,
        students: Array.from(mapByNisn.values()),
        activities: appendActivity(
          prev,
          session,
          sheetMeta
            ? `Mengimpor ${incoming.length} siswa dari Google Sheets "${sheetMeta.title}"`
            : `Mengimpor ${incoming.length} data siswa ke Master Data`
        ),
      };
    });
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      if (sheetMeta) {
        void saveSheetLinkToScope(activeScope, dbRef.current.schoolSettings, {
          id: `link_students_${sheetMeta.spreadsheetId}`,
          spreadsheetId: sheetMeta.spreadsheetId,
          title: sheetMeta.title,
          sheetTitle: sheetMeta.sheetTitle,
          kind: 'students',
        }).catch((err) => console.error('Firestore sheet link error:', err));
      }
      void saveStudentsBatchToScope(
        activeScope,
        dbRef.current.schoolSettings,
        upsertedList.slice(0, 400)
      ).catch((err) => console.error('Firestore bulk student sync error:', err));
    }
  };

  const handleDeleteStudent = (studentId: string) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => ({
      ...prev,
      students: prev.students.filter((s) => s.id !== studentId),
    }));
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void deleteStudentFromScope(activeScope, studentId).catch((err) =>
        console.error('Firestore student delete error:', err)
      );
    }
  };

  const handlePromoteOrDeleteClass = (
    sourceClass: string,
    action: 'promote' | 'delete',
    targetClass?: string
  ) => {
    if (!session || session.role !== 'admin') return;
    const affected = dbRef.current.students.filter((s) => s.className === sourceClass);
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
      activities: appendActivity(
        prev,
        session,
        action === 'delete'
          ? `Menghapus seluruh siswa di kelas ${sourceClass}`
          : `Memindahkan siswa kelas ${sourceClass} ke ${targetClass}`
      ),
    }));
    const activeScope = syncScopeRef.current;
    if (activeScope && affected.length > 0) {
      if (action === 'delete') {
        void deleteStudentsBatchFromScope(
          activeScope,
          affected.map((s) => s.id)
        ).catch((err) => console.error('Firestore class delete error:', err));
      } else if (targetClass) {
        void saveStudentsBatchToScope(
          activeScope,
          dbRef.current.schoolSettings,
          affected.map((s) => ({ ...s, className: targetClass }))
        ).catch((err) => console.error('Firestore class promote error:', err));
      }
    }
  };

  const handleSaveSchoolSettings = (updated: SchoolSettings) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => ({
      ...prev,
      schoolSettings: updated,
      activities: appendActivity(prev, session, 'Memperbarui identitas sekolah dan kalibrasi sistem'),
    }));
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void ensureScopeMeta(activeScope, updated, dbRef.current.appearance).catch((err) =>
        console.error('Firestore school settings sync error:', err)
      );
    }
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

    const activeScope = syncScopeRef.current;
    if (activeScope && currentUser) {
      void saveTeacherToScope(
        activeScope,
        dbRef.current.schoolSettings,
        { ...currentUser, username, password, fullName },
        currentUser.googleEmail
      ).catch((err) => console.error('Firestore admin credentials sync error:', err));
    }
  };

  const handleRestoreDatabase = (nextDb: AppDatabase) => {
    saveDatabaseSafely(nextDb);
    setDb(nextDb);
    setSelectedExamId(nextDb.exams[0]?.id ?? '');
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void syncAllToScope(activeScope, nextDb).catch((err) =>
        console.error('Firestore restore sync error:', err)
      );
    }
  };

  const handleFactoryReset = async () => {
    const fresh = await resetAllStorageToFactory();
    setDb(fresh);
    setSelectedExamId(fresh.exams[0]?.id ?? '');
    setSession(null);
  };

  // Guru Handlers
  const handleSaveExam = (exam: ExamConfig, isNew: boolean) => {
    if (!session || session.role !== 'guru') return;
    updateDatabase((prev) => ({
      ...prev,
      exams: isNew
        ? [exam, ...prev.exams]
        : prev.exams.map((e) => (e.id === exam.id ? exam : e)),
      activities: appendActivity(
        prev,
        session,
        `${isNew ? 'Membuat' : 'Memperbarui'} ujian ${exam.name} (${exam.subject})`
      ),
    }));
    setSelectedExamId(exam.id);
    setOpenCreateExam(false);
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void saveExamToScope(activeScope, dbRef.current.schoolSettings, exam).catch((err) =>
        console.error('Firestore exam sync error:', err)
      );
    }
  };

  const handleDeleteExam = (examId: string) => {
    if (!session || session.role !== 'guru') return;
    const relatedResults = dbRef.current.scanResults.filter((r) => r.examId === examId);
    updateDatabase((prev) => ({
      ...prev,
      exams: prev.exams.filter((e) => e.id !== examId),
      scanResults: prev.scanResults.filter((r) => r.examId !== examId),
    }));
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void deleteExamFromScope(activeScope, examId).catch((err) =>
        console.error('Firestore exam delete error:', err)
      );
      relatedResults.forEach((r) => {
        void deleteScanResultFromScope(activeScope, r.id).catch((err) =>
          console.error('Firestore cascade scan delete error:', err)
        );
      });
    }
  };

  const handleSaveScanResult = (result: ScanResult, replaceExistingId?: string) => {
    if (!session || session.role !== 'guru') return;
    updateDatabase((prev) => {
      const nextResults = replaceExistingId
        ? prev.scanResults.map((r) => (r.id === replaceExistingId ? result : r))
        : [result, ...prev.scanResults];
      return {
        ...prev,
        scanResults: nextResults,
        activities: appendActivity(
          prev,
          session,
          `Memindai LJK ${result.studentName} (${result.nisn}) — Nilai ${result.finalScore}`
        ),
      };
    });
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      const parentExam = dbRef.current.exams.find((e) => e.id === result.examId);
      void saveScanResultToScope(
        activeScope,
        dbRef.current.schoolSettings,
        parentExam,
        result
      ).catch((err) => console.error('Firestore scan result sync error:', err));
    }
  };

  const handleDeleteScanResult = (resultId: string) => {
    if (!session || session.role !== 'guru') return;
    updateDatabase((prev) => ({
      ...prev,
      scanResults: prev.scanResults.filter((r) => r.id !== resultId),
    }));
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void deleteScanResultFromScope(activeScope, resultId).catch((err) =>
        console.error('Firestore scan delete error:', err)
      );
    }
  };

  const handleGoogleSheetExported = (
    examId: string,
    meta: { spreadsheetId: string; spreadsheetUrl: string; title: string }
  ) => {
    if (session) {
      updateDatabase((prev) => ({
        ...prev,
        activities: appendActivity(
          prev,
          session,
          `Mengirim rekap nilai ke Google Sheets "${meta.title}"`
        ),
      }));
    }
    const activeScope = syncScopeRef.current;
    if (activeScope) {
      void saveSheetLinkToScope(activeScope, dbRef.current.schoolSettings, {
        id: `link_results_${meta.spreadsheetId}`,
        spreadsheetId: meta.spreadsheetId,
        spreadsheetUrl: meta.spreadsheetUrl,
        title: meta.title,
        kind: 'results',
        examId,
      }).catch((err) => console.error('Firestore sheet link error:', err));
    }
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
            handleUpdateAppearance({
              ...activeAppearance,
              themeMode: activeAppearance.themeMode === 'dark' ? 'light' : 'dark',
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
          onLogout={handleLogout}
          firebaseUser={firebaseUser}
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

          {adminMenuId === 'settings' && currentTeacherAccount && (
            <SchoolSettingsPanel
              settings={db.schoolSettings}
              appearance={activeAppearance}
              adminUser={currentTeacherAccount}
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
          onLogout={handleLogout}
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
                  const activeScope = syncScopeRef.current;
                  if (activeScope && updatedExam) {
                    void saveExamToScope(
                      activeScope,
                      dbRef.current.schoolSettings,
                      updatedExam
                    ).catch((err) => console.error('Firestore paper size sync error:', err));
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
