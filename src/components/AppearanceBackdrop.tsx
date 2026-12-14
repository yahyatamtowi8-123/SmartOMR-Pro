import React from 'react';
import { AppearanceSettings } from '../types/omr';
import { getPresetBackgroundDataUrl } from '../utils/appearanceHelpers';

interface AppearanceBackdropProps {
  appearance: AppearanceSettings;
}

export const AppearanceBackdrop: React.FC<AppearanceBackdropProps> = ({ appearance }) => {
  const isDark = appearance.themeMode === 'dark';
  const opacityFrac = Math.max(0.08, Math.min(0.6, (appearance.backgroundOpacity || 24) / 100));

  const bgImageUrl =
    appearance.backgroundImageMode === 'custom'
      ? appearance.customBackgroundImageDataUrl ?? null
      : getPresetBackgroundDataUrl(appearance.backgroundImageMode, isDark);

  const isTile = appearance.backgroundImageMode === 'geometric-grid';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Background Image Layer */}
      {bgImageUrl && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            backgroundImage: `url("${bgImageUrl}")`,
            backgroundSize: isTile ? '120px 120px' : 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: isTile ? 'repeat' : 'no-repeat',
            opacity: opacityFrac,
          }}
        />
      )}

      {/* Background Animation Layer */}
      {appearance.backgroundAnimation === 'grid-scan' && (
        <>
          <div
            className="animate-bg-grid-drift absolute inset-0 opacity-20 dark:opacity-25"
            style={{
              backgroundImage: isDark
                ? 'linear-gradient(to right, rgba(52,211,153,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(52,211,153,0.16) 1px, transparent 1px)'
                : 'linear-gradient(to right, rgba(16,185,129,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.14) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />
          <div className="animate-omr-laser absolute inset-x-0 top-0 h-0.5 bg-emerald-400/40" />
        </>
      )}

      {appearance.backgroundAnimation === 'floating-orbs' && (
        <>
          <div
            className={`animate-bg-float-slow absolute -top-24 -left-24 h-96 w-96 rounded-full blur-3xl ${
              isDark ? 'bg-emerald-500/15' : 'bg-emerald-400/20'
            }`}
          />
          <div
            className={`animate-bg-float-reverse absolute right-0 -bottom-24 h-96 w-96 rounded-full blur-3xl ${
              isDark ? 'bg-indigo-500/15' : 'bg-indigo-400/15'
            }`}
          />
        </>
      )}

      {appearance.backgroundAnimation === 'wave-mesh' && (
        <svg
          className="animate-bg-wave-slide absolute bottom-0 left-0 h-72 w-[120%] max-w-none opacity-30 dark:opacity-25"
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
        >
          <path
            fill={isDark ? '#059669' : '#10b981'}
            fillOpacity="0.24"
            d="M0,192L80,176C160,160,320,128,480,138.7C640,149,800,203,960,213.3C1120,224,1280,192,1360,176L1440,160L1440,320L1360,320C1280,320,1120,320,960,320C800,320,640,320,480,320C320,320,160,320,80,320L0,320Z"
          />
          <path
            fill={isDark ? '#4f46e5' : '#6366f1'}
            fillOpacity="0.18"
            d="M0,256L80,245.3C160,235,320,213,480,192C640,171,800,149,960,154.7C1120,160,1280,192,1360,208L1440,224L1440,320L1360,320C1280,320,1120,320,960,320C800,320,640,320,480,320C320,320,160,320,80,320L0,320Z"
          />
        </svg>
      )}
    </div>
  );
};
