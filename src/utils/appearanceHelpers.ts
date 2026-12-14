import {
  AppFontOption,
  AppearanceSettings,
  BackgroundImageOption,
  ColorPaletteOption,
} from '../types/omr';

export interface ColorPaletteSpec {
  id: ColorPaletteOption;
  label: string;
  description: string;
  swatchLight: string;
  swatchDark: string;
  light: {
    bg: string;
    surface: string;
    surfaceMuted: string;
    border: string;
    sidebar: string;
    accent: string;
    accentHover: string;
    accentText: string;
    accentSoft: string;
  };
  dark: {
    bg: string;
    surface: string;
    surfaceMuted: string;
    border: string;
    sidebar: string;
    accent: string;
    accentHover: string;
    accentText: string;
    accentSoft: string;
  };
}

export const COLOR_PALETTES: ColorPaletteSpec[] = [
  {
    id: 'emerald',
    label: 'Zamrud Klasik',
    description: 'Hijau zamrud segar & bersih',
    swatchLight: '#047857',
    swatchDark: '#10b981',
    light: {
      bg: '#f4f8f6',
      surface: '#ffffff',
      surfaceMuted: '#edf5f1',
      border: '#dce8e1',
      sidebar: '#0c1a17',
      accent: '#047857',
      accentHover: '#065f46',
      accentText: '#047857',
      accentSoft: 'rgba(4, 120, 87, 0.1)',
    },
    dark: {
      bg: '#06110e',
      surface: '#0b1915',
      surfaceMuted: '#11251f',
      border: '#1a332b',
      sidebar: '#071411',
      accent: '#059669',
      accentHover: '#10b981',
      accentText: '#34d399',
      accentSoft: 'rgba(16, 185, 129, 0.16)',
    },
  },
  {
    id: 'indigo',
    label: 'Nila Akademik',
    description: 'Biru nila formal & fokus',
    swatchLight: '#4338ca',
    swatchDark: '#6366f1',
    light: {
      bg: '#f4f6fb',
      surface: '#ffffff',
      surfaceMuted: '#eef1fa',
      border: '#dde2f2',
      sidebar: '#0f172a',
      accent: '#4338ca',
      accentHover: '#3730a3',
      accentText: '#4338ca',
      accentSoft: 'rgba(67, 56, 202, 0.1)',
    },
    dark: {
      bg: '#070b18',
      surface: '#0d1326',
      surfaceMuted: '#141c38',
      border: '#1f294d',
      sidebar: '#080c1c',
      accent: '#4f46e5',
      accentHover: '#6366f1',
      accentText: '#818cf8',
      accentSoft: 'rgba(99, 102, 241, 0.18)',
    },
  },
  {
    id: 'ocean',
    label: 'Biru Samudra',
    description: 'Biru laut jernih & sejuk',
    swatchLight: '#0369a1',
    swatchDark: '#0ea5e9',
    light: {
      bg: '#f2f8fc',
      surface: '#ffffff',
      surfaceMuted: '#e8f3fa',
      border: '#d6e7f2',
      sidebar: '#091926',
      accent: '#0369a1',
      accentHover: '#075985',
      accentText: '#0369a1',
      accentSoft: 'rgba(3, 105, 161, 0.1)',
    },
    dark: {
      bg: '#05101b',
      surface: '#0a1929',
      surfaceMuted: '#10253b',
      border: '#19334d',
      sidebar: '#061220',
      accent: '#0284c7',
      accentHover: '#0ea5e9',
      accentText: '#38bdf8',
      accentSoft: 'rgba(14, 165, 233, 0.16)',
    },
  },
  {
    id: 'plum',
    label: 'Ungu Anggrek',
    description: 'Violet lembut & modern',
    swatchLight: '#6d28d9',
    swatchDark: '#8b5cf6',
    light: {
      bg: '#f7f5fb',
      surface: '#ffffff',
      surfaceMuted: '#f0ecfa',
      border: '#e2dbf2',
      sidebar: '#171026',
      accent: '#6d28d9',
      accentHover: '#5b21b6',
      accentText: '#6d28d9',
      accentSoft: 'rgba(109, 40, 217, 0.1)',
    },
    dark: {
      bg: '#0d0818',
      surface: '#140e24',
      surfaceMuted: '#1d1533',
      border: '#2b2047',
      sidebar: '#0f091d',
      accent: '#7c3aed',
      accentHover: '#8b5cf6',
      accentText: '#a78bfa',
      accentSoft: 'rgba(139, 92, 246, 0.18)',
    },
  },
  {
    id: 'rose',
    label: 'Merah Delima',
    description: 'Mawar hangat & tegas',
    swatchLight: '#be123c',
    swatchDark: '#f43f5e',
    light: {
      bg: '#fbf5f6',
      surface: '#ffffff',
      surfaceMuted: '#f9ecef',
      border: '#efdde2',
      sidebar: '#200f15',
      accent: '#be123c',
      accentHover: '#9f1239',
      accentText: '#be123c',
      accentSoft: 'rgba(190, 18, 60, 0.1)',
    },
    dark: {
      bg: '#14080d',
      surface: '#1d0d14',
      surfaceMuted: '#29131d',
      border: '#3d1c2b',
      sidebar: '#16090e',
      accent: '#e11d48',
      accentHover: '#f43f5e',
      accentText: '#fda4af',
      accentSoft: 'rgba(244, 63, 94, 0.18)',
    },
  },
  {
    id: 'amber',
    label: 'Emas Hangat',
    description: 'Kuning keemasan & netral hangat',
    swatchLight: '#b45309',
    swatchDark: '#f59e0b',
    light: {
      bg: '#faf7f2',
      surface: '#ffffff',
      surfaceMuted: '#f6efe4',
      border: '#ebe0cf',
      sidebar: '#1c150c',
      accent: '#b45309',
      accentHover: '#92400e',
      accentText: '#b45309',
      accentSoft: 'rgba(180, 83, 9, 0.1)',
    },
    dark: {
      bg: '#130e07',
      surface: '#1c150b',
      surfaceMuted: '#271e10',
      border: '#3a2d18',
      sidebar: '#140f08',
      accent: '#d97706',
      accentHover: '#f59e0b',
      accentText: '#fbbf24',
      accentSoft: 'rgba(245, 158, 11, 0.18)',
    },
  },
];

