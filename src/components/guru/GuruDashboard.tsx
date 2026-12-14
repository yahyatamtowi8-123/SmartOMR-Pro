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
    <div className="space-y-8">
      {/* Greeting & Quick CTA */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Selamat Datang Kembali
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
            Halo, {session.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola kunci jawaban ujian, cetak LJK A4, dan pindai lembar jawaban siswa secara instan.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onStartNewExam}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <FilePlus2 className="h-4 w-4 text-emerald-700" />
            + Buat Ujian Baru
          </button>
          <button
            type="button"
            onClick={() => onNavigate('scanner', exams[0]?.id)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
          >
            <Camera className="h-4 w-4" />
            Mulai Pindai LJK
          </button>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Ujian Saya
            </span>
            <ClipboardList className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900">
            {exams.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Paket ujian &amp; kunci jawaban</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              LJK Terpindai
            </span>
            <CheckCircle2 className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900">
            {totalScans}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {passedCount} tuntas · {Math.max(0, totalScans - passedCount)} remedial
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Rata-Rata Nilai
            </span>
            <BarChart3 className="h-5 w-5 text-emerald-700" />
          </div>
          <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900">
            {avgScore}
          </p>
          <p className="mt-1 text-xs text-slate-500">Dari seluruh hasil koreksi Anda</p>
        </div>
      </div>

      {/* Exam Scan Progress List */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            Progres Pemindaian per Ujian
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('exams')}
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Lihat Semua Ujian
          </button>
        </div>

        {exams.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm text-slate-600">
              Anda belum memiliki ujian. Buat ujian pertama untuk mencetak LJK dan mulai memindai.
            </p>
            <button
              type="button"
              onClick={onStartNewExam}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
            >
              <FilePlus2 className="h-4 w-4" />
              Buat Ujian Pertama
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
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
                  className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-slate-900">{exam.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      <span>{exam.subject}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>Kelas {exam.targetClasses.join(', ') || '-'}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{exam.questionCount} soal</span>
                    </p>
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="h-2 flex-1 max-w-xs overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs tabular-nums text-slate-600">
                        {scannedForExam} / {targetCount || '?'} siswa ({pct}%)
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('print', exam.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Cetak LJK
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('scanner', exam.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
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
