import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  ArrowUpRight,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { StudentRecord } from '../../types/omr';
import { downloadStudentImportTemplate, exportStudentsToExcel } from '../../utils/exportGenerators';
import { SanitizedImportResult, sanitizeImportedStudentRows } from '../../utils/importSanitizer';
import { isValidNisn, normalizeNisn } from '../../utils/omrScoring';
import { GoogleSheetsImportModal } from '../GoogleSheetsImportModal';

interface StudentMasterProps {
  students: StudentRecord[];
  onSaveStudent: (student: StudentRecord, isNew: boolean) => void;
  onBulkUpsertStudents: (
    newStudents: Omit<StudentRecord, 'id'>[],
    sheetMeta?: { spreadsheetId: string; title: string; sheetTitle: string }
  ) => void;
  onDeleteStudent: (studentId: string) => void;
  onPromoteOrDeleteClass: (sourceClass: string, action: 'promote' | 'delete', targetClass?: string) => void;
  onGoogleAuthUpdated?: (token: string) => void;
}

export const StudentMaster: React.FC<StudentMasterProps> = ({
  students,
  onSaveStudent,
  onBulkUpsertStudents,
  onDeleteStudent,
  onPromoteOrDeleteClass,
  onGoogleAuthUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formNisn, setFormNisn] = useState('');
  const [formName, setFormName] = useState('');
  const [formClass, setFormClass] = useState('');
  const [formGender, setFormGender] = useState<'L' | 'P'>('L');
  const [formError, setFormError] = useState<string | null>(null);

  const [importPreview, setImportPreview] = useState<SanitizedImportResult | null>(null);
  const [importParseError, setImportParseError] = useState<string | null>(null);
  const [googleImportOpen, setGoogleImportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [bulkActionOpen, setBulkActionOpen] = useState(false);
  const [bulkSourceClass, setBulkSourceClass] = useState('');
  const [bulkTargetClass, setBulkTargetClass] = useState('');
  const [bulkMode, setBulkMode] = useState<'promote' | 'delete'>('promote');

  const classList = Array.from(new Set(students.map((s) => s.className))).sort();

  const filtered = students.filter((s) => {
    if (classFilter !== 'ALL' && s.className !== classFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.nisn.includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.className.toLowerCase().includes(q)
    );
  });

  const openAddModal = () => {
    setEditingId(null);
    setFormNisn('');
    setFormName('');
    setFormClass(classFilter !== 'ALL' ? classFilter : classList[0] ?? 'X-1');
    setFormGender('L');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (s: StudentRecord) => {
    setEditingId(s.id);
    setFormNisn(s.nisn);
    setFormName(s.name);
    setFormClass(s.className);
    setFormGender(s.gender);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanedDigits = formNisn.replace(/\D/g, '');
    if (cleanedDigits.length !== 10 || !isValidNisn(cleanedDigits)) {
      setFormError('NISN wajib tepat 10 digit angka (contoh: 0084512390).');
      return;
    }

    const dup = students.find((s) => s.nisn === cleanedDigits && s.id !== editingId);
    if (dup) {
      setFormError(`NISN ${cleanedDigits} sudah terdaftar atas nama ${dup.name}.`);
      return;
    }

    if (formName.trim().length < 2) {
      setFormError('Nama lengkap siswa wajib diisi.');
      return;
    }

    if (!formClass.trim()) {
      setFormError('Kelas wajib diisi.');
      return;
    }

    onSaveStudent(
      {
        id: editingId ?? `std-${Date.now()}`,
        nisn: cleanedDigits,
        name: formName.trim(),
        className: formClass.trim().toUpperCase(),
        gender: formGender,
      },
      !editingId
    );
    setModalOpen(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportParseError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', raw: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setImportParseError('Berkas Excel/CSV kosong dan tidak memiliki lembar kerja.');
        return;
      }
      const sheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
        raw: false,
      });
      if (rows.length === 0) {
        setImportParseError('Tidak ditemukan baris data siswa pada berkas yang diunggah.');
        return;
      }
      const existingNisns = new Set(students.map((s) => s.nisn));
      const sanitized = sanitizeImportedStudentRows(rows, existingNisns);
      setImportPreview(sanitized);
    } catch {
      setImportParseError('Berkas tidak dapat dibaca. Pastikan formatnya .xlsx, .xls, atau .csv yang valid.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview || importPreview.validStudents.length === 0) return;
    onBulkUpsertStudents(importPreview.validStudents);
    setImportPreview(null);
  };

  const handleBulkActionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkSourceClass) return;
    if (bulkMode === 'promote' && !bulkTargetClass.trim()) return;
    onPromoteOrDeleteClass(
      bulkSourceClass,
      bulkMode,
      bulkMode === 'promote' ? bulkTargetClass.trim().toUpperCase() : undefined
    );
    setBulkActionOpen(false);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-2xl dark:text-white">
            Master Data Siswa &amp; Kelas
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
            Database NISN 10-digit terjaga utuh saat pemindaian LJK dan ekspor laporan.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={downloadStudentImportTemplate}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Template Excel
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--app-accent-text)] sm:h-4 sm:w-4" />
            Import Excel
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => setGoogleImportOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 sm:h-4 sm:w-4" />
            Google Sheets
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Tambah Siswa
          </button>
        </div>
      </div>

      {importParseError && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 sm:p-4 sm:text-sm">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">{importParseError}</div>
          <button type="button" onClick={() => setImportParseError(null)} aria-label="Tutup galat impor">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Import Validation Preview */}
      {importPreview && (
        <section className="rounded-xl border border-[var(--app-accent)]/35 bg-white p-4 shadow-sm sm:p-5 dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between sm:pb-4 dark:border-slate-800">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                Pratinjau Validasi Impor Massal
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                <strong className="text-emerald-700">{importPreview.validStudents.length} valid</strong>
                <span className="mx-1.5">·</span>
                <strong className="text-rose-700">{importPreview.issues.length} bermasalah</strong>
                <span className="mx-1.5">·</span>
                <span>{importPreview.skippedEmptyRows} kosong</span>
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importPreview.validStudents.length === 0}
                onClick={handleConfirmImport}
                className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
              >
                Simpan {importPreview.validStudents.length} Siswa
              </button>
            </div>
          </div>

          {importPreview.issues.length > 0 && (
            <div className="mt-3 max-h-44 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50/70 p-3">
              <p className="mb-1.5 text-xs font-semibold text-rose-800">
                Rincian Baris Bermasalah (tidak akan diimpor):
              </p>
              <ul className="space-y-1 text-xs text-rose-700">
                {importPreview.issues.map((issue, idx) => (
                  <li key={idx}>
                    Baris {issue.rowNumber} (NISN: {issue.rawNisn}, Nama: {issue.rawName}) — {issue.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Filter & Bulk Toolbar */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-1 sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NISN atau nama siswa..."
              aria-label="Cari siswa"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-[var(--app-accent)] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter berdasarkan kelas"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[var(--app-accent)] sm:w-auto dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="ALL">Semua Kelas ({students.length})</option>
            {classList.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls} ({students.filter((s) => s.className === cls).length})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <button
            type="button"
            onClick={() => exportStudentsToExcel(filtered)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 sm:h-4 sm:w-4" />
            Ekspor Excel
          </button>
          <button
            type="button"
            disabled={classList.length === 0}
            onClick={() => {
              setBulkSourceClass(classFilter !== 'ALL' ? classFilter : classList[0] ?? '');
              setBulkTargetClass('');
              setBulkMode('promote');
              setBulkActionOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowUpRight className="h-3.5 w-3.5 text-[var(--app-accent-text)] sm:h-4 sm:w-4" />
            Aksi Kelas
          </button>
        </div>
      </div>

      {/* Students Mobile List & Desktop Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {/* Mobile List */}
        <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800">
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500">
              Belum ada data siswa yang sesuai filter.
            </p>
          ) : (
            filtered.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {s.name}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                    <span className="font-semibold text-[var(--app-accent-text)]">{s.nisn}</span>
                    <span className="mx-1.5">·</span>
                    <span>{s.className}</span>
                    <span className="mx-1.5">·</span>
                    <span>{s.gender}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(s)}
                    aria-label={`Edit siswa ${s.name}`}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteStudent(s.id)}
                    aria-label={`Hapus siswa ${s.name}`}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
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
                <th className="px-4 py-3.5">No</th>
                <th className="px-4 py-3.5">NISN (10 Digit)</th>
                <th className="px-4 py-3.5">Nama Lengkap Siswa</th>
                <th className="px-4 py-3.5">Kelas</th>
                <th className="px-4 py-3.5">L/P</th>
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    Belum ada data siswa yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-mono text-sm font-semibold tabular-nums text-[var(--app-accent-text)]">
                      {s.nisn}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{s.name}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {s.className}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{s.gender}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          aria-label={`Edit siswa ${s.name}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteStudent(s.id)}
                          aria-label={`Hapus siswa ${s.name}`}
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

      {/* Add/Edit Student Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 id="student-modal-title" className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                {editingId ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal siswa"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-3.5 sm:space-y-4">
              <div>
                <label htmlFor="s-nisn" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  NISN (Wajib 10 Digit)
                </label>
                <input
                  id="s-nisn"
                  type="text"
                  maxLength={10}
                  required
                  value={formNisn}
                  onChange={(e) => setFormNisn(e.target.value.replace(/\D/g, ''))}
                  onBlur={() => {
                    if (formNisn && formNisn.length >= 7 && formNisn.length < 10) {
                      setFormNisn(normalizeNisn(formNisn));
                    }
                  }}
                  placeholder="Contoh: 0084512390"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="s-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Nama Lengkap Siswa
                </label>
                <input
                  id="s-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Budi Setiawan"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="s-class" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Kelas
                  </label>
                  <input
                    id="s-class"
                    type="text"
                    required
                    value={formClass}
                    onChange={(e) => setFormClass(e.target.value)}
                    placeholder="Contoh: X-1"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="s-gender" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Jenis Kelamin
                  </label>
                  <select
                    id="s-gender"
                    value={formGender}
                    onChange={(e) => setFormGender(e.target.value as 'L' | 'P')}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>
              </div>

              {formError && (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-700 sm:text-sm dark:border-slate-700 dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:text-sm"
                >
                  Simpan Siswa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Promote/Delete Class Modal */}
      {bulkActionOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 dark:border-slate-700 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
              Aksi Massal per Kelas
            </h2>
            <form onSubmit={handleBulkActionSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="bulk-src" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Pilih Kelas Asal
                </label>
                <select
                  id="bulk-src"
                  value={bulkSourceClass}
                  onChange={(e) => setBulkSourceClass(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {classList.map((c) => (
                    <option key={c} value={c}>
                      {c} ({students.filter((s) => s.className === c).length} siswa)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBulkMode('promote')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    bulkMode === 'promote'
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-text)]'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  Naik / Pindah Kelas
                </button>
                <button
                  type="button"
                  onClick={() => setBulkMode('delete')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    bulkMode === 'delete'
                      ? 'border-rose-700 bg-rose-50 text-rose-800'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  Hapus Seluruh Kelas
                </button>
              </div>

              {bulkMode === 'promote' ? (
                <div>
                  <label htmlFor="bulk-target" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Nama Kelas Tujuan Baru
                  </label>
                  <input
                    id="bulk-target"
                    type="text"
                    required
                    value={bulkTargetClass}
                    onChange={(e) => setBulkTargetClass(e.target.value)}
                    placeholder="Contoh: XI-IPA-1"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              ) : (
                <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">
                  Seluruh data siswa di kelas <strong>{bulkSourceClass}</strong> akan dihapus permanen.
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkActionOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-700 sm:text-sm dark:border-slate-700 dark:text-slate-200"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`rounded-lg px-4 py-2 text-xs font-semibold text-white sm:text-sm ${
                    bulkMode === 'delete'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)]'
                  }`}
                >
                  {bulkMode === 'delete' ? 'Hapus Massal' : 'Pindahkan Kelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GoogleSheetsImportModal
        open={googleImportOpen}
        existingStudents={students}
        onClose={() => setGoogleImportOpen(false)}
        onConfirmImport={(imported, meta) => onBulkUpsertStudents(imported, meta)}
        onGoogleAuthUpdated={(token) => onGoogleAuthUpdated?.(token)}
      />
    </div>
  );
};
