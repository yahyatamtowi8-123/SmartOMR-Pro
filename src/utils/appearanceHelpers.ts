import { AppFontOption, AppearanceSettings, BackgroundImageOption } from '../types/omr';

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
  if (appearance.themeMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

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
