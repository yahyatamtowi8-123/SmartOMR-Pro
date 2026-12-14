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

interface ResultsAnalyticsProps {
  exams: ExamConfig[];
  selectedExamId: string;
  onSelectExam: (examId: string) => void;
  scanResults: ScanResult[];
  school: SchoolSettings;
  onDeleteResult: (resultId: string) => void;
}

export const ResultsAnalytics: React.FC<ResultsAnalyticsProps> = ({
  exams,
  selectedExamId,
  onSelectExam,
  scanResults,
  school,
  onDeleteResult,
}) => {
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;
  const [classFilter, setClassFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState<'gradebook' | 'items'>('gradebook');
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Rekap Nilai, Analisis Butir Soal &amp; Ekspor Laporan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Daftar nilai terurut peringkat, indeks kesukaran soal, sebaran pengecoh A–E, serta ekspor Excel &amp; PDF resmi.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={filteredScans.length === 0}
            onClick={() =>
              exportExamResultsToExcel(activeExam, filteredScans, itemAnalysis, school)
            }
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Ekspor Excel (.xlsx)
          </button>
          <button
            type="button"
            disabled={filteredScans.length === 0}
            onClick={() =>
              exportExamReportToPdf(activeExam, filteredScans, summary, itemAnalysis, school)
            }
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="h-4 w-4" />
            Ekspor Laporan Resmi (.pdf)
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <select
            value={activeExam.id}
            onChange={(e) => {
              onSelectExam(e.target.value);
              setClassFilter('ALL');
            }}
            aria-label="Pilih ujian"
            className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium sm:w-auto sm:max-w-sm"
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
            className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-auto"
          >
            <option value="ALL">Semua Kelas ({examScans.length})</option>
            {availableClasses.map((c) => (
              <option key={c} value={c}>
                Kelas {c}
              </option>
            ))}
          </select>
        </div>

        <div role="tablist" className="flex gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gradebook'}
            onClick={() => setActiveTab('gradebook')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              activeTab === 'gradebook'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daftar Nilai ({filteredScans.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'items'}
            onClick={() => setActiveTab('items')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              activeTab === 'items'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Analisis Butir Soal ({activeExam.questionCount})
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Peserta Terpindai</span>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {summary.totalScanned}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Rata-Rata Kelas</span>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {summary.averageScore}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Tertinggi / Terendah</span>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {summary.highestScore} / {summary.lowestScore}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs font-medium text-slate-500">Ketuntasan (KKM {activeExam.kkm})</span>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {summary.passRatePercent}%
          </p>
        </div>
      </div>

      {activeTab === 'gradebook' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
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
              <tbody className="divide-y divide-slate-100">
                {filteredScans.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-sm text-slate-500">
                      Belum ada lembar jawaban yang dipindai untuk ujian ini.
                    </td>
                  </tr>
                ) : (
                  filteredScans.map((r, idx) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-bold tabular-nums text-slate-600">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums text-slate-800">
                        {r.nisn}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.studentName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{r.className}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{r.packageCode}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                        {r.correctCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700">
                        {r.wrongCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">
                        {r.blankCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-base font-bold tabular-nums text-slate-900">
                        {r.finalScore}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-bold ${
                            r.passed ? 'text-emerald-700' : 'text-rose-700'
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
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteResult(r.id)}
                            aria-label={`Hapus nilai ${r.studentName}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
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
        <div className="space-y-6">
          {/* Bar Chart of Question Accuracy */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-emerald-700" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Grafik Persentase Menjawab Benar per Nomor Soal
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                Mudah (≥70%) · Sedang (30–69%) · Sukar (&lt;30%)
              </span>
            </div>

            {filteredScans.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Pindai minimal 1 lembar jawaban untuk menghasilkan analisis butir soal.
              </p>
            ) : (
              <div className="mt-5 flex h-52 items-end gap-1.5 overflow-x-auto pb-2">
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
                      className="flex min-w-[26px] flex-1 flex-col items-center gap-1"
                    >
                      <span className="font-mono text-[10px] tabular-nums text-slate-600">
                        {Math.round(item.correctPercent)}%
                      </span>
                      <div className="flex h-36 w-full items-end rounded-t bg-slate-100">
                        <div
                          className={`w-full rounded-t transition-all ${barColor}`}
                          style={{ height: `${Math.max(4, item.correctPercent)}%` }}
                          title={`No ${item.questionNumber}: ${item.correctPercent}% benar (${item.difficultyLabel})`}
                        />
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-slate-700">
                        {item.questionNumber}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Distractor Analysis Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th className="px-4 py-3">No</th>
                    <th className="px-4 py-3">Kunci</th>
                    <th className="px-4 py-3 text-right">Benar (%)</th>
                    <th className="px-4 py-3">Kesukaran</th>
                    <th className="px-4 py-3 text-right">A</th>
                    <th className="px-4 py-3 text-right">B</th>
                    <th className="px-4 py-3 text-right">C</th>
                    <th className="px-4 py-3 text-right">D</th>
                    <th className="px-4 py-3 text-right">E</th>
                    <th className="px-4 py-3 text-right">Kosong</th>
                    <th className="px-4 py-3 text-right">Ganda</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums">
                  {itemAnalysis.map((item) => (
                    <tr key={item.questionNumber} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-bold text-slate-800">
                        {String(item.questionNumber).padStart(2, '0')}
                      </td>
                      <td className="px-4 py-2.5 font-bold text-emerald-700">{item.correctKey}</td>
                      <td className="px-4 py-2.5 text-right">{item.correctPercent}%</td>
                      <td className="px-4 py-2.5 font-sans font-semibold">
                        <span
                          className={
                            item.difficultyLabel === 'Mudah'
                              ? 'text-emerald-700'
                              : item.difficultyLabel === 'Sedang'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }
                        >
                          {item.difficultyLabel}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-700">{item.distribution.A}</td>
                      <td className="px-4 py-2.5 text-right text-slate-700">{item.distribution.B}</td>
                      <td className="px-4 py-2.5 text-right text-slate-700">{item.distribution.C}</td>
                      <td className="px-4 py-2.5 text-right text-slate-700">{item.distribution.D}</td>
                      <td className="px-4 py-2.5 text-right text-slate-700">{item.distribution.E}</td>
                      <td className="px-4 py-2.5 text-right text-amber-700">{item.distribution.KOSONG}</td>
                      <td className="px-4 py-2.5 text-right text-rose-700">{item.distribution.GANDA}</td>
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Detail LJK: {previewModal.result.studentName}
                </h2>
                <p className="font-mono text-xs text-slate-500">
                  NISN {previewModal.result.nisn} · Kelas {previewModal.result.className} · Nilai {previewModal.result.finalScore}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                aria-label="Tutup detail LJK"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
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
                  className="mx-auto max-h-[420px] w-auto object-contain"
                />
              </div>
            ) : (
              <p className="mt-4 rounded-lg bg-slate-50 p-4 text-xs text-slate-600">
                Data ini berasal dari data awal/impor tanpa arsip foto LJK di IndexedDB.
              </p>
            )}

            <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-10">
              {previewModal.result.answers.map((ans, idx) => (
                <div
                  key={idx}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono text-xs"
                >
                  <div className="text-[10px] text-slate-400">{idx + 1}</div>
                  <div className="font-bold text-slate-800">
                    {ans === 'KOSONG' ? '-' : ans === 'GANDA' ? '2x' : ans}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
