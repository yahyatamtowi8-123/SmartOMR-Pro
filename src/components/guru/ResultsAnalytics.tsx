import React, { useState } from 'react';
import {
  BarChart3,
  Eye,
  FileSpreadsheet,
  FileText,
  Trash2,
  X,
} from 'lucide-react';
import { ExamConfig, ScanResult, SchoolSettings } from '../../types/omr';
import { exportExamReportToPdf, exportExamResultsToExcel } from '../../utils/exportGenerators';
import { computeExamSummary, computeItemAnalysis } from '../../utils/omrScoring';
import { loadScanImageFromIdb } from '../../utils/safeStorage';
import { GoogleSheetsExportModal } from '../GoogleSheetsExportModal';

interface ResultsAnalyticsProps {
  exams: ExamConfig[];
  selectedExamId: string;
  onSelectExam: (examId: string) => void;
  scanResults: ScanResult[];
  school: SchoolSettings;
  onDeleteResult: (resultId: string) => void;
  onGoogleSheetExported?: (examId: string, meta: { spreadsheetId: string; spreadsheetUrl: string; title: string }) => void;
  onGoogleAuthUpdated?: (token: string) => void;
}

export const ResultsAnalytics: React.FC<ResultsAnalyticsProps> = ({
  exams,
  selectedExamId,
  onSelectExam,
  scanResults,
  school,
  onDeleteResult,
  onGoogleSheetExported,
  onGoogleAuthUpdated,
}) => {
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;
  const [classFilter, setClassFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState<'gradebook' | 'items'>('gradebook');
  const [googleExportOpen, setGoogleExportOpen] = useState(false);
  const [previewModal, setPreviewModal] = useState<{
    result: ScanResult;
    imageUrl: string | null;
  } | null>(null);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm text-slate-600">
          Belum ada data ujian. Buat ujian dan pindai lembar jawaban untuk melihat rekap nilai.
        </p>
      </div>
    );
  }

  const examScans = scanResults.filter((r) => r.examId === activeExam.id);
  const availableClasses = Array.from(new Set(examScans.map((r) => r.className))).sort();
  const filteredScans = examScans
    .filter((r) => classFilter === 'ALL' || r.className === classFilter)
    .sort((a, b) => b.finalScore - a.finalScore);

  const summary = computeExamSummary(filteredScans);
  const itemAnalysis = computeItemAnalysis(activeExam, filteredScans);

  const handleOpenPreview = async (result: ScanResult) => {
    const imgUrl = result.imageId ? await loadScanImageFromIdb(result.imageId) : null;
    setPreviewModal({ result, imageUrl: imgUrl });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-2xl dark:text-white">
            Rekap Nilai &amp; Analisis Butir Soal
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
            Peringkat nilai, indeks kesukaran soal, pengecoh A–E, serta ekspor Sheets, Excel &amp; PDF.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            disabled={filteredScans.length === 0}
            onClick={() => setGoogleExportOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:px-4 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 sm:h-4 sm:w-4" />
            Google Sheets
          </button>
          <button
            type="button"
            disabled={filteredScans.length === 0}
            onClick={() =>
              exportExamResultsToExcel(activeExam, filteredScans, itemAnalysis, school)
            }
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:px-4 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--app-accent-text)] sm:h-4 sm:w-4" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={filteredScans.length === 0}
            onClick={() =>
              exportExamReportToPdf(activeExam, filteredScans, summary, itemAnalysis, school)
            }
            className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50 sm:col-span-1 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Ekspor Laporan Resmi (.pdf)
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <select
            value={activeExam.id}
            onChange={(e) => {
              onSelectExam(e.target.value);
              setClassFilter('ALL');
            }}
            aria-label="Pilih ujian"
            className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 sm:w-auto sm:max-w-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.subject})
              </option>
            ))}
          </select>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter kelas peserta"
            className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:w-auto dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="ALL">Semua Kelas ({examScans.length})</option>
            {availableClasses.map((c) => (
              <option key={c} value={c}>
                Kelas {c}
              </option>
            ))}
          </select>
        </div>

        <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:flex dark:bg-slate-800">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gradebook'}
            onClick={() => setActiveTab('gradebook')}
            className={`rounded-md px-3 py-1.5 text-center text-xs font-semibold ${
              activeTab === 'gradebook'
                ? 'bg-[var(--app-accent)] text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Daftar Nilai ({filteredScans.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'items'}
            onClick={() => setActiveTab('items')}
            className={`rounded-md px-3 py-1.5 text-center text-xs font-semibold ${
              activeTab === 'items'
                ? 'bg-[var(--app-accent)] text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Analisis Soal ({activeExam.questionCount})
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
            Peserta Terpindai
          </span>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl dark:text-white">
            {summary.totalScanned}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
            Rata-Rata Kelas
          </span>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl dark:text-white">
            {summary.averageScore}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
            Tertinggi / Terendah
          </span>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl dark:text-white">
            {summary.highestScore} / {summary.lowestScore}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
            Tuntas (KKM {activeExam.kkm})
          </span>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--app-accent-text)] sm:text-2xl">
            {summary.passRatePercent}%
          </p>
        </div>
      </div>

      {activeTab === 'gradebook' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {/* Mobile Compact List */}
          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
            {filteredScans.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">
                Belum ada lembar jawaban yang dipindai untuk ujian ini.
              </p>
            ) : (
              filteredScans.map((r, idx) => (
                <div key={r.id} className="flex items-center justify-between gap-2.5 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        #{idx + 1}
                      </span>
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {r.studentName}
                      </p>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {r.nisn} · {r.className} · Pkt {r.packageCode}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px]">
                      <span className="text-emerald-700 dark:text-emerald-400">B:{r.correctCount}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="text-rose-700 dark:text-rose-400">S:{r.wrongCount}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="text-amber-700 dark:text-amber-400">K:{r.blankCount}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <p className="font-mono text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                        {r.finalScore}
                      </p>
                      <p
                        className={`text-[10px] font-bold ${
                          r.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {r.passed ? 'Tuntas' : 'Remedial'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleOpenPreview(r)}
                        aria-label={`Lihat detail LJK ${r.studentName}`}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteResult(r.id)}
                        aria-label={`Hapus nilai ${r.studentName}`}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3.5">Peringkat</th>
                  <th className="px-4 py-3.5">NISN</th>
                  <th className="px-4 py-3.5">Nama Siswa</th>
                  <th className="px-4 py-3.5">Kelas</th>
                  <th className="px-4 py-3.5">Paket</th>
                  <th className="px-4 py-3.5 text-right">Benar</th>
                  <th className="px-4 py-3.5 text-right">Salah</th>
                  <th className="px-4 py-3.5 text-right">Kosong</th>
                  <th className="px-4 py-3.5 text-right">Nilai</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredScans.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-sm text-slate-500">
                      Belum ada lembar jawaban yang dipindai untuk ujian ini.
                    </td>
                  </tr>
                ) : (
                  filteredScans.map((r, idx) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono text-xs font-bold tabular-nums text-slate-600 dark:text-slate-400">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {r.nisn}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {r.studentName}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {r.className}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {r.packageCode}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {r.correctCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">
                        {r.wrongCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {r.blankCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                        {r.finalScore}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-bold ${
                            r.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {r.passed ? 'Tuntas' : 'Remedial'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleOpenPreview(r)}
                            aria-label={`Lihat detail LJK ${r.studentName}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteResult(r.id)}
                            aria-label={`Hapus nilai ${r.studentName}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-6">
          {/* Bar Chart of Question Accuracy */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-1 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between sm:pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
                <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Persentase Menjawab Benar per Soal
                </h2>
              </div>
              <span className="text-[11px] text-slate-500 sm:text-xs">
                Mudah (≥70%) · Sedang (30–69%) · Sukar (&lt;30%)
              </span>
            </div>

            {filteredScans.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 sm:py-10 sm:text-sm">
                Pindai minimal 1 lembar jawaban untuk menghasilkan analisis butir soal.
              </p>
            ) : (
              <div className="mt-4 flex h-44 items-end gap-1.5 overflow-x-auto pb-2 sm:mt-5 sm:h-52">
                {itemAnalysis.map((item) => {
                  const barColor =
                    item.difficultyLabel === 'Mudah'
                      ? 'bg-emerald-600'
                      : item.difficultyLabel === 'Sedang'
                        ? 'bg-amber-500'
                        : 'bg-rose-600';
                  return (
                    <div
                      key={item.questionNumber}
                      className="flex min-w-[24px] flex-1 flex-col items-center gap-1"
                    >
                      <span className="font-mono text-[10px] tabular-nums text-slate-600 dark:text-slate-400">
                        {Math.round(item.correctPercent)}%
                      </span>
                      <div className="flex h-32 w-full items-end rounded-t bg-slate-100 sm:h-36 dark:bg-slate-800">
                        <div
                          className={`w-full rounded-t transition-all ${barColor}`}
                          style={{ height: `${Math.max(4, item.correctPercent)}%` }}
                          title={`No ${item.questionNumber}: ${item.correctPercent}% benar (${item.difficultyLabel})`}
                        />
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                        {item.questionNumber}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Distractor Analysis Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2.5 sm:px-4 sm:py-3">No</th>
                    <th className="px-3 py-2.5 sm:px-4 sm:py-3">Kunci</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">Benar (%)</th>
                    <th className="px-3 py-2.5 sm:px-4 sm:py-3">Kesukaran</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">A</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">B</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">C</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">D</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">E</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">Kosong</th>
                    <th className="px-3 py-2.5 text-right sm:px-4 sm:py-3">Ganda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums dark:divide-slate-800">
                  {itemAnalysis.map((item) => (
                    <tr key={item.questionNumber} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-bold text-slate-800 sm:px-4 sm:py-2.5 dark:text-slate-200">
                        {String(item.questionNumber).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2 font-bold text-[var(--app-accent-text)] sm:px-4 sm:py-2.5">
                        {item.correctKey}
                      </td>
                      <td className="px-3 py-2 text-right sm:px-4 sm:py-2.5">{item.correctPercent}%</td>
                      <td className="px-3 py-2 font-sans font-semibold sm:px-4 sm:py-2.5">
                        <span
                          className={
                            item.difficultyLabel === 'Mudah'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : item.difficultyLabel === 'Sedang'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-700 dark:text-rose-400'
                          }
                        >
                          {item.difficultyLabel}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-slate-700 sm:px-4 sm:py-2.5 dark:text-slate-300">{item.distribution.A}</td>
                      <td className="px-3 py-2 text-right text-slate-700 sm:px-4 sm:py-2.5 dark:text-slate-300">{item.distribution.B}</td>
                      <td className="px-3 py-2 text-right text-slate-700 sm:px-4 sm:py-2.5 dark:text-slate-300">{item.distribution.C}</td>
                      <td className="px-3 py-2 text-right text-slate-700 sm:px-4 sm:py-2.5 dark:text-slate-300">{item.distribution.D}</td>
                      <td className="px-3 py-2 text-right text-slate-700 sm:px-4 sm:py-2.5 dark:text-slate-300">{item.distribution.E}</td>
                      <td className="px-3 py-2 text-right text-amber-700 sm:px-4 sm:py-2.5">{item.distribution.KOSONG}</td>
                      <td className="px-3 py-2 text-right text-rose-700 sm:px-4 sm:py-2.5">{item.distribution.GANDA}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Detail / Stored Scan Image Modal */}
      {previewModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                  Detail LJK: {previewModal.result.studentName}
                </h2>
                <p className="font-mono text-[11px] text-slate-500 sm:text-xs">
                  NISN {previewModal.result.nisn} · Kelas {previewModal.result.className} · Nilai {previewModal.result.finalScore}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                aria-label="Tutup detail LJK"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {previewModal.imageUrl ? (
              <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
                <img
                  src={previewModal.imageUrl}
                  alt={`Hasil pindai LJK ${previewModal.result.studentName}`}
                  referrerPolicy="no-referrer"
                  className="mx-auto max-h-[380px] w-auto object-contain"
                />
              </div>
            ) : (
              <p className="mt-4 rounded-lg bg-slate-50 p-3.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Data ini berasal dari data awal/impor tanpa arsip foto LJK di IndexedDB.
              </p>
            )}

            <div className="mt-4 grid grid-cols-5 gap-1.5 sm:grid-cols-10 sm:gap-2">
              {previewModal.result.answers.map((ans, idx) => (
                <div
                  key={idx}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <div className="text-[10px] text-slate-400">{idx + 1}</div>
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    {ans === 'KOSONG' ? '-' : ans === 'GANDA' ? '2x' : ans}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <GoogleSheetsExportModal
        open={googleExportOpen}
        exam={activeExam}
        results={filteredScans}
        itemAnalysis={itemAnalysis}
        school={school}
        onClose={() => setGoogleExportOpen(false)}
        onExportComplete={(meta) => onGoogleSheetExported?.(activeExam.id, meta)}
        onGoogleAuthUpdated={(token) => onGoogleAuthUpdated?.(token)}
      />
    </div>
  );
};
