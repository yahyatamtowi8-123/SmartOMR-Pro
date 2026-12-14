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
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Identitas Sekolah, Logo, Tampilan &amp; Kalibrasi Sistem
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Atur logo instansi, kop sekolah, tema tampilan aplikasi, dan kalibrasi sensor OMR secara terpusat.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Ubah Logo Sekolah / Aplikasi */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <ImageIcon className="h-5 w-5 text-indigo-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Ubah Logo Sekolah &amp; Aplikasi
            </h2>
          </div>

          <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {form.schoolLogoDataUrl ? (
                <img
                  src={form.schoolLogoDataUrl}
                  alt="Pratinjau Logo Sekolah"
                  className="h-full w-full object-contain p-1.5"
                />
              ) : (
                <ScanLine className="h-8 w-8 text-emerald-700" />
              )}
            </div>

            <div className="flex-1 space-y-2">
              <p className="text-xs leading-relaxed text-slate-600">
                Logo yang diunggah akan tampil di halaman Login, bilah samping aplikasi, kop template LJK, dan laporan resmi PDF.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-700 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                >
                  <ImageUp className="h-4 w-4" />
                  Ubah / Unggah Logo
                </button>
                {form.schoolLogoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, schoolLogoDataUrl: null }))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-4 w-4" />
                    Reset Logo Bawaan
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
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <Building2 className="h-5 w-5 text-indigo-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Identitas Kop Sekolah &amp; Pejabat Penanda Tangan
            </h2>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-dept" className="block text-xs font-semibold text-slate-700">
                Nama Dinas Pendidikan / Yayasan
              </label>
              <input
                id="cfg-dept"
                type="text"
                required
                value={form.departmentName}
                onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="cfg-school" className="block text-xs font-semibold text-slate-700">
                Nama Sekolah Resmi
              </label>
              <input
                id="cfg-school"
                type="text"
                required
                value={form.schoolName}
                onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cfg-addr" className="block text-xs font-semibold text-slate-700">
                Alamat Lengkap Sekolah
              </label>
              <input
                id="cfg-addr"
                type="text"
                required
                value={form.schoolAddress}
                onChange={(e) => setForm({ ...form, schoolAddress: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="cfg-year" className="block text-xs font-semibold text-slate-700">
                Tahun Pelajaran
              </label>
              <input
                id="cfg-year"
                type="text"
                required
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                placeholder="2026/2027"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="cfg-sem" className="block text-xs font-semibold text-slate-700">
                Semester Aktif
              </label>
              <select
                id="cfg-sem"
                value={form.semester}
                onChange={(e) => setForm({ ...form, semester: e.target.value as 'Ganjil' | 'Genap' })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>

            <div>
              <label htmlFor="cfg-kepsek" className="block text-xs font-semibold text-slate-700">
                Nama &amp; Gelar Kepala Sekolah
              </label>
              <input
                id="cfg-kepsek"
                type="text"
                required
                value={form.principalName}
                onChange={(e) => setForm({ ...form, principalName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="cfg-kepsek-nip" className="block text-xs font-semibold text-slate-700">
                NIP Kepala Sekolah
              </label>
              <input
                id="cfg-kepsek-nip"
                type="text"
                value={form.principalNip}
                onChange={(e) => setForm({ ...form, principalNip: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm"
              />
            </div>
          </div>
        </section>

        {/* Tampilan Aplikasi: Tema, Font, Latar, Animasi */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <Palette className="h-5 w-5 text-indigo-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Tema, Font, Gambar Latar &amp; Animasi Aplikasi
            </h2>
          </div>

          <div className="mt-5">
            <AppearanceSettingsFields appearance={appearance} onChange={onUpdateAppearance} />
          </div>
        </section>

        {/* Kalibrasi Global & Kredensial Admin */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <Sliders className="h-5 w-5 text-indigo-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Standar KKM, Kalibrasi Sensor OMR &amp; Akun Admin
            </h2>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-kkm" className="block text-xs font-semibold text-slate-700">
                KKM Default Sekolah (0–100)
              </label>
              <input
                id="cfg-kkm"
                type="number"
                min={0}
                max={100}
                value={form.defaultKkm}
                onChange={(e) => setForm({ ...form, defaultKkm: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label htmlFor="cfg-omr" className="block text-xs font-semibold text-slate-700">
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
                className="mt-3 w-full accent-indigo-700"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Nilai lebih kecil lebih sensitif terhadap pensil tipis; nilai lebih besar mencegah bercak debu terbaca.
              </p>
            </div>

            <div>
              <label htmlFor="cfg-adm-name" className="block text-xs font-semibold text-slate-700">
                Nama Administrator
              </label>
              <input
                id="cfg-adm-name"
                type="text"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cfg-adm-user" className="block text-xs font-semibold text-slate-700">
                  Username Admin
                </label>
                <input
                  id="cfg-adm-user"
                  type="text"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="cfg-adm-pwd" className="block text-xs font-semibold text-slate-700">
                  Kata Sandi Admin
                </label>
                <input
                  id="cfg-adm-pwd"
                  type="text"
                  minLength={4}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm"
                />
              </div>
            </div>
          </div>
        </section>

        <div className="flex items-center justify-end gap-4">
          {savedToast && (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Pengaturan sekolah berhasil disimpan.
            </span>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800"
          >
            <Save className="h-4 w-4" />
            Simpan Pengaturan Sekolah
          </button>
        </div>
      </form>
    </div>
  );
};
