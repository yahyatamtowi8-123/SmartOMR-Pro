import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
    },
    [updateDatabase]
  );

  // Validate active session against database user status
  useEffect(() => {
    if (!session) return;
    const validUser = db.users.find((u) => u.id === session.userId && u.isActive);
    if (!validUser) {
      setSession(null);
      saveSessionSafely(null);
    }
  }, [db.users, session]);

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

  const handleLogout = () => {
    setSession(null);
    saveSessionSafely(null);
    setOpenCreateExam(false);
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
  };

  const handleDeleteTeacher = (userId: string) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => {
      const target = prev.users.find((u) => u.id === userId);
      return {
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
        activities: target
          ? appendActivity(prev, session, `Menghapus akun guru ${target.fullName}`)
          : prev.activities,
      };
    });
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
  };

  const handleBulkUpsertStudents = (incoming: Omit<StudentRecord, 'id'>[]) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => {
      const mapByNisn = new Map<string, StudentRecord>();
      for (const s of prev.students) {
        mapByNisn.set(s.nisn, s);
      }
      incoming.forEach((item, idx) => {
        const existing = mapByNisn.get(item.nisn);
        if (existing) {
          mapByNisn.set(item.nisn, { ...existing, ...item });
        } else {
          mapByNisn.set(item.nisn, {
            id: `std-${Date.now()}-${idx}`,
            ...item,
          });
        }
      });
      return {
        ...prev,
        students: Array.from(mapByNisn.values()),
        activities: appendActivity(
          prev,
          session,
          `Mengimpor ${incoming.length} data siswa ke Master Data`
        ),
      };
    });
  };

  const handleDeleteStudent = (studentId: string) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => ({
      ...prev,
      students: prev.students.filter((s) => s.id !== studentId),
    }));
  };

  const handlePromoteOrDeleteClass = (
    sourceClass: string,
    action: 'promote' | 'delete',
    targetClass?: string
  ) => {
    if (!session || session.role !== 'admin') return;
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
  };

  const handleSaveSchoolSettings = (updated: SchoolSettings) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => ({
      ...prev,
      schoolSettings: updated,
      activities: appendActivity(prev, session, 'Memperbarui identitas sekolah dan kalibrasi sistem'),
    }));
  };

  const handleUpdateAdminCredentials = (
    username: string,
    password: string,
    fullName: string
  ) => {
    if (!session || session.role !== 'admin') return;
    updateDatabase((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === session.userId ? { ...u, username, password, fullName } : u
      ),
    }));
    const updatedSession = { ...session, username, fullName };
    setSession(updatedSession);
    saveSessionSafely(updatedSession);
  };

  const handleRestoreDatabase = (nextDb: AppDatabase) => {
    saveDatabaseSafely(nextDb);
    setDb(nextDb);
    setSelectedExamId(nextDb.exams[0]?.id ?? '');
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
  };

  const handleDeleteExam = (examId: string) => {
    if (!session || session.role !== 'guru') return;
    updateDatabase((prev) => ({
      ...prev,
      exams: prev.exams.filter((e) => e.id !== examId),
      scanResults: prev.scanResults.filter((r) => r.examId !== examId),
    }));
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
  };

  const handleDeleteScanResult = (resultId: string) => {
    if (!session || session.role !== 'guru') return;
    updateDatabase((prev) => ({
      ...prev,
      scanResults: prev.scanResults.filter((r) => r.id !== resultId),
    }));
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
          onUpdateAppearance={handleUpdateAppearance}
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
                  updateDatabase((prev) => ({
                    ...prev,
                    exams: prev.exams.map((e) =>
                      e.id === examId ? { ...e, paperSize, updatedAt: new Date().toISOString() } : e
                    ),
                  }));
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
              />
            </ErrorBoundary>
          )}
        </AppShell>
      )}
    </ErrorBoundary>
  );
}
