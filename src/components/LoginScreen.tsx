import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, LogIn, Moon, ScanLine, Sun } from 'lucide-react';
import { loginWithSchoolCredentials } from '../services/hybridSync';
import { AppearanceSettings, SchoolSettings, UserAccount } from '../types/omr';
import { AppearanceBackdrop } from './AppearanceBackdrop';
import { GoogleSignInButton } from './GoogleSignInButton';

interface LoginScreenProps {
  school: SchoolSettings;
  appearance: AppearanceSettings;
  users: UserAccount[];
  onLoginSuccess: (user: UserAccount, schoolToken?: string | null) => void | Promise<void>;
  onGoogleLogin?: () => Promise<void>;
  onToggleTheme: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  school,
  appearance,
  users,
  onLoginSuccess,
  onGoogleLogin,
  onToggleTheme,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isBusy = loginBusy || googleBusy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);

    const trimmedUser = username.trim().toLowerCase();
    if (!trimmedUser || !password) {
      setErrorMsg('Harap isi Username / NIP dan Kata Sandi.');
      return;
    }

    setLoginBusy(true);
    try {
      const cloudRes = await loginWithSchoolCredentials(trimmedUser, password);
      if (cloudRes.status === 'ok') {
        await onLoginSuccess(cloudRes.user, cloudRes.token);
        return;
      }

      if (cloudRes.status === 'rejected') {
        setErrorMsg(cloudRes.error);
        return;
      }

      // Offline / unconfigured Cloud SQL fallback to local user directory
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

      await onLoginSuccess(matched, null);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    if (!onGoogleLogin || isBusy) return;
    setErrorMsg(null);
    setGoogleBusy(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal masuk dengan akun Google. Silakan coba lagi.'
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-[var(--app-bg)] px-3.5 py-6 sm:px-4 sm:py-10">
      <AppearanceBackdrop appearance={appearance} />

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={appearance.themeMode === 'dark' ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
        className="fixed top-3 right-3 z-20 inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 text-xs font-semibold text-slate-700 backdrop-blur-sm transition-colors hover:bg-slate-100 sm:top-4 sm:right-4 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {appearance.themeMode === 'dark' ? (
          <>
            <Sun className="h-3.5 w-3.5 text-amber-400" />
            <span>Terang</span>
          </>
        ) : (
          <>
            <Moon className="h-3.5 w-3.5 text-[var(--app-accent-text)]" />
            <span>Gelap</span>
          </>
        )}
      </button>

      <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white/95 p-5 shadow-sm backdrop-blur-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex flex-col items-center text-center">
          {school.schoolLogoDataUrl ? (
            <img
              src={school.schoolLogoDataUrl}
              alt={`Logo ${school.schoolName}`}
              className="h-12 w-12 rounded-xl border border-slate-200 bg-white object-contain p-1 sm:h-14 sm:w-14 dark:border-slate-700"
            />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--app-accent)] text-white sm:h-12 sm:w-12">
              <ScanLine className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          )}

          <h1 className="mt-3 font-display text-xl font-bold tracking-tight text-slate-900 sm:mt-4 sm:text-2xl dark:text-white">
            SmartOMR Pro
          </h1>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--app-accent-text)] sm:text-xs">
            {school.schoolName}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5 sm:mt-6 sm:space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-medium text-slate-700 sm:text-sm dark:text-slate-200"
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
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-[var(--app-accent)] focus:ring-2 focus:ring-[var(--app-accent-soft)] sm:mt-1.5 sm:px-3.5 sm:py-2.5 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-700 sm:text-sm dark:text-slate-200"
            >
              Kata Sandi
            </label>
            <div className="relative mt-1 sm:mt-1.5">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan kata sandi"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3 text-sm text-slate-900 outline-none transition-colors focus:border-[var(--app-accent)] focus:ring-2 focus:ring-[var(--app-accent-soft)] sm:py-2.5 sm:pr-11 sm:pl-3.5 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-2.5 pt-1 sm:space-y-3 sm:pt-2">
            <button
              type="submit"
              disabled={isBusy}
              aria-busy={loginBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:cursor-not-allowed disabled:opacity-75"
            >
              {loginBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  <span>Masuk</span>
                </>
              )}
            </button>

            {onGoogleLogin && (
              <>
                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  <span className="mx-3 shrink text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    atau
                  </span>
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                </div>
                <GoogleSignInButton
                  onClick={() => void handleGoogleClick()}
                  disabled={isBusy}
                  label={googleBusy ? 'Menghubungkan...' : 'Sign in with Google'}
                />
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

