import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { AppDatabase } from '../../types/omr';
import { validateImportedDatabaseJson } from '../../utils/safeStorage';

interface BackupRestorePanelProps {
  db: AppDatabase;
  onRestoreDatabase: (nextDb: AppDatabase) => void;
  onFactoryReset: () => Promise<void>;
}

export const BackupRestorePanel: React.FC<BackupRestorePanelProps> = ({
  db,
  onRestoreDatabase,
  onFactoryReset,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmCheck, setConfirmCheck] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');

  const handleExportJson = () => {
    try {
      const payload = JSON.stringify(db, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `Cadangan_SmartOMR_Pro_${stamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg({
        type: 'ok',
        text: 'Berkas cadangan JSON seluruh database sekolah berhasil diunduh.',
      });
    } catch {
      setStatusMsg({
        type: 'err',
        text: 'Gagal mengekspor cadangan database.',
      });
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validation = validateImportedDatabaseJson(text);
      if (!validation.valid || !validation.data) {
        setStatusMsg({
          type: 'err',
          text: validation.error || 'Berkas cadangan tidak valid.',
        });
        return;
      }
      onRestoreDatabase(validation.data);
      setStatusMsg({
        type: 'ok',
        text: `Database berhasil dipulihkan (${validation.data.students.length} siswa, ${validation.data.exams.length} ujian).`,
      });
    } catch {
      setStatusMsg({
        type: 'err',
        text: 'Gagal membaca berkas JSON cadangan.',
      });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmCheck || confirmWord.trim().toUpperCase() !== 'RESET') return;
    await onFactoryReset();
    setConfirmCheck(false);
    setConfirmWord('');
    setStatusMsg({
      type: 'ok',
      text: 'Aplikasi berhasil dikembalikan ke kondisi awal kosong.',
    });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="font-display text-lg font-bold text-slate-900 sm:text-2xl dark:text-white">
          Pusat Cadangan &amp; Pemulihan Data
        </h1>
        <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
          Ekspor seluruh database sekolah ke berkas JSON untuk arsip aman atau migrasi perangkat.
        </p>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-xs font-medium sm:p-4 sm:text-sm ${
            statusMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="h-5 w-5 shrink-0" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        {/* Export / Import Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <DatabaseBackup className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
            <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Ekspor &amp; Pulihkan Database (.json)
            </h2>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg bg-slate-50 p-3 text-xs sm:gap-3 sm:p-4 dark:bg-slate-800/60">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Akun Pengguna</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {db.users.length}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Master Siswa</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {db.students.length}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Daftar Ujian</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {db.exams.length}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Hasil Pemindaian</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                {db.scanResults.length}
              </dd>
            </div>
          </dl>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:mt-5 sm:flex sm:flex-wrap sm:gap-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:py-2.5 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              Ekspor Cadangan (.json)
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:py-2.5 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Upload className="h-4 w-4" />
              Pulihkan dari Berkas JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              className="hidden"
            />
          </div>
        </section>

        {/* Safe Factory Reset */}
        <section className="rounded-xl border border-rose-200 bg-white p-4 sm:p-6 dark:border-rose-900/60 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-rose-100 pb-3 sm:pb-4 dark:border-rose-900/40">
            <RotateCcw className="h-4 w-4 text-rose-700 sm:h-5 sm:w-5" />
            <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Reset Pabrik Aman (Konfirmasi Ganda)
            </h2>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-slate-600 sm:mt-4 sm:text-sm dark:text-slate-400">
            Tindakan ini akan menghapus seluruh data guru tambahan, siswa, ujian, dan hasil koreksi lalu mengembalikan aplikasi ke kondisi awal kosong.
          </p>

          <form onSubmit={handleReset} className="mt-4 space-y-3.5 sm:space-y-4">
            <label className="flex items-start gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={confirmCheck}
                onChange={(e) => setConfirmCheck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-700"
              />
              <span>Saya memahami seluruh data saat ini akan dikosongkan ke pengaturan awal aplikasi.</span>
            </label>

            <div>
              <label htmlFor="confirm-reset-word" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Ketik kata <span className="font-mono text-rose-700">RESET</span> untuk melanjutkan
              </label>
              <input
                id="confirm-reset-word"
                type="text"
                value={confirmWord}
                onChange={(e) => setConfirmWord(e.target.value)}
                placeholder="Ketik RESET"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={!confirmCheck || confirmWord.trim().toUpperCase() !== 'RESET'}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto sm:py-2.5 sm:text-sm"
            >
              <RotateCcw className="h-4 w-4" />
              Kembalikan ke Pengaturan Pabrik
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