export function getPaletteSpec(paletteId?: ColorPaletteOption): ColorPaletteSpec {
  return COLOR_PALETTES.find((p) => p.id === paletteId) ?? COLOR_PALETTES[0];
}

export const FONT_OPTIONS: Array<{
  id: AppFontOption;
  label: string;
  description: string;
  sansFamily: string;
  displayFamily: string;
}> = [
  {
    id: 'jakarta',
    label: 'Plus Jakarta & DM Sans',
    description: 'Modern EdTech (Bawaan)',
    sansFamily: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    displayFamily: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
  },
  {
    id: 'poppins',
    label: 'Poppins',
    description: 'Geometris Bersih',
    sansFamily: '"Poppins", ui-sans-serif, system-ui, sans-serif',
    displayFamily: '"Poppins", ui-sans-serif, system-ui, sans-serif',
  },
  {
    id: 'nunito',
    label: 'Nunito',
    description: 'Ramah & Nyaman Dibaca',
    sansFamily: '"Nunito", ui-sans-serif, system-ui, sans-serif',
    displayFamily: '"Nunito", ui-sans-serif, system-ui, sans-serif',
  },
  {
    id: 'ibm_plex',
    label: 'IBM Plex Sans',
    description: 'Akademik Formal',
    sansFamily: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
    displayFamily: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
  },
];

export const BACKGROUND_PRESETS: Array<{
  id: BackgroundImageOption;
  label: string;
}> = [
  { id: 'none', label: 'Polos (Tanpa Gambar)' },
  { id: 'geometric-grid', label: 'Pola Grid LJK Presisi' },
  { id: 'campus-waves', label: 'Gelombang Akademik' },
  { id: 'emerald-prism', label: 'Geometris Zamrud' },
  { id: 'custom', label: 'Gambar Kustom Unggahan' },
];

