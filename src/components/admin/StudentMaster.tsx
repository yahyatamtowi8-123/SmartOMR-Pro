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

interface StudentMasterProps {
  students: StudentRecord[];
  onSaveStudent: (student: StudentRecord, isNew: boolean) => void;
  onBulkUpsertStudents: (newStudents: Omit<StudentRecord, 'id'>[]) => void;
  onDeleteStudent: (studentId: string) => void;
  onPromoteOrDeleteClass: (sourceClass: string, action: 'promote' | 'delete', targetClass?: string) => void;
}

export const StudentMaster: React.FC<StudentMasterProps> = ({
  students,
  onSaveStudent,
  onBulkUpsertStudents,
  onDeleteStudent,
  onPromoteOrDeleteClass,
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Master Data Siswa &amp; Kelas (Database NISN Pusat)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            NISN 10-digit terjaga sebagai teks agar angka 0 di depan tetap utuh saat pemindaian dan ekspor.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={downloadStudentImportTemplate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            Template Excel
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            Import Excel / CSV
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
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Siswa
          </button>
        </div>
      </div>

      {importParseError && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">{importParseError}</div>
          <button type="button" onClick={() => setImportParseError(null)} aria-label="Tutup galat impor">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Import Validation Preview */}
      {importPreview && (
        <section className="rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Pratinjau Validasi Impor Massal
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                <strong className="text-emerald-700">{importPreview.validStudents.length} baris valid</strong>
                <span className="mx-1.5">·</span>
                <strong className="text-rose-700">{importPreview.issues.length} baris bermasalah</strong>
                <span className="mx-1.5">·</span>
                <span>{importPreview.skippedEmptyRows} baris kosong dilewati</span>
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importPreview.validStudents.length === 0}
                onClick={handleConfirmImport}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Simpan {importPreview.validStudents.length} Siswa Valid
              </button>
            </div>
          </div>

          {importPreview.issues.length > 0 && (
            <div className="mt-4 max-h-44 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50/70 p-3">
              <p className="mb-2 text-xs font-semibold text-rose-800">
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
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari NISN atau nama siswa..."
              aria-label="Cari siswa"
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-700"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter berdasarkan kelas"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-700"
          >
            <option value="ALL">Semua Kelas ({students.length})</option>
            {classList.map((cls) => (
              <option key={cls} value={cls}>
                Kelas {cls} ({students.filter((s) => s.className === cls).length})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportStudentsToExcel(filtered)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <ArrowUpRight className="h-4 w-4 text-indigo-700" />
            Naik / Hapus Kelas Massal
          </button>
        </div>
      </div>

      {/* Students Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3.5">No</th>
                <th className="px-4 py-3.5">NISN (10 Digit)</th>
                <th className="px-4 py-3.5">Nama Lengkap Siswa</th>
                <th className="px-4 py-3.5">Kelas</th>
                <th className="px-4 py-3.5">L/P</th>
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    Belum ada data siswa yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-mono text-sm font-semibold tabular-nums text-indigo-800">
                      {s.nisn}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {s.className}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{s.gender}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          aria-label={`Edit siswa ${s.name}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteStudent(s.id)}
                          aria-label={`Hapus siswa ${s.name}`}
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

      {/* Add/Edit Student Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 id="student-modal-title" className="font-display text-lg font-bold text-slate-900">
                {editingId ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal siswa"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label htmlFor="s-nisn" className="block text-xs font-semibold text-slate-700">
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
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="s-name" className="block text-xs font-semibold text-slate-700">
                  Nama Lengkap Siswa
                </label>
                <input
                  id="s-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Budi Setiawan"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="s-class" className="block text-xs font-semibold text-slate-700">
                    Kelas
                  </label>
                  <input
                    id="s-class"
                    type="text"
                    required
                    value={formClass}
                    onChange={(e) => setFormClass(e.target.value)}
                    placeholder="Contoh: X-1"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="s-gender" className="block text-xs font-semibold text-slate-700">
                    Jenis Kelamin
                  </label>
                  <select
                    id="s-gender"
                    value={formGender}
                    onChange={(e) => setFormGender(e.target.value as 'L' | 'P')}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Aksi Massal per Kelas
            </h2>
            <form onSubmit={handleBulkActionSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="bulk-src" className="block text-xs font-semibold text-slate-700">
                  Pilih Kelas Asal
                </label>
                <select
                  id="bulk-src"
                  value={bulkSourceClass}
                  onChange={(e) => setBulkSourceClass(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                      ? 'border-indigo-700 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 text-slate-600'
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
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  Hapus Seluruh Kelas
                </button>
              </div>

              {bulkMode === 'promote' ? (
                <div>
                  <label htmlFor="bulk-target" className="block text-xs font-semibold text-slate-700">
                    Nama Kelas Tujuan Baru
                  </label>
                  <input
                    id="bulk-target"
                    type="text"
                    required
                    value={bulkTargetClass}
                    onChange={(e) => setBulkTargetClass(e.target.value)}
                    placeholder="Contoh: XI-IPA-1"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${
                    bulkMode === 'delete'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-indigo-700 hover:bg-indigo-800'
                  }`}
                >
                  {bulkMode === 'delete' ? 'Hapus Massal' : 'Pindahkan Kelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
