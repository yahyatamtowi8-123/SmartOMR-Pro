import React, { useRef, useState } from 'react';
import { Check, ImageUp, Moon, Palette, Sparkles, Sun, Trash2, Type } from 'lucide-react';
import {
  AppFontOption,
  AppearanceSettings,
  BackgroundAnimationOption,
  BackgroundImageOption,
} from '../types/omr';
import {
  ANIMATION_OPTIONS,
  BACKGROUND_PRESETS,
  COLOR_PALETTES,
  FONT_OPTIONS,
  resizeImageFileToDataUrl,
} from '../utils/appearanceHelpers';

interface AppearanceSettingsFieldsProps {
  appearance: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
}

export const AppearanceSettingsFields: React.FC<AppearanceSettingsFieldsProps> = ({
  appearance,
  onChange,
}) => {
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const isDark = appearance.themeMode === 'dark';
  const activePaletteId = appearance.colorPalette ?? 'emerald';

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, {
        maxWidth: 1280,
        maxHeight: 960,
        format: 'image/jpeg',
        quality: 0.78,
      });
      onChange({
        ...appearance,
        backgroundImageMode: 'custom',
        customBackgroundImageDataUrl: dataUrl,
      });
    } catch {
      setUploadError('Gambar latar belakang gagal diproses. Coba file JPG/PNG lain.');
    }
    if (bgFileRef.current) bgFileRef.current.value = '';
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Mode Terang / Gelap */}
      <div>
        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
          Mode Pencahayaan
        </span>
        <div
          role="group"
          aria-label="Pilih mode pencahayaan tema"
          className="mt-2 grid grid-cols-2 gap-2"
        >
          <button
            type="button"
            onClick={() => onChange({ ...appearance, themeMode: 'light' })}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              appearance.themeMode === 'light'
                ? 'border-transparent bg-[var(--app-accent)] text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Sun className="h-4 w-4" />
            Mode Terang
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...appearance, themeMode: 'dark' })}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
              appearance.themeMode === 'dark'
                ? 'border-transparent bg-[var(--app-accent)] text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <Moon className="h-4 w-4" />
            Mode Gelap
          </button>
        </div>
      </div>

      {/* 2. Variasi Warna Tema (untuk Mode Terang & Gelap) */}
      <div>
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Palette className="h-3.5 w-3.5" />
          Variasi Warna ({isDark ? 'Mode Gelap' : 'Mode Terang'})
        </span>
        <div
          role="group"
          aria-label="Pilih variasi warna tema"
          className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"
        >
          {COLOR_PALETTES.map((palette) => {
            const selected = activePaletteId === palette.id;
            const swatch = isDark ? palette.swatchDark : palette.swatchLight;
            const surfacePreview = isDark ? palette.dark.surface : palette.light.bg;
            return (
              <button
                key={palette.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange({ ...appearance, colorPalette: palette.id })}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-2 text-left transition-colors ${
                  selected
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-slate-900 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-black/10"
                    style={{ backgroundColor: surfacePreview }}
                  >
                    <span
                      className="h-3 w-3 rounded-sm"
                      style={{ backgroundColor: swatch }}
                    />
                  </span>
                  <span className="truncate text-xs font-semibold">{palette.label}</span>
                </span>
                {selected && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent-text)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Font Aplikasi */}
      <div>
        <label
          htmlFor="app-font-select"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <Type className="h-3.5 w-3.5" />
          Font Aplikasi
        </label>
        <select
          id="app-font-select"
          value={appearance.fontFamily}
          onChange={(e) =>
            onChange({ ...appearance, fontFamily: e.target.value as AppFontOption })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          {FONT_OPTIONS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label} — {f.description}
            </option>
          ))}
        </select>
      </div>

      {/* 4. Gambar Latar Belakang */}
      <div>
        <label
          htmlFor="app-bg-select"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          Gambar Latar Belakang Aplikasi
        </label>
        <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            id="app-bg-select"
            value={appearance.backgroundImageMode}
            onChange={(e) =>
              onChange({
                ...appearance,
                backgroundImageMode: e.target.value as BackgroundImageOption,
              })
            }
            className="w-full flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {BACKGROUND_PRESETS.map((bg) => (
              <option key={bg.id} value={bg.id}>
                {bg.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => bgFileRef.current?.click()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap sm:flex-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ImageUp className="h-3.5 w-3.5" />
              Unggah Gambar
            </button>
            {appearance.customBackgroundImageDataUrl && (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...appearance,
                    backgroundImageMode: 'none',
                    customBackgroundImageDataUrl: null,
                  })
                }
                aria-label="Hapus gambar latar kustom"
                className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <input
            ref={bgFileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleUploadBg}
            className="hidden"
          />
        </div>

        {uploadError && (
          <p className="mt-1 text-xs text-rose-600">{uploadError}</p>
        )}

        {appearance.backgroundImageMode !== 'none' && (
          <div className="mt-3">
            <label
              htmlFor="app-bg-opacity"
              className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Transparansi Latar Belakang:{' '}
              <span className="font-mono font-semibold">{appearance.backgroundOpacity}%</span>
            </label>
            <input
              id="app-bg-opacity"
              type="range"
              min={10}
              max={55}
              step={5}
              value={appearance.backgroundOpacity}
              onChange={(e) =>
                onChange({ ...appearance, backgroundOpacity: Number(e.target.value) })
              }
              className="mt-1 w-full accent-[var(--app-accent)]"
            />
          </div>
        )}
      </div>

      {/* 5. Animasi Latar Belakang */}
      <div>
        <label
          htmlFor="app-anim-select"
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Animasi Latar Aplikasi
        </label>
        <select
          id="app-anim-select"
          value={appearance.backgroundAnimation}
          onChange={(e) =>
            onChange({
              ...appearance,
              backgroundAnimation: e.target.value as BackgroundAnimationOption,
            })
          }
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          {ANIMATION_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
