import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ExamConfig, ItemAnalysisEntry, ScanResult, SchoolSettings } from '../types/omr';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import {
  DriveSpreadsheetFile,
  GoogleAuthExpiredError,
  createExamResultsSpreadsheet,
  extractSpreadsheetId,
  listDriveSpreadsheets,
  updateExamResultsSpreadsheet,
} from '../services/googleWorkspace';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleSheetsExportModalProps {
  open: boolean;
  exam: ExamConfig;
  results: ScanResult[];
  itemAnalysis: ItemAnalysisEntry[];
  school: SchoolSettings;
  onClose: () => void;
  onExportComplete: (meta: { spreadsheetId: string; spreadsheetUrl: string; title: string }) => void;
  onGoogleAuthUpdated: (token: string) => void;
}

export const GoogleSheetsExportModal: React.FC<GoogleSheetsExportModalProps> = ({
  open,
  exam,
  results,
  itemAnalysis,
  school,
  onClose,
  onExportComplete,
  onGoogleAuthUpdated,
}) => {
  const [token, setToken] = useState<string | null>(() => getAccessToken());
  const [authBusy, setAuthBusy] = useState(false);
  const [mode, setMode] = useState<'create' | 'update'>('create');
  const [newTitle, setNewTitle] = useState('');
  const [existingInput, setExistingInput] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);

  // Explicit mandatory confirmation step before mutating user's Google Sheets / Drive
  const [confirmStep, setConfirmStep] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportedResult, setExportedResult] = useState<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const current = getAccessToken();
    setToken(current);
    setNewTitle(`SmartOMR - ${exam.name} (${exam.subject})`);
    setConfirmStep(false);
    setErrorMsg(null);
    setExportedResult(null);
    if (current) {
      void loadFiles(current);
    }
  }, [open, exam.name, exam.subject]);

  const loadFiles = async (activeToken: string) => {
    setLoadingDrive(true);
    try {
      const files = await listDriveSpreadsheets(activeToken);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) {
        setToken(null);
      }
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      const res = await googleSignIn();
      setToken(res.accessToken);
      onGoogleAuthUpdated(res.accessToken);
      await loadFiles(res.accessToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePrepareConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (mode === 'create' && !newTitle.trim()) {
      setErrorMsg('Nama file spreadsheet baru wajib diisi.');
      return;
    }
    if (mode === 'update' && !extractSpreadsheetId(existingInput)) {
      setErrorMsg('Pilih file spreadsheet dari daftar atau masukkan URL/ID yang valid.');
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmedExport = async () => {
    if (!token) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const res =
        mode === 'create'
          ? await createExamResultsSpreadsheet(
              token,
              newTitle.trim(),
              exam,
              results,
              itemAnalysis,
              school
            )
          : await updateExamResultsSpreadsheet(
              token,
              extractSpreadsheetId(existingInput)!,
              exam,
              results,
              itemAnalysis,
              school
            );
      setExportedResult(res);
      setConfirmStep(false);
      onExportComplete(res);
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) {
        setToken(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim data ke Google Sheets.');
      setConfirmStep(false);
    } finally {
      setExporting(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gsheets-export-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h2
              id="gsheets-export-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              Sinkronkan Nilai ke Google Sheets
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal ekspor Google Sheets"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {exportedResult ? (
          <div className="mt-5 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 text-center dark:border-emerald-900 dark:bg-emerald-950/40">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Berhasil Disimpan ke Google Sheets
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Spreadsheet <strong>{exportedResult.title}</strong> kini memuat {results.length} baris rekap nilai dan {itemAnalysis.length} butir analisis soal.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <a
                href={exportedResult.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <ExternalLink className="h-4 w-4" />
                Buka di Google Sheets
              </a>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Selesai
              </button>
            </div>
          </div>
        ) : !token ? (
          <div className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-800 dark:bg-slate-950">
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Masuk dengan akun Google Anda untuk membuat spreadsheet baru atau memperbarui daftar nilai langsung di Google Sheets.
            </p>
            <div className="mx-auto max-w-xs">
              <GoogleSignInButton
                onClick={() => void handleGoogleSignIn()}
                disabled={authBusy}
                label={authBusy ? 'Menghubungkan...' : 'Sign in with Google'}
              />
            </div>
          </div>
        ) : confirmStep ? (
          <div className="mt-5 space-y-4 rounded-xl border border-amber-200 bg-amber-50/80 p-5 dark:border-amber-900 dark:bg-amber-950/40">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
              <div className="space-y-1.5 text-xs text-slate-800 dark:text-slate-200">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Konfirmasi Perubahan Google Sheets
                </p>
                {mode === 'create' ? (
                  <p>
                    Aplikasi akan <strong>membuat file Google Spreadsheet baru</strong> berjudul{' '}
                    <strong>&ldquo;{newTitle.trim()}&rdquo;</strong> di Google Drive Anda.
                  </p>
                ) : (
                  <p>
                    Aplikasi akan <strong>menimpa isi tab &ldquo;Rekap Nilai&rdquo; dan &ldquo;Analisis Butir Soal&rdquo;</strong> pada spreadsheet ID{' '}
                    <span className="font-mono font-semibold">{extractSpreadsheetId(existingInput)}</span>.
                  </p>
                )}
                <p>
                  Data yang ditulis: <strong>{results.length} nilai siswa</strong> dan{' '}
                  <strong>{itemAnalysis.length} analisis butir soal</strong>.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => setConfirmStep(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleConfirmedExport()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {exporting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {exporting ? 'Mengirim...' : 'Konfirmasi & Kirim ke Google Sheets'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePrepareConfirm} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('create')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                  mode === 'create'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Buat Spreadsheet Baru
              </button>
              <button
                type="button"
                onClick={() => setMode('update')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                  mode === 'update'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Perbarui Spreadsheet Ada
              </button>
            </div>

            {mode === 'create' ? (
              <div>
                <label
                  htmlFor="gsheet-new-title"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Judul Spreadsheet Baru
                </label>
                <input
                  id="gsheet-new-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="gsheet-existing-url"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Tautan / ID Google Sheets Tujuan
                  </label>
                  <input
                    id="gsheet-existing-url"
                    type="text"
                    value={existingInput}
                    onChange={(e) => setExistingInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {driveFiles.length > 0 && (
                  <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 dark:border-slate-800 dark:divide-slate-800">
                    {driveFiles.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setExistingInput(f.id)}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 ${
                          existingInput === f.id ? 'bg-emerald-50 font-semibold text-emerald-800' : ''
                        }`}
                      >
                        <span className="truncate">{f.name}</span>
                        <span className="ml-2 shrink-0 text-[11px] text-slate-400">Pilih</span>
                      </button>
                    ))}
                  </div>
                )}
                {loadingDrive && (
                  <p className="text-xs text-slate-500">Memuat daftar file Google Drive...</p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Lanjutkan ke Konfirmasi
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
