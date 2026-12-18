import React, { useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Image as ImageIcon,
  ImageUp,
  Palette,
  Save,
  ScanLine,
  Sliders,
  Trash2,
} from 'lucide-react';
import { AppearanceSettings, SchoolSettings, UserAccount } from '../../types/omr';
import { resizeImageFileToDataUrl } from '../../utils/appearanceHelpers';
import { AppearanceSettingsFields } from '../AppearanceSettingsFields';

interface SchoolSettingsPanelProps {
  settings: SchoolSettings;
  appearance: AppearanceSettings;
  adminUser: UserAccount;
  onSaveSettings: (updated: SchoolSettings) => void;
  onUpdateAppearance: (next: AppearanceSettings) => void;
  onUpdateAdminCredentials: (username: string, password: string, fullName: string) => void;
}

export const SchoolSettingsPanel: React.FC<SchoolSettingsPanelProps> = ({
  settings,
  appearance,
  adminUser,
  onSaveSettings,
  onUpdateAppearance,
  onUpdateAdminCredentials,
}) => {
  const [form, setForm] = useState<SchoolSettings>({ ...settings });
  const [adminName, setAdminName] = useState(adminUser.fullName);
  const [adminUsername, setAdminUsername] = useState(adminUser.username);
  const [adminPassword, setAdminPassword] = useState(adminUser.password);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, {
        maxWidth: 256,
        maxHeight: 256,
        format: 'image/png',
      });
      setForm((prev) => ({ ...prev, schoolLogoDataUrl: dataUrl }));
    } catch {
      setLogoError('Gagal memproses file logo. Pastikan berformat PNG, JPG, atau WebP.');
    }
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...form,
      defaultKkm: Math.max(0, Math.min(100, Number(form.defaultKkm) || 75)),
      defaultOmrSensitivity: Math.max(
        0.14,
        Math.min(0.6, Number(form.defaultOmrSensitivity) || 0.3)
      ),
    });
    if (adminUsername.trim() && adminPassword.trim().length >= 4) {
      onUpdateAdminCredentials(
        adminUsername.trim(),
        adminPassword,
        adminName.trim() || adminUser.fullName
      );
    }
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="font-display text-lg font-bold text-slate-900 sm:text-2xl dark:text-white">
          Identitas Sekolah, Logo, Tampilan &amp; Kalibrasi
        </h1>
        <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
          Atur logo instansi, kop sekolah, tema tampilan aplikasi, dan kalibrasi sensor OMR.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
        {/* Ubah Logo Sekolah / Aplikasi */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <ImageIcon className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
            <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Ubah Logo Sekolah &amp; Aplikasi
            </h2>
          </div>

          <div className="mt-4 flex flex-col gap-3.5 sm:mt-5 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:h-20 sm:w-20 dark:border-slate-700 dark:bg-slate-800">
              {form.schoolLogoDataUrl ? (
                <img
                  src={form.schoolLogoDataUrl}
                  alt="Pratinjau Logo Sekolah"
                  className="h-full w-full object-contain p-1.5"
                />
              ) : (
                <ScanLine className="h-7 w-7 text-[var(--app-accent-text)] sm:h-8 sm:w-8" />
              )}
            </div>

            <div className="flex-1 space-y-2">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Logo yang diunggah tampil di halaman Login, bilah samping, kop LJK, dan laporan resmi PDF.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-accent)] bg-[var(--app-accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--app-accent-text)] hover:opacity-90 sm:px-3.5 sm:py-2"
                >
                  <ImageUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  Ubah / Unggah Logo
                </button>
                {form.schoolLogoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, schoolLogoDataUrl: null }))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 sm:px-3.5 sm:py-2"
                  >
                    <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    Reset Logo
                  </button>
                )}
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleUploadLogo}
                className="hidden"
              />
              {logoError && <p className="text-xs font-medium text-rose-600">{logoError}</p>}
            </div>
          </div>
        </section>

        {/* Kop Sekolah */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <Building2 className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
            <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Identitas Kop Sekolah &amp; Pejabat Penanda Tangan
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:mt-5 sm:grid-cols-2 sm:gap-4">
            <div>
              <label htmlFor="cfg-dept" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nama Dinas Pendidikan / Yayasan
              </label>
              <input
                id="cfg-dept"
                type="text"
                value={form.departmentName}
                onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                placeholder="Contoh: DINAS PENDIDIKAN PROVINSI RIAU"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="cfg-school" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nama Sekolah Resmi
              </label>
              <input
                id="cfg-school"
                type="text"
                required
                value={form.schoolName}
                onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                placeholder="SMA NEGERI 1 KABUN"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cfg-addr" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Alamat Lengkap Sekolah
              </label>
              <input
                id="cfg-addr"
                type="text"
                value={form.schoolAddress}
                onChange={(e) => setForm({ ...form, schoolAddress: e.target.value })}
                placeholder="Masukkan alamat lengkap sekolah"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:col-span-2">
              <div>
                <label htmlFor="cfg-year" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Tahun Pelajaran
                </label>
                <input
                  id="cfg-year"
                  type="text"
                  value={form.academicYear}
                  onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                  placeholder="Contoh: 2026/2027"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="cfg-sem" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Semester Aktif
                </label>
                <select
                  id="cfg-sem"
                  value={form.semester}
                  onChange={(e) => setForm({ ...form, semester: e.target.value as 'Ganjil' | 'Genap' })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cfg-kepsek" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nama &amp; Gelar Kepala Sekolah
              </label>
              <input
                id="cfg-kepsek"
                type="text"
                value={form.principalName}
                onChange={(e) => setForm({ ...form, principalName: e.target.value })}
                placeholder="Masukkan nama & gelar kepala sekolah"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="cfg-kepsek-nip" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                NIP Kepala Sekolah
              </label>
              <input
                id="cfg-kepsek-nip"
                type="text"
                value={form.principalNip}
                onChange={(e) => setForm({ ...form, principalNip: e.target.value })}
                placeholder="Masukkan NIP kepala sekolah"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
        </section>

        {/* Tampilan Aplikasi: Tema, Variasi Warna, Font, Latar, Animasi */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <Palette className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
            <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Tema, Variasi Warna, Font &amp; Animasi Aplikasi
            </h2>
          </div>

          <div className="mt-4 sm:mt-5">
            <AppearanceSettingsFields appearance={appearance} onChange={onUpdateAppearance} />
          </div>
        </section>

        {/* Kalibrasi Global & Kredensial Admin */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <Sliders className="h-4 w-4 text-[var(--app-accent-text)] sm:h-5 sm:w-5" />
            <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Standar KKM, Sensor OMR &amp; Akun Admin
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:mt-5 sm:grid-cols-2 sm:gap-4">
            <div>
              <label htmlFor="cfg-kkm" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                KKM Default Sekolah (0–100)
              </label>
              <input
                id="cfg-kkm"
                type="number"
                min={0}
                max={100}
                value={form.defaultKkm}
                onChange={(e) => setForm({ ...form, defaultKkm: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="cfg-omr" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Sensitivitas Default OMR:{' '}
                <span className="font-mono">{Math.round(form.defaultOmrSensitivity * 100)}%</span> arsiran hitam
              </label>
              <input
                id="cfg-omr"
                type="range"
                min={0.14}
                max={0.55}
                step={0.02}
                value={form.defaultOmrSensitivity}
                onChange={(e) =>
                  setForm({ ...form, defaultOmrSensitivity: Number(e.target.value) })
                }
                className="mt-3 w-full accent-[var(--app-accent)]"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Nilai lebih kecil lebih sensitif terhadap pensil tipis; nilai lebih besar mencegah bercak debu terbaca.
              </p>
            </div>

            <div>
              <label htmlFor="cfg-adm-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nama Administrator
              </label>
              <input
                id="cfg-adm-name"
                type="text"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cfg-adm-user" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Username Admin
                </label>
                <input
                  id="cfg-adm-user"
                  type="text"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="cfg-adm-pwd" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Kata Sandi Admin
                </label>
                <input
                  id="cfg-adm-pwd"
                  type="text"
                  minLength={4}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        </section>

        <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center sm:gap-4">
          {savedToast && (
            <span className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-700 sm:text-sm">
              <CheckCircle2 className="h-4 w-4" />
              Pengaturan sekolah berhasil disimpan.
            </span>
          )}
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:text-sm"
          >
            <Save className="h-4 w-4" />
            Simpan Pengaturan Sekolah
          </button>
        </div>
      </form>
    </div>
  );
};
