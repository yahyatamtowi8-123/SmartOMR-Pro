import React from 'react';
import { Palette, RotateCcw, X } from 'lucide-react';
import { DEFAULT_APPEARANCE } from '../data/seedData';
import { AppearanceSettings } from '../types/omr';
import { AppearanceSettingsFields } from './AppearanceSettingsFields';

interface AppearanceSettingsModalProps {
  open: boolean;
  appearance: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  onClose: () => void;
}

export const AppearanceSettingsModal: React.FC<AppearanceSettingsModalProps> = ({
  open,
  appearance,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appearance-modal-title"
    >
      <div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-[var(--app-accent-text)]" />
            <h2
              id="appearance-modal-title"
              className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              Pengaturan Tampilan Aplikasi
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan tampilan"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 sm:mt-5">
          <AppearanceSettingsFields appearance={appearance} onChange={onChange} />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_APPEARANCE })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Bawaan
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--app-accent)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
