import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ScanLine } from 'lucide-react';

interface SplashScreenProps {
  logoUrl?: string | null;
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ logoUrl, onFinish }) => {
  const [progress, setProgress] = useState(0);
  const [filledBubbleIdx, setFilledBubbleIdx] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 2200;

    const frame = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / duration) * 100);
      setProgress(pct);
      setFilledBubbleIdx(Math.min(5, Math.floor((elapsed / duration) * 6)));
      if (elapsed < duration) {
        rafId = requestAnimationFrame(frame);
      } else {
        onFinish();
      }
    };

    let rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [onFinish]);

  const bubbleRows = [
    { q: '01', active: 1 },
    { q: '02', active: 3 },
    { q: '03', active: 2 },
    { q: '04', active: 0 },
    { q: '05', active: 4 },
  ];

  return (
    <div
      data-testid="splash-screen"
      className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 px-6 text-white"
    >
      {/* Subtle abstract LJK coordinate grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-15"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      <div className="relative z-10 flex max-w-lg flex-col items-center text-center">
        {/* Precision OMR Scanner Illustration */}
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative mb-8 w-52 rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 shadow-2xl"
        >
          {/* 4 corner anchors */}
          <div className="mb-3 flex items-center justify-between">
            <span className="h-2.5 w-2.5 bg-white" />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tracking-wider text-slate-400">
              <ScanLine className="h-3.5 w-3.5 text-emerald-400" />
              OMR LJK A4
            </span>
            <span className="h-2.5 w-2.5 bg-white" />
          </div>

          <div className="relative space-y-2 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/80 p-3">
            {/* Animated emerald laser line */}
            <div
              className="animate-omr-laser pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-emerald-400 shadow-[0_0_12px_2px_rgba(52,211,153,0.75)]"
            />

            {bubbleRows.map((row, rIdx) => (
              <div key={row.q} className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] text-slate-500">{row.q}</span>
                <div className="flex items-center gap-2">
                  {[0, 1, 2, 3, 4].map((opt) => {
                    const isMarked = opt === row.active && rIdx < filledBubbleIdx;
                    return (
                      <span
                        key={opt}
                        className={`h-3.5 w-3.5 rounded-full border transition-colors duration-200 ${
                          isMarked
                            ? 'border-emerald-400 bg-emerald-400'
                            : 'border-slate-700 bg-transparent'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between">
            <span className="h-2.5 w-2.5 bg-white" />
            <span className="font-mono text-[10px] text-emerald-400">NISN 10-DIGIT SYNC</span>
            <span className="h-2.5 w-2.5 bg-white" />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center"
        >
          {logoUrl && (
            <img
              src={logoUrl}
              alt="Logo Sekolah"
              className="mb-3 h-12 w-12 rounded-xl border border-slate-700 bg-white object-contain p-1"
            />
          )}
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
            SmartOMR Pro
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300 sm:text-base">
            Sistem Koreksi Lembar Jawaban &amp; Analisis Butir Soal Otomatis
          </p>
        </motion.div>
      </div>

      {/* Smooth bottom progress bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 px-6 pb-8">
        <div className="mx-auto flex max-w-md items-center gap-4">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-400">
            {Math.round(progress)}%
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onFinish}
        className="fixed right-6 bottom-6 z-30 rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 hover:text-white whitespace-nowrap"
      >
        Lewati
      </button>
    </div>
  );
};
