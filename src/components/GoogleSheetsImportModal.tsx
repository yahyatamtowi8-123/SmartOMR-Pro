import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { StudentRecord } from '../types/omr';
import { getAccessToken, googleSignIn } from '../lib/firebase';
import {
  DriveSpreadsheetFile,
  GoogleAuthExpiredError,
  SpreadsheetMetadata,
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  listDriveSpreadsheets,
  readSpreadsheetRows,
} from '../services/googleWorkspace';
import { SanitizedImportResult, sanitizeImportedStudentRows } from '../utils/importSanitizer';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleSheetsImportModalProps {
  open: boolean;
  existingStudents: StudentRecord[];
  onClose: () => void;
  onConfirmImport: (students: Omit<StudentRecord, 'id'>[], meta?: { spreadsheetId: string; title: string; sheetTitle: string }) => void;
  onGoogleAuthUpdated: (token: string) => void;
}

export const GoogleSheetsImportModal: React.FC<GoogleSheetsImportModalProps> = ({
  open,
  existingStudents,
  onClose,
  onConfirmImport,
  onGoogleAuthUpdated,
}) => {
  const [token, setToken] = useState<string | null>(() => getAccessToken());
  const [authBusy, setAuthBusy] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [urlInput, setUrlInput] = useState('');

  const [selectedMeta, setSelectedMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedSheetTitle, setSelectedSheetTitle] = useState('');
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [preview, setPreview] = useState<SanitizedImportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const currentToken = getAccessToken();
    setToken(currentToken);
    setErrorMsg(null);
    setPreview(null);
    setSelectedMeta(null);
    if (currentToken) {
      void fetchDriveList(currentToken, '');
    }
  }, [open]);

  const fetchDriveList = async (activeToken: string, queryText: string) => {
    setLoadingFiles(true);
    setErrorMsg(null);
    try {
      const files = await listDriveSpreadsheets(activeToken, queryText);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) {
        setToken(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar Google Sheets.');
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      const res = await googleSignIn();
      setToken(res.accessToken);
      onGoogleAuthUpdated(res.accessToken);
      await fetchDriveList(res.accessToken, driveQuery);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal masuk dengan akun Google. Silakan coba lagi.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectSpreadsheet = async (spreadsheetId: string) => {
    if (!token) return;
    setLoadingSheet(true);
    setErrorMsg(null);
    setPreview(null);
    try {
      const meta = await getSpreadsheetMetadata(token, spreadsheetId);
      setSelectedMeta(meta);
      const firstSheet = meta.sheets[0]?.title ?? '';
      setSelectedSheetTitle(firstSheet);
      if (firstSheet) {
        await loadAndSanitizeSheet(token, meta.spreadsheetId, firstSheet);
      }
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) {
        setToken(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca metadata Google Sheets.');
    } finally {
      setLoadingSheet(false);
    }
  };

  const loadAndSanitizeSheet = async (
    activeToken: string,
    spreadsheetId: string,
    sheetTitle: string
  ) => {
    setLoadingSheet(true);
    setErrorMsg(null);
    try {
      const rows = await readSpreadsheetRows(activeToken, spreadsheetId, sheetTitle);
      if (rows.length === 0) {
        setPreview(null);
        setErrorMsg(`Tab "${sheetTitle}" kosong atau belum memiliki baris data di bawah header.`);
        return;
      }
      const existingNisns = new Set(existingStudents.map((s) => s.nisn));
      const sanitized = sanitizeImportedStudentRows(rows, existingNisns);
      setPreview(sanitized);
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) {
        setToken(null);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca baris spreadsheet.');
    } finally {
      setLoadingSheet(false);
    }
  };

  const handleLoadFromUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(urlInput);
    if (!id) {
      setErrorMsg('Tautan atau ID Google Spreadsheet tidak valid.');
      return;
    }
    void handleSelectSpreadsheet(id);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gsheets-import-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <h2
              id="gsheets-import-title"
              className="font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              Impor Data Siswa dari Google Sheets
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Google Sheets"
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

        {!token ? (
          <div className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-800 dark:bg-slate-950">
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Masuk dengan akun Google Anda untuk memilih file Google Sheets dari Google Drive atau menempelkan tautan spreadsheet daftar siswa.
            </p>
            <div className="mx-auto max-w-xs">
              <GoogleSignInButton
                onClick={() => void handleGoogleSignIn()}
                disabled={authBusy}
                label={authBusy ? 'Menghubungkan...' : 'Sign in with Google'}
              />
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <form onSubmit={handleLoadFromUrl} className="space-y-2">
              <label
                htmlFor="gsheet-url-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Tempel Tautan atau ID Google Sheets
              </label>
              <div className="flex gap-2">
                <input
                  id="gsheet-url-input"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-700"
                />
                <button
                  type="submit"
                  disabled={loadingSheet}
                  className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50 whitespace-nowrap"
                >
                  Buka
                </button>
              </div>
            </form>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Atau Pilih dari Google Drive Anda
                </span>
                <div className="flex items-center gap-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void fetchDriveList(token, driveQuery);
                        }
                      }}
                      placeholder="Cari file..."
                      className="w-40 rounded-lg border border-slate-300 py-1 pr-2 pl-7 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchDriveList(token, driveQuery)}
                    disabled={loadingFiles}
                    aria-label="Muat ulang daftar Google Drive"
                    className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 dark:border-slate-800 dark:divide-slate-800">
                {loadingFiles ? (
                  <div className="flex items-center justify-center gap-2 p-4 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memuat Google Sheets dari Drive...
                  </div>
                ) : driveFiles.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    Tidak ada file Google Sheets ditemukan di Drive.
                  </p>
                ) : (
                  driveFiles.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => void handleSelectSpreadsheet(file.id)}
                      className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 ${
                        selectedMeta?.spreadsheetId === file.id
                          ? 'bg-indigo-50/70 font-semibold text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" />
                        <span className="truncate">{file.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400">
                        {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString('id-ID') : ''}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {selectedMeta && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {selectedMeta.title}
                    </p>
                    <p className="text-[11px] text-slate-500">Pilih tab lembar kerja sumber data siswa</p>
                  </div>
                  <select
                    value={selectedSheetTitle}
                    onChange={(e) => {
                      const nextTab = e.target.value;
                      setSelectedSheetTitle(nextTab);
                      if (token && nextTab) {
                        void loadAndSanitizeSheet(token, selectedMeta.spreadsheetId, nextTab);
                      }
                    }}
                    aria-label="Pilih tab sheet"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
                  >
                    {selectedMeta.sheets.map((s) => (
                      <option key={s.sheetId} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                {loadingSheet && (
                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Membaca &amp; memvalidasi kolom NISN, Nama, Kelas, Jenis Kelamin...
                  </div>
                )}

                {preview && !loadingSheet && (
                  <div className="mt-4 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4" />
                        {preview.validStudents.length} baris siswa valid siap diimpor
                      </span>
                      <span className="text-rose-700 dark:text-rose-400">
                        {preview.issues.length} bermasalah
                      </span>
                    </div>

                    {preview.issues.length > 0 && (
                      <ul className="max-h-28 space-y-1 overflow-y-auto rounded border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800">
                        {preview.issues.map((issue, idx) => (
                          <li key={idx}>
                            Baris {issue.rowNumber} ({issue.rawNisn || '-'}): {issue.reason}
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={preview.validStudents.length === 0}
                        onClick={() => {
                          onConfirmImport(preview.validStudents, {
                            spreadsheetId: selectedMeta.spreadsheetId,
                            title: selectedMeta.title,
                            sheetTitle: selectedSheetTitle,
                          });
                          onClose();
                        }}
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        Impor {preview.validStudents.length} Siswa
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