export const ANIMATION_OPTIONS: Array<{
  id: AppearanceSettings['backgroundAnimation'];
  label: string;
}> = [
  { id: 'none', label: 'Nonaktif (Statis)' },
  { id: 'grid-scan', label: 'Grid & Garis Pindai Halus' },
  { id: 'floating-orbs', label: 'Cahaya Mengambang Lembut' },
  { id: 'wave-mesh', label: 'Gelombang Harmonis' },
];

export function getPresetBackgroundDataUrl(
  mode: BackgroundImageOption,
  isDark: boolean
): string | null {
  if (mode === 'none' || mode === 'custom') return null;

  if (mode === 'geometric-grid') {
    const stroke = isDark ? 'rgba(52,211,153,0.16)' : 'rgba(15,118,110,0.14)';
    const dot = isDark ? 'rgba(99,102,241,0.22)' : 'rgba(79,70,229,0.16)';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><path d="M120 0H0v120" fill="none" stroke="${stroke}" stroke-width="1"/><circle cx="30" cy="30" r="3" fill="${dot}"/><circle cx="90" cy="90" r="3" fill="${dot}"/><circle cx="90" cy="30" r="2" fill="none" stroke="${stroke}" stroke-width="1"/></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  if (mode === 'campus-waves') {
    const bg1 = isDark ? '%230f172a' : '%23ecfdf5';
    const c1 = isDark ? 'rgba(16,185,129,0.22)' : 'rgba(16,185,129,0.22)';
    const c2 = isDark ? 'rgba(79,70,229,0.24)' : 'rgba(99,102,241,0.16)';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="${bg1}"/><path d="M0 320 Q 200 220 400 310 T 800 290 L 800 500 L 0 500 Z" fill="${c1}"/><path d="M0 390 Q 240 310 480 390 T 800 350 L 800 500 L 0 500 Z" fill="${c2}"/></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  // emerald-prism
  const p1 = isDark ? 'rgba(16,185,129,0.2)' : 'rgba(5,150,105,0.16)';
  const p2 = isDark ? 'rgba(56,189,248,0.16)' : 'rgba(59,130,246,0.14)';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><polygon points="0,0 320,0 160,260" fill="${p1}"/><polygon points="320,0 640,0 480,260" fill="${p2}"/><polygon points="160,260 480,260 320,480" fill="${p1}"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function applyAppearanceToDocument(appearance: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = appearance.themeMode === 'dark';
  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const palette = getPaletteSpec(appearance.colorPalette);
  const tokens = isDark ? palette.dark : palette.light;
  root.setAttribute('data-palette', palette.id);
  root.style.setProperty('--app-bg', tokens.bg);
  root.style.setProperty('--app-surface', tokens.surface);
  root.style.setProperty('--app-surface-muted', tokens.surfaceMuted);
  root.style.setProperty('--app-border', tokens.border);
  root.style.setProperty('--app-sidebar', tokens.sidebar);
  root.style.setProperty('--app-accent', tokens.accent);
  root.style.setProperty('--app-accent-hover', tokens.accentHover);
  root.style.setProperty('--app-accent-text', tokens.accentText);
  root.style.setProperty('--app-accent-soft', tokens.accentSoft);

  const fontSpec = FONT_OPTIONS.find((f) => f.id === appearance.fontFamily) ?? FONT_OPTIONS[0];
  root.style.setProperty('--font-sans', fontSpec.sansFamily);
  root.style.setProperty('--font-display', fontSpec.displayFamily);
}

/**
 * Safely resizes an uploaded image (logo or wallpaper) on an offscreen canvas
 * so it stores cleanly inside localStorage without hitting QuotaExceededError.
 */
export function resizeImageFileToDataUrl(
  file: File,
  options: { maxWidth: number; maxHeight: number; format?: 'image/png' | 'image/jpeg'; quality?: number }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          options.maxWidth / Math.max(1, img.naturalWidth || img.width),
          options.maxHeight / Math.max(1, img.naturalHeight || img.height)
        );
        const w = Math.max(16, Math.round((img.naturalWidth || img.width) * scale));
        const h = Math.max(16, Math.round((img.naturalHeight || img.height) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Konteks gambar tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const fmt = options.format ?? 'image/png';
        const dataUrl = canvas.toDataURL(fmt, options.quality ?? 0.85);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Berkas gambar tidak dapat dibaca.'));
    };
    img.src = url;
  });
}
