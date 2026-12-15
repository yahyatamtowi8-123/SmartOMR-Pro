import React from 'react';
import { Loader2, LogOut, ScanLine, ShieldCheck } from 'lucide-react';

export interface AuthTransitionState {
  mode: 'login' | 'logout' | 'sync';
  title: string;
  subtitle: string;
}

interface AuthTransitionOverlayProps {
  transition: AuthTransitionState | null;
  logoUrl?: string | null;
  schoolName?: string;
}

export const AuthTransitionOverlay: React.FC<AuthTransitionOverlayProps> = ({
  transition,
  logoUrl,
  schoolName,
}) => {
  if (!transition) return null;

  const isLogout = transition.mode === 'logout';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="auth-transition-overlay"
      data-mode={transition.mode}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--app-bg)]/92 px-4 backdrop-blur-md transition-opacity duration-200"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-6 text-center shadow-2xl sm:p-7">
        {/* Animated Scanner Halo */}
        <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center">
          <div
            aria-hidden="true"
            className={`absolute inset-0 rounded-2xl border-2 border-dashed ${
              isLogout ? 'border-rose-400/70' : 'border-[var(--app-accent)]/60'
            } animate-spin`}
            style={{ animationDuration: '7s' }}
          />
          <div
            className={`relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl shadow-md ${
              isLogout
                ? 'bg-rose-600 text-white'
                : 'bg-[var(--app-accent)] text-white'
            }`}
          >
            {logoUrl && !isLogout ? (
              <img
                src={logoUrl}
                alt={schoolName || 'Logo Sekolah'}
                className="h-full w-full bg-white object-contain p-1.5"
              />
            ) : isLogout ? (
              <LogOut className="h-6 w-6 animate-pulse" />
            ) : (
              <ScanLine className="h-6 w-6 animate-pulse" />
            )}
            <span
              aria-hidden="true"
              className="animate-omr-laser pointer-events-none absolute inset-0 flex items-start"
            >
              <span className="h-0.5 w-full bg-white/90 shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
            </span>
          </div>
        </div>

        {/* Mini animated OMR progress dots */}
        <div className="mb-4 flex items-center justify-center gap-1.5" aria-hidden="true">
          <span className="h-2 w-2 rounded-full bg-[var(--app-accent)] animate-bounce [animation-delay:-0.24s]" />
          <span className="h-2 w-2 rounded-full bg-[var(--app-accent)] animate-bounce [animation-delay:-0.12s]" />
          <span className="h-2 w-2 rounded-full bg-[var(--app-accent)] animate-bounce" />
        </div>

        <h2 className="font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
          {transition.title}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {transition.subtitle}
        </p>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--app-accent-text)]" />
          {!isLogout && <ShieldCheck className="h-3.5 w-3.5 text-[var(--app-accent-text)]" />}
          <span>{isLogout ? 'Mengakhiri sesi aman...' : 'Memproses autentikasi...'}</span>
        </div>
      </div>
    </div>
  );
};
