import React, { useState } from 'react';
import {
  LogOut,
  Menu,
  Moon,
  Palette,
  ScanLine,
  Shield,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { AppearanceSettings, AuthSession, SchoolSettings } from '../types/omr';
import { AppearanceBackdrop } from './AppearanceBackdrop';
import { AppearanceSettingsModal } from './AppearanceSettingsModal';

export interface NavMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface AppShellProps {
  session: AuthSession;
  school: SchoolSettings;
  appearance: AppearanceSettings;
  onUpdateAppearance: (next: AppearanceSettings) => void;
  menuItems: NavMenuItem[];
  activeMenuId: string;
  onSelectMenu: (id: string) => void;
  onLogout: () => void;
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
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [appearanceModalOpen, setAppearanceModalOpen] = useState(false);

  const isAdmin = session.role === 'admin';
  const activeMenu = menuItems.find((m) => m.id === activeMenuId) ?? menuItems[0];

  const handleSelect = (id: string) => {
    onSelectMenu(id);
    setMobileNavOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="border-b border-slate-800 px-5 py-5">
        <div className="flex items-center gap-2.5">
          {school.schoolLogoDataUrl ? (
            <img
              src={school.schoolLogoDataUrl}
              alt={`Logo ${school.schoolName}`}
              className="h-9 w-9 shrink-0 rounded-lg border border-slate-700 bg-white object-contain p-0.5"
            />
          ) : (
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white ${
                isAdmin ? 'bg-indigo-600' : 'bg-emerald-600'
              }`}
            >
              <ScanLine className="h-5 w-5" />
            </div>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            SmartOMR Pro
          </span>
        </div>
        <div
          className={`mt-4 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
            isAdmin
              ? 'bg-indigo-700/90 text-indigo-50'
              : 'bg-emerald-700/90 text-emerald-50'
          }`}
        >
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

      <nav aria-label="Menu Navigasi Utama" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {menuItems.map((item) => {
          const isActive = item.id === activeMenuId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                isActive
                  ? isAdmin
                    ? 'bg-indigo-700 text-white'
                    : 'bg-emerald-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="mb-3 px-1">
          <p className="truncate text-xs font-semibold text-white">{session.fullName}</p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
            NIP. {session.nip || '-'}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-rose-600 hover:bg-rose-700 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Keluar (Logout)
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen w-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <AppearanceBackdrop appearance={appearance} />

      {/* Desktop Sidebar */}
      <aside className="relative z-20 hidden w-68 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Tutup Menu Navigasi"
              className="absolute top-3 right-3 z-20 rounded-lg bg-slate-800 p-2 text-slate-200 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka Menu Navigasi"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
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

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-xs font-medium text-slate-500 md:inline whitespace-nowrap dark:text-slate-400">
              {school.academicYear} · {school.semester}
            </span>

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
                <Moon className="h-4 w-4 text-indigo-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setAppearanceModalOpen(true)}
              aria-label="Pengaturan Tampilan"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Palette className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Tampilan</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      <AppearanceSettingsModal
        open={appearanceModalOpen}
        appearance={appearance}
        onChange={onUpdateAppearance}
        onClose={() => setAppearanceModalOpen(false)}
      />
    </div>
  );
};
