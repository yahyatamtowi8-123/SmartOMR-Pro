import React from 'react';
import {
  BarChart3,
  Camera,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  Printer,
} from 'lucide-react';
import { AuthSession, ExamConfig, ScanResult, StudentRecord } from '../../types/omr';

interface GuruDashboardProps {
  session: AuthSession;
  exams: ExamConfig[];
  scanResults: ScanResult[];
  students: StudentRecord[];
  onNavigate: (menuId: string, examId?: string) => void;
  onStartNewExam: () => void;
}

export const GuruDashboard: React.FC<GuruDashboardProps> = ({
  session,
  exams,
  scanResults,
  students,
  onNavigate,
  onStartNewExam,
}) => {
  const totalScans = scanResults.length;
  const avgScore =
    totalScans > 0
      ? Math.round(
          (scanResults.reduce((acc, r) => acc + r.finalScore, 0) / totalScans) * 10
        ) / 10
      : 0;
  const passedCount = scanResults.filter((r) => r.passed).length;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Greeting & Quick CTA */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--app-accent-text)] sm:text-xs">
            Selamat Datang Kembali
          </p>
          <h1 className="mt-0.5 font-display text-lg font-bold text-slate-900 sm:mt-1 sm:text-2xl dark:text-white">
            Halo, {session.fullName}
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
            Kelola kunci jawaban, cetak LJK, dan pindai lembar jawaban siswa secara instan.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={onStartNewExam}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 sm:px-4 sm:py-2.5 sm:text-sm whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <FilePlus2 className="h-4 w-4 text-[var(--app-accent-text)]" />
            Buat Ujian
          </button>
          <button
            type="button"
            onClick={() => onNavigate('scanner', exams[0]?.id)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] sm:px-4 sm:py-2.5 sm:text-sm whitespace-nowrap"
          >
            <Camera className="h-4 w-4" />
            Pindai LJK
          </button>
        </div>
      </div>

      {/* Compact Mobile 2+1 KPI Metrics */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs dark:text-slate-400">
              Ujian Saya
            </span>
            <ClipboardList className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 sm:mt-3 sm:text-3xl dark:text-white">
            {exams.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 sm:mt-1 sm:text-xs dark:text-slate-400">
            Paket ujian aktif
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs dark:text-slate-400">
              LJK Terpindai
            </span>
            <CheckCircle2 className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 sm:mt-3 sm:text-3xl dark:text-white">
            {totalScans}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 sm:mt-1 sm:text-xs dark:text-slate-400">
            {passedCount} tuntas · {Math.max(0, totalScans - passedCount)} remedial
          </p>
        </div>

        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-3.5 sm:col-span-1 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs dark:text-slate-400">
              Rata-Rata Nilai
            </span>
            <BarChart3 className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 sm:mt-3 sm:text-3xl dark:text-white">
            {avgScore}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 sm:mt-1 sm:text-xs dark:text-slate-400">
            Dari seluruh hasil koreksi
          </p>
        </div>
      </div>

      {/* Exam Scan Progress List */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
          <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
            Progres Pemindaian per Ujian
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('exams')}
            className="text-xs font-semibold text-[var(--app-accent-text)] hover:underline"
          >
            Semua Ujian
          </button>
        </div>

        {exams.length === 0 ? (
          <div className="py-8 text-center sm:py-10">
            <p className="text-xs text-slate-600 sm:text-sm dark:text-slate-400">
              Anda belum memiliki ujian. Buat ujian pertama untuk mencetak LJK dan mulai memindai.
            </p>
            <button
              type="button"
              onClick={onStartNewExam}
              className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:text-sm"
            >
              <FilePlus2 className="h-4 w-4" />
              Buat Ujian Pertama
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {exams.map((exam) => {
              const targetCount = students.filter((s) =>
                exam.targetClasses.includes(s.className)
              ).length;
              const scannedForExam = scanResults.filter((r) => r.examId === exam.id).length;
              const pct =
                targetCount > 0 ? Math.min(100, Math.round((scannedForExam / targetCount) * 100)) : 0;

              return (
                <div
                  key={exam.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:py-4"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {exam.name}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                      <span>{exam.subject}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>Kelas {exam.targetClasses.join(', ') || '-'}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{exam.questionCount} soal</span>
                    </p>
                    <div className="mt-2 flex items-center gap-2.5 sm:mt-2.5 sm:gap-3">
                      <div className="h-1.5 max-w-xs flex-1 overflow-hidden rounded-full bg-slate-100 sm:h-2 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-[var(--app-accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-slate-600 sm:text-xs dark:text-slate-400">
                        {scannedForExam}/{targetCount || '?'} ({pct}%)
                      </span>
                    </div>
                  </div>

                  <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
                    <button
                      type="button"
                      onClick={() => onNavigate('print', exam.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Cetak LJK
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('scanner', exam.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Pindai LJK
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
