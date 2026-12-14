import { DetectedAnchors } from './omrImageProcessor';

export interface FrameQualityMetrics {
  sharpnessScore: number; // 0 - 100 (higher = sharper edges, less blur)
  brightnessScore: number; // 0 - 100 (0 = pitch black, 100 = bright white)
  motionDelta: number; // 0 - 255 average pixel difference vs previous frame
  isSharp: boolean;
  isSteady: boolean;
  isLowLight: boolean;
  anchorsLocked: boolean;
}

export const MIN_SHARPNESS_FOR_LOCK = 24;
export const MAX_MOTION_FOR_LOCK = 6.5;
export const LOW_LIGHT_BRIGHTNESS_THRESHOLD = 38;

/**
 * Estimates frame sharpness (anti-blur) using Laplacian / second-derivative edge energy
 * within the central LJK region of a grayscale buffer.
 */
export function computeFrameSharpness(
  gray: Uint8Array,
  width: number,
  height: number
): number {
  if (width < 12 || height < 12) return 0;

  const x0 = Math.floor(width * 0.12);
  const x1 = Math.ceil(width * 0.88);
  const y0 = Math.floor(height * 0.12);
  const y1 = Math.ceil(height * 0.88);

  let energySum = 0;
  let strongEdgeCount = 0;
  let samples = 0;

  for (let y = y0; y < y1 - 1; y += 2) {
    const row = y * width;
    for (let x = x0; x < x1 - 1; x += 2) {
      const idx = row + x;
      const center = gray[idx];
      const laplacian = Math.abs(
        4 * center - gray[idx - 1] - gray[idx + 1] - gray[idx - width] - gray[idx + width]
      );
      energySum += laplacian;
      if (laplacian > 48) strongEdgeCount++;
      samples++;
    }
  }

  if (samples === 0) return 0;
  const meanLap = energySum / samples;
  const edgeDensity = strongEdgeCount / samples;
  const rawScore = meanLap * 0.55 + edgeDensity * 165;
  return Math.max(0, Math.min(100, Math.round(rawScore)));
}

/**
 * Estimates average frame brightness (0..100) to detect low-light conditions for flash guidance.
 */
export function computeFrameBrightness(gray: Uint8Array): number {
  if (gray.length === 0) return 0;
  let sum = 0;
  const step = Math.max(1, Math.floor(gray.length / 4000));
  let count = 0;
  for (let i = 0; i < gray.length; i += step) {
    sum += gray[i];
    count++;
  }
  const mean = count > 0 ? sum / count : 0;
  return Math.max(0, Math.min(100, Math.round((mean / 255) * 100)));
}

/**
 * Computes average luma frame-to-frame difference to detect hand shake / camera motion.
 */
export function computeMotionDelta(
  prevGray: Uint8Array | null,
  currGray: Uint8Array
): number {
  if (!prevGray || prevGray.length !== currGray.length || currGray.length === 0) {
    return 0;
  }
  const step = Math.max(1, Math.floor(currGray.length / 3000));
  let diffSum = 0;
  let count = 0;
  for (let i = 0; i < currGray.length; i += step) {
    diffSum += Math.abs(currGray[i] - prevGray[i]);
    count++;
  }
  return count > 0 ? Number((diffSum / count).toFixed(2)) : 0;
}

/**
 * Verifies that detected 4 corner anchors remained stationary between consecutive frames.
 */
export function areAnchorsSteady(
  prev: DetectedAnchors | null,
  curr: DetectedAnchors,
  frameWidth: number,
  frameHeight: number
): boolean {
  if (!curr.autoDetected) return false;
  if (!prev || !prev.autoDetected) return true;

  const maxDx = Math.max(5, frameWidth * 0.02);
  const maxDy = Math.max(5, frameHeight * 0.02);

  const pairs: Array<[keyof Pick<DetectedAnchors, 'tl' | 'tr' | 'bl' | 'br'>]> = [
    ['tl'],
    ['tr'],
    ['bl'],
    ['br'],
  ];

  for (const [k] of pairs) {
    if (
      Math.abs(prev[k].x - curr[k].x) > maxDx ||
      Math.abs(prev[k].y - curr[k].y) > maxDy
    ) {
      return false;
    }
  }
  return true;
}

export function evaluateFrameStability(params: {
  currGray: Uint8Array;
  prevGray: Uint8Array | null;
  width: number;
  height: number;
  currAnchors: DetectedAnchors;
  prevAnchors: DetectedAnchors | null;
}): FrameQualityMetrics {
  const sharpnessScore = computeFrameSharpness(params.currGray, params.width, params.height);
  const brightnessScore = computeFrameBrightness(params.currGray);
  const motionDelta = computeMotionDelta(params.prevGray, params.currGray);
  const anchorsMoveSteady = areAnchorsSteady(
    params.prevAnchors,
    params.currAnchors,
    params.width,
    params.height
  );

  const isSharp = sharpnessScore >= MIN_SHARPNESS_FOR_LOCK;
  const isSteady =
    params.prevGray !== null && motionDelta <= MAX_MOTION_FOR_LOCK && anchorsMoveSteady;
  const isLowLight = brightnessScore < LOW_LIGHT_BRIGHTNESS_THRESHOLD;
  const anchorsLocked = params.currAnchors.autoDetected && isSharp && isSteady;

  return {
    sharpnessScore,
    brightnessScore,
    motionDelta,
    isSharp,
    isSteady,
    isLowLight,
    anchorsLocked,
  };
}
