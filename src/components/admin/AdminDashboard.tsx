import React from 'react';
import {
  Activity,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  Layers,
  Users,
} from 'lucide-react';
import { AppDatabase } from '../../types/omr';

interface AdminDashboardProps {
  db: AppDatabase;
  onNavigate: (menuId: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ db, onNavigate }) => {
  const teachers = db.users.filter((u) => u.role === 'guru');
  const activeTeachers = teachers.filter((u) => u.isActive).length;
  const distinctClasses = Array.from(new Set(db.students.map((s) => s.className))).sort();

  const stats = [
    {
      label: 'Guru Terdaftar',
      value: teachers.length,
      sub: `${activeTeachers} akun aktif`,
      icon: <Users className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />,
      target: 'teachers',
    },
    {
      label: 'Siswa Aktif',
      value: db.students.length,
      sub: 'Database NISN',
      icon: <GraduationCap className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />,
      target: 'students',
    },
    {
      label: 'Total Kelas',
      value: distinctClasses.length,
      sub: distinctClasses.slice(0, 3).join(', ') || 'Belum ada kelas',
      icon: <Layers className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />,
      target: 'students',
    },
    {
      label: 'Paket Ujian',
      value: db.exams.length,
      sub: `${db.scanResults.length} LJK terpindai`,
      icon: <ClipboardCheck className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />,
      target: 'settings',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-2xl dark:text-white">
            Dashboard Admin &amp; Monitoring Sekolah
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
            Ringkasan master data sekolah, akun pendidik, dan aktivitas koreksi LJK.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate('teachers')}
            className="rounded-lg bg-[var(--app-accent)] px-3 py-2 text-center text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] sm:px-4 sm:text-sm whitespace-nowrap"
          >
            Kelola Akun Guru
          </button>
          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-center text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:px-4 sm:text-sm whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Master Siswa
          </button>
        </div>
      </div>

      {/* Compact 2-Column Mobile KPI Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        {stats.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.target)}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-[var(--app-accent)]/50 hover:bg-slate-50/40 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs dark:text-slate-400">
                {item.label}
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] sm:h-9 sm:w-9">
                {item.icon}
              </span>
            </div>
            <div className="mt-2 sm:mt-3">
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl dark:text-white">
                {item.value}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500 sm:mt-1 sm:text-xs dark:text-slate-400">
                {item.sub}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* Two-Column Monitoring */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        {/* Recent Activities */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
              <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Aktivitas Terbaru
              </h2>
            </div>
            <span className="text-[11px] font-medium text-slate-500 sm:text-xs">
              {db.activities.length} catatan
            </span>
          </div>

          {db.activities.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 sm:py-8 sm:text-sm">
              Belum ada aktivitas pemindaian LJK tercatat.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {db.activities.slice(0, 6).map((act) => (
                <li key={act.id} className="flex items-start justify-between gap-3 py-2.5 sm:py-3.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 sm:text-sm dark:text-slate-100">
                      {act.description}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">
                      <span>{act.actorName}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{act.actorRole === 'admin' ? 'Administrator' : 'Guru'}</span>
                    </p>
                  </div>
                  <time className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400 sm:text-xs">
                    {new Date(act.timestamp).toLocaleDateString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Active Exams Summary */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
              <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Daftar Ujian Guru
              </h2>
            </div>
            <span className="text-[11px] font-medium text-slate-500 sm:text-xs">
              {db.exams.length} paket
            </span>
          </div>

          {db.exams.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 sm:py-8 sm:text-sm">
              Belum ada ujian yang dibuat oleh guru.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {db.exams.slice(0, 6).map((ex) => {
                const scanCount = db.scanResults.filter((r) => r.examId === ex.id).length;
                return (
                  <div key={ex.id} className="py-2.5 sm:py-3.5">
                    <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
                      {ex.name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 sm:mt-1 sm:text-xs">
                      <span>{ex.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ex.teacherName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-[var(--app-accent-text)]">
                        {scanCount} LJK
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
