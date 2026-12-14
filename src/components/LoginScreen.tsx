import React, { useState } from 'react';
import { Eye, EyeOff, LogIn, Moon, ScanLine, Sun } from 'lucide-react';
import { AppearanceSettings, SchoolSettings, UserAccount } from '../types/omr';
import { AppearanceBackdrop } from './AppearanceBackdrop';

interface LoginScreenProps {
  school: SchoolSettings;
  appearance: AppearanceSettings;
  users: UserAccount[];
  onLoginSuccess: (user: UserAccount) => void;
  onToggleTheme: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  school,
  appearance,
  users,
  onLoginSuccess,
  onToggleTheme,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedUser = username.trim().toLowerCase();
    if (!trimmedUser || !password) {
      setErrorMsg('Harap isi Username / NIP dan Kata Sandi.');
      return;
    }

    const matched = users.find(
      (u) =>
        u.username.toLowerCase() === trimmedUser ||
        u.nip.toLowerCase() === trimmedUser
    );

    if (!matched) {
      setErrorMsg('Akun tidak ditemukan. Periksa kembali Username / NIP Anda.');
      return;
    }

    if (!matched.isActive) {
      setErrorMsg('Akun ini sedang dinonaktifkan oleh Administrator sekolah.');
      return;
    }

    if (matched.password !== password) {
      setErrorMsg('Kata sandi salah. Silakan periksa kembali kata sandi Anda.');
      return;
    }

    onLoginSuccess(matched);
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <AppearanceBackdrop appearance={appearance} />

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={appearance.themeMode === 'dark' ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
        className="fixed top-4 right-4 z-20 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-3 py-2 text-xs font-semibold text-slate-700 backdrop-blur-sm transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {appearance.themeMode === 'dark' ? (
          <>
            <Sun className="h-4 w-4 text-amber-400" />
            <span>Terang</span>
          </>
        ) : (
          <>
            <Moon className="h-4 w-4 text-indigo-600" />
            <span>Gelap</span>
          </>
        )}
      </button>

      <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white/95 p-7 shadow-sm backdrop-blur-sm sm:p-9 dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex flex-col items-center text-center">
          {school.schoolLogoDataUrl ? (
            <img
              src={school.schoolLogoDataUrl}
              alt={`Logo ${school.schoolName}`}
              className="h-14 w-14 rounded-xl border border-slate-200 bg-white object-contain p-1 dark:border-slate-700"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <ScanLine className="h-6 w-6" />
            </div>
          )}

          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            SmartOMR Pro
          </h1>
          <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
            {school.schoolName}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Username / NIP
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username atau NIP"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Kata Sandi
            </label>
            <div className="relative mt-1.5">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-11 pl-3.5 text-sm text-slate-900 outline-none transition-colors focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
            >
              <LogIn className="h-4 w-4" />
              Masuk
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
