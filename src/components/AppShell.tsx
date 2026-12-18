import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  Loader2,
  LogOut,
  Menu,
  Moon,
  Palette,
  RefreshCw,
  ScanLine,
  Shield,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { AppearanceSettings, AuthSession, SchoolSettings } from '../types/omr';
import { AppearanceBackdrop } from './AppearanceBackdrop';
import { AppearanceSettingsModal } from './AppearanceSettingsModal';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface NavMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface AppShellProps {
  session: AuthSession;
  school: SchoolSettings;
  appearance: AppearanceSettings;
  onUpdateAppearance?: (next: AppearanceSettings) => void;
  menuItems: NavMenuItem[];
  activeMenuId: string;
  onSelectMenu: (id: string) => void;
  onLogout: () => void;
  logoutBusy?: boolean;
  firebaseUser?: User | null;
  cloudSyncActive?: boolean;
  onGoogleConnect?: () => Promise<void>;
  onCloudPush?: () => Promise<void>;
  onCloudPull?: () => Promise<void>;
  cloudBusy?: boolean;
  cloudNotice?: string | null;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  session,
  school,
  appearance,
  onUpdateAppearance,
  menuItems,
  activeMenuId,
  onSelectMenu,
  onLogout,
  logoutBusy = false,
  firebaseUser,
  cloudSyncActive = false,
  onGoogleConnect,
  onCloudPush,
  onCloudPull,
  cloudBusy = false,
  cloudNotice = null,
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [appearanceModalOpen, setAppearanceModalOpen] = useState(false);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);

  const isAdmin = session.role === 'admin';
  const activeMenu = menuItems.find((m) => m.id === activeMenuId) ?? menuItems[0];

  const handleSelect = (id: string) => {
    onSelectMenu(id);
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--app-sidebar)] text-slate-100">
      <div className="border-b border-white/10 px-5 py-4 sm:py-5">
        <div className="flex items-center gap-2.5">
          {school.schoolLogoDataUrl ? (
            <img
              src={school.schoolLogoDataUrl}
              alt={`Logo ${school.schoolName}`}
              className="h-9 w-9 shrink-0 rounded-lg border border-white/15 bg-white object-contain p-0.5"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent)] text-white">
              <ScanLine className="h-5 w-5" />
            </div>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            SmartOMR Pro
          </span>
        </div>
        <div className="mt-3.5 flex items-center gap-2 rounded-md bg-[var(--app-accent)]/90 px-2.5 py-1.5 text-xs font-semibold text-white">
          {isAdmin ? (
            <Shield className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <UserCheck className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">
            {isAdmin ? 'PORTAL ADMINISTRATOR' : `PORTAL GURU — ${session.fullName}`}
          </span>
        </div>
      </div>

      <nav aria-label="Menu Navigasi Utama" className="flex-1 space-y-1 overflow-y-auto px-3 py-3.5">
        {menuItems.map((item) => {
          const isActive = item.id === activeMenuId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[var(--app-accent)] text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="mb-3 px-1">
          <p className="truncate text-xs font-semibold text-white">{session.fullName}</p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
            NIP. {session.nip || '-'}
          </p>
        </div>
        <button
          type="button"
          disabled={logoutBusy}
          aria-busy={logoutBusy}
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-rose-500 hover:bg-rose-700 hover:text-white disabled:opacity-60"
        >
          {logoutBusy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Keluar...</span>
            </>
          ) : (
            <>
              <LogOut className="h-4 w-4" />
              <span>Keluar (Logout)</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen w-full bg-[var(--app-bg)] text-slate-900 dark:text-slate-100">
      <AppearanceBackdrop appearance={appearance} />

      {/* Desktop Sidebar */}
      <aside className="relative z-20 hidden w-68 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[82vw] flex-col">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Tutup Menu Navigasi"
              className="absolute top-3 right-3 z-20 rounded-lg bg-white/15 p-2 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Compact Precision Top Bar */}
        <header className="sticky top-0 z-30 flex h-13 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-sm sm:h-15 sm:gap-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka Menu Navigasi"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
              <span className="hidden truncate font-medium text-slate-500 sm:inline dark:text-slate-400">
                {school.schoolName}
              </span>
              <span className="hidden text-slate-300 sm:inline dark:text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="truncate font-semibold text-slate-900 dark:text-white">
                {activeMenu?.label}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="hidden text-xs font-medium text-slate-500 md:inline whitespace-nowrap dark:text-slate-400">
              {school.academicYear ? `${school.academicYear} · ${school.semester}` : `Semester ${school.semester}`}
            </span>

            {isAdmin && (
              <>
                {onUpdateAppearance && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAppearance({
                        ...appearance,
                        themeMode: appearance.themeMode === 'dark' ? 'light' : 'dark',
                      })
                    }
                    aria-label={
                      appearance.themeMode === 'dark' ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {appearance.themeMode === 'dark' ? (
                      <Sun className="h-4 w-4 text-amber-400" />
                    ) : (
                      <Moon className="h-4 w-4 text-[var(--app-accent-text)]" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCloudModalOpen(true)}
                  aria-label="Sinkronisasi Google dan Cloud"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap sm:px-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Cloud className="h-3.5 w-3.5 text-[var(--app-accent-text)]" />
                  <span className="hidden sm:inline">
                    {firebaseUser || cloudSyncActive ? 'Cloud & Sheets' : 'Google Sync'}
                  </span>
                </button>

                {onUpdateAppearance && (
                  <button
                    type="button"
                    onClick={() => setAppearanceModalOpen(true)}
                    aria-label="Pengaturan Tampilan"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap sm:px-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Palette className="h-3.5 w-3.5 text-[var(--app-accent-text)]" />
                    <span className="hidden sm:inline">Tampilan</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              disabled={logoutBusy}
              aria-busy={logoutBusy}
              onClick={onLogout}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap disabled:opacity-60 sm:px-3 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {logoutBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span>{logoutBusy ? 'Keluar...' : 'Keluar'}</span>
            </button>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-3 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      {isAdmin && onUpdateAppearance && (
        <AppearanceSettingsModal
          open={appearanceModalOpen}
          appearance={appearance}
          onChange={onUpdateAppearance}
          onClose={() => setAppearanceModalOpen(false)}
        />
      )}

      {isAdmin && cloudModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-sync-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2
                id="cloud-sync-title"
                className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white"
              >
                Akun Google &amp; Sinkronisasi Cloud
              </h2>
              <button
                type="button"
                onClick={() => setCloudModalOpen(false)}
                aria-label="Tutup modal sinkronisasi"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {firebaseUser ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Terhubung sebagai {firebaseUser.displayName || firebaseUser.email}
                  </p>
                  <p className="mt-0.5 text-emerald-700 dark:text-emerald-400">
                    {firebaseUser.email} · Sinkronisasi otomatis Cloud SQL &amp; sinyal real-time aktif
                  </p>
                </div>
              ) : cloudSyncActive ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Sinkronisasi Otomatis Cloud SQL Aktif
                  </p>
                  <p className="mt-0.5 text-emerald-700 dark:text-emerald-400">
                    Data &amp; tampilan sekolah tersinkron otomatis ke Cloud SQL PostgreSQL. Hubungkan akun Google jika ingin memakai ekspor Google Sheets.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Masuk dengan akun Google untuk mengaktifkan sinkronisasi otomatis Cloud SQL antar perangkat serta ekspor/impor Google Sheets.
                </p>
              )}

              {onGoogleConnect && (
                <GoogleSignInButton
                  onClick={() => void onGoogleConnect()}
                  disabled={cloudBusy}
                  label={firebaseUser ? 'Ganti / Segarkan Akses Google' : 'Sign in with Google'}
                />
              )}

              {(firebaseUser || cloudSyncActive) && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => void onCloudPush?.()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
                  >
                    {cloudBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Cloud className="h-3.5 w-3.5" />
                    )}
                    Simpan ke Cloud SQL
                  </button>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => void onCloudPull?.()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Muat dari Cloud SQL
                  </button>
                </div>
              )}

              {cloudNotice && (
                <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {cloudNotice}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
