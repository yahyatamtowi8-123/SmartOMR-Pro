import React, { useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { UserAccount } from '../../types/omr';

interface TeacherManagementProps {
  users: UserAccount[];
  availableClasses: string[];
  onSaveTeacher: (teacher: UserAccount, isNew: boolean) => void;
  onDeleteTeacher: (userId: string) => void;
}

const EMPTY_FORM = {
  id: '',
  fullName: '',
  nip: '',
  username: '',
  password: '',
  subjectsText: '',
  classesText: '',
  isActive: true,
};

export const TeacherManagement: React.FC<TeacherManagementProps> = ({
  users,
  availableClasses,
  onSaveTeacher,
  onDeleteTeacher,
}) => {
  const teachers = users.filter((u) => u.role === 'guru');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');

  const filtered = teachers.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.fullName.toLowerCase().includes(q) ||
      t.nip.toLowerCase().includes(q) ||
      t.username.toLowerCase().includes(q) ||
      t.subjects.some((s) => s.toLowerCase().includes(q))
    );
  });

  const openCreateModal = () => {
    setIsEditing(false);
    setForm({
      ...EMPTY_FORM,
      classesText: availableClasses.slice(0, 2).join(', '),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (t: UserAccount) => {
    setIsEditing(true);
    setForm({
      id: t.id,
      fullName: t.fullName,
      nip: t.nip,
      username: t.username,
      password: t.password,
      subjectsText: t.subjects.join(', '),
      classesText: t.classes.join(', '),
      isActive: t.isActive,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const fullName = form.fullName.trim();
    const nip = form.nip.trim();
    const username = form.username.trim();
    const password = form.password;

    if (!fullName || !username) {
      setFormError('Nama lengkap dan Username wajib diisi.');
      return;
    }
    if (!isEditing && password.length < 4) {
      setFormError('Kata sandi minimal 4 karakter.');
      return;
    }

    const duplicate = users.find(
      (u) => u.username.toLowerCase() === username.toLowerCase() && u.id !== form.id
    );
    if (duplicate) {
      setFormError(`Username "${username}" sudah digunakan akun lain.`);
      return;
    }

    const subjects = form.subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const classes = form.classesText
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);

    const existing = teachers.find((t) => t.id === form.id);

    const account: UserAccount = {
      id: isEditing ? form.id : `usr-guru-${Date.now()}`,
      username,
      password: password || existing?.password || 'guru123',
      role: 'guru',
      fullName,
      nip: nip || '-',
      subjects,
      classes,
      isActive: form.isActive,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    onSaveTeacher(account, !isEditing);
    setModalOpen(false);
  };

  const handleToggleActive = (t: UserAccount) => {
    onSaveTeacher({ ...t, isActive: !t.isActive }, false);
  };

  const handleConfirmResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || newPasswordInput.trim().length < 4) return;
    onSaveTeacher({ ...resetTarget, password: newPasswordInput.trim() }, false);
    setResetTarget(null);
    setNewPasswordInput('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Manajemen Akun Guru &amp; Penugasan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola akun pendidik, penugasan mata pelajaran, dan kelas yang diampu.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Tambah Akun Guru
        </button>
      </div>

      {/* Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama guru, NIP, username, atau mapel..."
            aria-label="Cari akun guru"
            className="w-full rounded-lg border border-slate-300 py-2 pr-3.5 pl-10 text-sm text-slate-900 outline-none focus:border-indigo-700"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3.5">Nama Lengkap &amp; NIP</th>
                <th className="px-4 py-3.5">Username</th>
                <th className="px-4 py-3.5">Mata Pelajaran</th>
                <th className="px-4 py-3.5">Kelas Diampu</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    Tidak ada akun guru yang cocok dengan pencarian.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{t.fullName}</p>
                      <p className="font-mono text-xs tabular-nums text-slate-500">NIP. {t.nip}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-700">{t.username}</td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {t.subjects.length > 0 ? t.subjects.join(', ') : '-'}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-700">
                      {t.classes.length > 0 ? t.classes.join(', ') : '-'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          t.isActive ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {t.isActive ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Aktif
                          </>
                        ) : (
                          <>
                            <UserX className="h-3.5 w-3.5" />
                            Nonaktif
                          </>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(t)}
                          aria-label={`Edit guru ${t.fullName}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(t);
                            setNewPasswordInput('');
                          }}
                          aria-label={`Reset sandi ${t.fullName}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 hover:text-indigo-700"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(t)}
                          aria-label={`${t.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${t.fullName}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                        >
                          {t.isActive ? (
                            <UserX className="h-4 w-4 text-amber-700" />
                          ) : (
                            <UserCheck className="h-4 w-4 text-emerald-700" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTeacher(t.id)}
                          aria-label={`Hapus guru ${t.fullName}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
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

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 id="teacher-modal-title" className="font-display text-lg font-bold text-slate-900">
                {isEditing ? 'Edit Data Akun Guru' : 'Tambah Akun Guru Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal guru"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="t-fullname" className="block text-xs font-semibold text-slate-700">
                  Nama Lengkap &amp; Gelar
                </label>
                <input
                  id="t-fullname"
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Contoh: Ahmad Hidayat, S.Pd."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="t-nip" className="block text-xs font-semibold text-slate-700">
                    NIP / NUPTK
                  </label>
                  <input
                    id="t-nip"
                    type="text"
                    value={form.nip}
                    onChange={(e) => setForm({ ...form, nip: e.target.value })}
                    placeholder="198501012010011001"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="t-username" className="block text-xs font-semibold text-slate-700">
                    Username Login
                  </label>
                  <input
                    id="t-username"
                    type="text"
                    required
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    placeholder="Contoh: ahmad.hidayat"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              {!isEditing && (
                <div>
                  <label htmlFor="t-pass" className="block text-xs font-semibold text-slate-700">
                    Kata Sandi Awal
                  </label>
                  <input
                    id="t-pass"
                    type="text"
                    required
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="Minimal 4 karakter"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="t-subjects" className="block text-xs font-semibold text-slate-700">
                  Mata Pelajaran Diampu (pisahkan dengan koma)
                </label>
                <input
                  id="t-subjects"
                  type="text"
                  value={form.subjectsText}
                  onChange={(e) => setForm({ ...form, subjectsText: e.target.value })}
                  placeholder="Contoh: Matematika, Fisika"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="t-classes" className="block text-xs font-semibold text-slate-700">
                  Kelas yang Diajar (pisahkan dengan koma)
                </label>
                <input
                  id="t-classes"
                  type="text"
                  value={form.classesText}
                  onChange={(e) => setForm({ ...form, classesText: e.target.value })}
                  placeholder="Contoh: X-1, X-2, XI-IPA-1"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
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
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
                >
                  Simpan Akun Guru
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Reset Kata Sandi Guru
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Tetapkan kata sandi baru untuk <strong>{resetTarget.fullName}</strong>.
            </p>
            <form onSubmit={handleConfirmResetPassword} className="mt-4 space-y-4">
              <div>
                <label htmlFor="reset-pwd-input" className="block text-xs font-semibold text-slate-700">
                  Kata Sandi Baru
                </label>
                <input
                  id="reset-pwd-input"
                  type="text"
                  required
                  minLength={4}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Minimal 4 karakter"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
                >
                  Perbarui Sandi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
