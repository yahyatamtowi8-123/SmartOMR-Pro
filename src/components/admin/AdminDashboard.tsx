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
      label: 'Total Guru Terdaftar',
      value: teachers.length,
      sub: `${activeTeachers} akun aktif`,
      icon: <Users className="h-5 w-5 text-indigo-700" />,
      target: 'teachers',
    },
    {
      label: 'Total Siswa Aktif',
      value: db.students.length,
      sub: 'Database NISN 10-digit',
      icon: <GraduationCap className="h-5 w-5 text-indigo-700" />,
      target: 'students',
    },
    {
      label: 'Total Kelas',
      value: distinctClasses.length,
      sub: distinctClasses.slice(0, 3).join(', ') || 'Belum ada kelas',
      icon: <Layers className="h-5 w-5 text-indigo-700" />,
      target: 'students',
    },
    {
      label: 'Total Ujian Dilaksanakan',
      value: db.exams.length,
      sub: `${db.scanResults.length} lembar jawaban terpindai`,
      icon: <ClipboardCheck className="h-5 w-5 text-indigo-700" />,
      target: 'settings',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Dashboard Admin &amp; Monitoring Sekolah
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan master data sekolah, akun pendidik, dan aktivitas koreksi LJK seluruh guru.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('teachers')}
            className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-800 whitespace-nowrap"
          >
            Kelola Akun Guru
          </button>
          <button
            type="button"
            onClick={() => onNavigate('students')}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Master Data Siswa
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.target)}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-indigo-300 hover:bg-slate-50/40"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {item.label}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50">
                {item.icon}
              </span>
            </div>
            <div className="mt-3">
              <p className="font-mono text-3xl font-bold tabular-nums text-slate-900">
                {item.value}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">{item.sub}</p>
            </div>
          </button>
        ))}
      </div>

      {/* Two-Column Monitoring */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Activities */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <Activity className="h-5 w-5 text-indigo-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Aktivitas Pemindaian &amp; Sistem Terbaru
              </h2>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {db.activities.length} catatan
            </span>
          </div>

          {db.activities.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Belum ada aktivitas pemindaian LJK tercatat.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {db.activities.slice(0, 8).map((act) => (
                <li key={act.id} className="flex items-start justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{act.description}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span>{act.actorName}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{act.actorRole === 'admin' ? 'Administrator' : 'Guru'}</span>
                    </p>
                  </div>
                  <time className="shrink-0 font-mono text-xs tabular-nums text-slate-400">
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
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <BookOpen className="h-5 w-5 text-indigo-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Daftar Ujian Guru
              </h2>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {db.exams.length} paket ujian
            </span>
          </div>

          {db.exams.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Belum ada ujian yang dibuat oleh guru.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {db.exams.slice(0, 6).map((ex) => {
                const scanCount = db.scanResults.filter((r) => r.examId === ex.id).length;
                return (
                  <div key={ex.id} className="py-3.5">
                    <p className="truncate text-sm font-semibold text-slate-900">{ex.name}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span>{ex.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ex.teacherName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-indigo-700">
                        {scanCount} LJK terpindai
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
