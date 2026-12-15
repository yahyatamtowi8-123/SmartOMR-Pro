import {
  AnswerLetter,
  BubbleReadState,
  ExamConfig,
  PackageCode,
  PaperSizeOption,
  SchoolSettings,
} from '../types/omr';
import { buildLjkGeometry, getPaperSpec } from './ljkLayout';

export const CANONICAL_PX_PER_MM = 5;
export const CANONICAL_WIDTH = 210 * CANONICAL_PX_PER_MM; // 1050 (A4 default)
export const CANONICAL_HEIGHT = 297 * CANONICAL_PX_PER_MM; // 1485 (A4 default)

export function getCanonicalDimensions(paperSize: PaperSizeOption = 'a4'): {
  width: number;
  height: number;
} {
  const paper = getPaperSpec(paperSize);
  return {
    width: paper.widthMm * CANONICAL_PX_PER_MM,
    height: paper.heightMm * CANONICAL_PX_PER_MM,
  };
}

export interface Point2D {
  x: number;
  y: number;
}

export interface DetectedAnchors {
  tl: Point2D;
  tr: Point2D;
  bl: Point2D;
  br: Point2D;
  autoDetected: boolean;
}

export interface OmrBubbleSample {
  label: string;
  xPx: number;
  yPx: number;
  radiusPx: number;
  fillRatio: number;
  isFilled: boolean;
}

export interface OmrProcessingResult {
  success: boolean;
  errorMessage?: string;
  paperSize: PaperSizeOption;
  canonicalWidth: number;
  canonicalHeight: number;
  sourceWidth?: number;
  sourceHeight?: number;
  rawImageDataUrl?: string;
  anchors: DetectedAnchors;
  warpedCanvasDataUrl: string;
  nisnDigits: string[]; // length 10 ('0'-'9' or '?')
  nisnString: string;
  nisnFillSamples: OmrBubbleSample[][];
  packageCode: PackageCode;
  answers: BubbleReadState[];
  answerSamples: OmrBubbleSample[][];
  confidence: number;
}

/**
 * Solves 8x8 linear system (Gaussian elimination) to compute a 3x3 Homography matrix H
 * mapping destination canonical coordinates (u, v) -> source image coordinates (x, y).
 */
export function computeHomographyDstToSrc(
  dstPts: [Point2D, Point2D, Point2D, Point2D],
  srcPts: [Point2D, Point2D, Point2D, Point2D]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = dstPts[i];
    const { x, y } = srcPts[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[maxRow][col])) {
        maxRow = row;
      }
    }
    [A[col], A[maxRow]] = [A[maxRow], A[col]];
    [b[col], b[maxRow]] = [b[maxRow], b[col]];

    const pivot = A[col][col];
    if (Math.abs(pivot) < 1e-10) {
      return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    }

    for (let j = col; j < n; j++) A[col][j] /= pivot;
    b[col] /= pivot;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) {
        A[row][j] -= factor * A[col][j];
      }
      b[row] -= factor * b[col];
    }
  }

  return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
}

export function applyHomography(H: number[], u: number, v: number): Point2D {
  const w = H[6] * u + H[7] * v + H[8];
  if (Math.abs(w) < 1e-8) return { x: u, y: v };
  return {
    x: (H[0] * u + H[1] * v + H[2]) / w,
    y: (H[3] * u + H[4] * v + H[5]) / w,
  };
}

export function toGrayscale(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return gray;
}

function buildIntegralImage(gray: Uint8Array, width: number, height: number): Float64Array {
  const integral = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const srcOffset = (y - 1) * width;
    const dstOffset = y * stride;
    const prevOffset = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += gray[srcOffset + x - 1];
      integral[dstOffset + x] = integral[prevOffset + x] + rowSum;
    }
  }
  return integral;
}

function getBoxMean(
  integral: Float64Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number {
  const cx0 = Math.max(0, Math.min(width, Math.floor(x0)));
  const cy0 = Math.max(0, Math.min(height, Math.floor(y0)));
  const cx1 = Math.max(cx0 + 1, Math.min(width, Math.ceil(x1)));
  const cy1 = Math.max(cy0 + 1, Math.min(height, Math.ceil(y1)));
  const stride = width + 1;
  const sum =
    integral[cy1 * stride + cx1] -
    integral[cy0 * stride + cx1] -
    integral[cy1 * stride + cx0] +
    integral[cy0 * stride + cx0];
  const area = (cx1 - cx0) * (cy1 - cy0);
  return area > 0 ? sum / area : 255;
}

function findAnchorInQuadrant(
  gray: Uint8Array,
  integral: Float64Array,
  width: number,
  height: number,
  qx0: number,
  qy0: number,
  qx1: number,
  qy1: number,
  targetCorner: 'tl' | 'tr' | 'bl' | 'br',
  scanStep = 2
): Point2D | null {
  const xStart = Math.max(3, Math.floor(qx0 * width));
  const yStart = Math.max(3, Math.floor(qy0 * height));
  const xEnd = Math.min(width - 4, Math.floor(qx1 * width));
  const yEnd = Math.min(height - 4, Math.floor(qy1 * height));

  const visited = new Uint8Array(width * height);
  const minDim = Math.min(width, height);
  const minArea = Math.max(9, Math.floor((minDim * 0.0065) ** 2));
  const maxArea = Math.floor((minDim * 0.11) ** 2);
  const boxHalf = Math.max(20, Math.round(minDim * 0.048));
  const dirX = targetCorner === 'tl' || targetCorner === 'bl' ? 1 : -1;
  const dirY = targetCorner === 'tl' || targetCorner === 'tr' ? 1 : -1;

  let bestScore = -Infinity;
  let bestPoint: Point2D | null = null;

  const isDarkPixel = (x: number, y: number): boolean => {
    const val = gray[y * width + x];
    if (val > 200) return false;
    const localMean = getBoxMean(
      integral,
      width,
      height,
      x - boxHalf,
      y - boxHalf,
      x + boxHalf,
      y + boxHalf
    );
    // Inward paper check avoids dark table background adjacent to outer paper edge pulling localMean down
    const inwardShift = Math.round(boxHalf * 0.8);
    const inwardMean = getBoxMean(
      integral,
      width,
      height,
      x + dirX * inwardShift - boxHalf,
      y + dirY * inwardShift - boxHalf,
      x + dirX * inwardShift + boxHalf,
      y + dirY * inwardShift + boxHalf
    );
    const refMean = Math.max(localMean, inwardMean * 0.94);
    return val < refMean - 18;
  };

  for (let y = yStart; y < yEnd; y += scanStep) {
    for (let x = xStart; x < xEnd; x += scanStep) {
      const idx = y * width + x;
      if (visited[idx] || !isDarkPixel(x, y)) continue;

      const queueX: number[] = [x];
      const queueY: number[] = [y];
      visited[idx] = 1;
      let head = 0;
      let count = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;

      while (head < queueX.length && count < maxArea + 260) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < xStart || nx > xEnd || ny < yStart || ny > yEnd) continue;
          const nIdx = ny * width + nx;
          if (visited[nIdx]) continue;
          visited[nIdx] = 1;
          if (isDarkPixel(nx, ny)) {
            queueX.push(nx);
            queueY.push(ny);
          }
        }
      }

      if (count < minArea || count > maxArea) continue;
      // Reject dark desk edges or background clutter touching the image frame border
      if (minX <= 3 || minY <= 3 || maxX >= width - 4 || maxY >= height - 4) continue;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = bw / Math.max(1, bh);
      const fillDensity = count / (bw * bh);
      if (aspect < 0.56 || aspect > 1.75 || fillDensity < 0.56) continue;

      // Evaluate 4 side paper strips individually so 1 dark desk edge doesn't veto a real paper anchor,
      // while requiring >= 3 bright sides rejects dark desk corners & shadows cleanly.
      const pad = Math.max(3, Math.round(Math.max(bw, bh) * 0.42));
      const innerMean = getBoxMean(integral, width, height, minX, minY, maxX + 1, maxY + 1);
      const sideMeans = [
        getBoxMean(integral, width, height, minX, minY - pad, maxX + 1, minY),
        getBoxMean(integral, width, height, minX, maxY + 1, maxX + 1, maxY + 1 + pad),
        getBoxMean(integral, width, height, minX - pad, minY, minX, maxY + 1),
        getBoxMean(integral, width, height, maxX + 1, minY, maxX + 1 + pad, maxY + 1),
      ].sort((a, b) => b - a);

      const brightSideCount = sideMeans.filter((m) => m - innerMean >= 18 && m >= 42).length;
      if (brightSideCount < 3) continue;

      const surroundMean = (sideMeans[0] + sideMeans[1] + sideMeans[2]) / 3;
      const contrast = surroundMean - innerMean;
      if (contrast < 20 || surroundMean < 42) continue;

      // Sub-pixel darkness-weighted centroid inside the bounding box
      let wSum = 0;
      let wxSum = 0;
      let wySum = 0;
      const refLight = Math.min(255, surroundMean);
      for (let py = Math.max(0, minY - 1); py <= Math.min(height - 1, maxY + 1); py++) {
        for (let px = Math.max(0, minX - 1); px <= Math.min(width - 1, maxX + 1); px++) {
          const weight = Math.max(0, refLight - gray[py * width + px]);
          if (weight > 10) {
            wSum += weight;
            wxSum += px * weight;
            wySum += py * weight;
          }
        }
      }
      if (wSum <= 0) continue;

      const centroidX = wxSum / wSum;
      const centroidY = wySum / wSum;

      let cornerBonus = 0;
      if (targetCorner === 'tl') cornerBonus = -(centroidX / width + centroidY / height);
      if (targetCorner === 'tr') cornerBonus = centroidX / width - centroidY / height;
      if (targetCorner === 'bl') cornerBonus = -centroidX / width + centroidY / height;
      if (targetCorner === 'br') cornerBonus = centroidX / width + centroidY / height;

      const contrastBonus = Math.min(1.8, contrast / 80);
      const score =
        fillDensity * 2.3 +
        contrastBonus +
        (brightSideCount === 4 ? 0.35 : 0) +
        cornerBonus * 0.75 -
        Math.abs(1 - aspect);
      if (score > bestScore) {
        bestScore = score;
        bestPoint = { x: centroidX, y: centroidY };
      }
    }
  }

  return bestPoint;
}

function isValidAnchorQuad(
  tl: Point2D,
  tr: Point2D,
  bl: Point2D,
  br: Point2D,
  width: number,
  height: number
): boolean {
  if (tl.x >= tr.x || bl.x >= br.x || tl.y >= bl.y || tr.y >= br.y) {
    return false;
  }
  const topSpan = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const leftSpan = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  if (topSpan < width * 0.14 || leftSpan < height * 0.2) {
    return false;
  }
  // Shoelace area check: ensure anchors span a realistic portion of the image (supports 16:9 desktop webcams)
  const area =
    0.5 *
    Math.abs(
      tl.x * tr.y -
        tr.x * tl.y +
        tr.x * br.y -
        br.x * tr.y +
        br.x * bl.y -
        bl.x * br.y +
        bl.x * tl.y -
        tl.x * bl.y
    );
  return area >= width * height * 0.06;
}

export function detectCornerAnchors(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  paperSize: PaperSizeOption = 'a4'
): DetectedAnchors {
  const gray = toGrayscale(rgba, width, height);
  const integral = buildIntegralImage(gray, width, height);
  const paper = getPaperSpec(paperSize);
  const step = width <= 680 ? 1 : 2;

  let tl = findAnchorInQuadrant(gray, integral, width, height, 0.0, 0.0, 0.50, 0.46, 'tl', step);
  let tr = findAnchorInQuadrant(gray, integral, width, height, 0.50, 0.0, 1.0, 0.46, 'tr', step);
  let bl = findAnchorInQuadrant(gray, integral, width, height, 0.0, 0.54, 0.50, 1.0, 'bl', step);
  let br = findAnchorInQuadrant(gray, integral, width, height, 0.50, 0.54, 1.0, 1.0, 'br', step);

  if (tl && tr && bl && br && isValidAnchorQuad(tl, tr, bl, br, width, height)) {
    return { tl, tr, bl, br, autoDetected: true };
  }

  // Fallback fine pass with wider horizontal overlap for off-center 16:9 webcam / tilted tablet framing
  tl = tl ?? findAnchorInQuadrant(gray, integral, width, height, 0.0, 0.0, 0.62, 0.52, 'tl', 1);
  tr = tr ?? findAnchorInQuadrant(gray, integral, width, height, 0.38, 0.0, 1.0, 0.52, 'tr', 1);
  bl = bl ?? findAnchorInQuadrant(gray, integral, width, height, 0.0, 0.48, 0.62, 1.0, 'bl', 1);
  br = br ?? findAnchorInQuadrant(gray, integral, width, height, 0.38, 0.48, 1.0, 1.0, 'br', 1);

  if (tl && tr && bl && br && isValidAnchorQuad(tl, tr, bl, br, width, height)) {
    return { tl, tr, bl, br, autoDetected: true };
  }

  return {
    tl: tl ?? {
      x: (paper.anchors[0].cxMm / paper.widthMm) * width,
      y: (paper.anchors[0].cyMm / paper.heightMm) * height,
    },
    tr: tr ?? {
      x: (paper.anchors[1].cxMm / paper.widthMm) * width,
      y: (paper.anchors[1].cyMm / paper.heightMm) * height,
    },
    bl: bl ?? {
      x: (paper.anchors[2].cxMm / paper.widthMm) * width,
      y: (paper.anchors[2].cyMm / paper.heightMm) * height,
    },
    br: br ?? {
      x: (paper.anchors[3].cxMm / paper.widthMm) * width,
      y: (paper.anchors[3].cyMm / paper.heightMm) * height,
    },
    autoDetected: false,
  };
}

export function warpToCanonicalSheet(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  anchors: DetectedAnchors,
  paperSize: PaperSizeOption = 'a4'
): { warpedRgba: Uint8ClampedArray; width: number; height: number } {
  const paper = getPaperSpec(paperSize);
  const canonicalW = paper.widthMm * CANONICAL_PX_PER_MM;
  const canonicalH = paper.heightMm * CANONICAL_PX_PER_MM;

  const dstPts: [Point2D, Point2D, Point2D, Point2D] = [
    { x: paper.anchors[0].cxMm * CANONICAL_PX_PER_MM, y: paper.anchors[0].cyMm * CANONICAL_PX_PER_MM },
    { x: paper.anchors[1].cxMm * CANONICAL_PX_PER_MM, y: paper.anchors[1].cyMm * CANONICAL_PX_PER_MM },
    { x: paper.anchors[2].cxMm * CANONICAL_PX_PER_MM, y: paper.anchors[2].cyMm * CANONICAL_PX_PER_MM },
    { x: paper.anchors[3].cxMm * CANONICAL_PX_PER_MM, y: paper.anchors[3].cyMm * CANONICAL_PX_PER_MM },
  ];

  const srcPts: [Point2D, Point2D, Point2D, Point2D] = [
    anchors.tl,
    anchors.tr,
    anchors.bl,
    anchors.br,
  ];

  const H = computeHomographyDstToSrc(dstPts, srcPts);
  const out = new Uint8ClampedArray(canonicalW * canonicalH * 4);

  for (let dy = 0; dy < canonicalH; dy++) {
    for (let dx = 0; dx < canonicalW; dx++) {
      const denom = H[6] * dx + H[7] * dy + H[8];
      const sx = (H[0] * dx + H[1] * dy + H[2]) / denom;
      const sy = (H[3] * dx + H[4] * dy + H[5]) / denom;

      const outIdx = (dy * canonicalW + dx) * 4;
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);

      if (ix >= 0 && ix < srcW - 1 && iy >= 0 && iy < srcH - 1) {
        const fx = sx - ix;
        const fy = sy - iy;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const p00 = (iy * srcW + ix) * 4;
        const p10 = p00 + 4;
        const p01 = p00 + srcW * 4;
        const p11 = p01 + 4;

        out[outIdx] = srcRgba[p00] * w00 + srcRgba[p10] * w10 + srcRgba[p01] * w01 + srcRgba[p11] * w11;
        out[outIdx + 1] =
          srcRgba[p00 + 1] * w00 + srcRgba[p10 + 1] * w10 + srcRgba[p01 + 1] * w01 + srcRgba[p11 + 1] * w11;
        out[outIdx + 2] =
          srcRgba[p00 + 2] * w00 + srcRgba[p10 + 2] * w10 + srcRgba[p01 + 2] * w01 + srcRgba[p11 + 2] * w11;
        out[outIdx + 3] = 255;
      } else {
        out[outIdx] = 248;
        out[outIdx + 1] = 250;
        out[outIdx + 2] = 252;
        out[outIdx + 3] = 255;
      }
    }
  }

  return { warpedRgba: out, width: canonicalW, height: canonicalH };
}

function estimateLocalPaperWhite(
  gray: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radiusPx: number
): number {
  const innerR = radiusPx * 1.28;
  const outerR = radiusPx * 2.35;
  const innerR2 = innerR * innerR;
  const outerR2 = outerR * outerR;
  const minX = Math.max(0, Math.floor(cx - outerR));
  const maxX = Math.min(width - 1, Math.ceil(cx + outerR));
  const minY = Math.max(0, Math.floor(cy - outerR));
  const maxY = Math.min(height - 1, Math.ceil(cy + outerR));

  const ringSamples: number[] = [];
  for (let y = minY; y <= maxY; y += 2) {
    const dy = y - cy;
    for (let x = minX; x <= maxX; x += 2) {
      const dx = x - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= innerR2 && d2 <= outerR2) {
        ringSamples.push(gray[y * width + x]);
      }
    }
  }

  if (ringSamples.length === 0) return 235;
  ringSamples.sort((a, b) => a - b);
  const idx = Math.min(ringSamples.length - 1, Math.floor(ringSamples.length * 0.82));
  return Math.max(72, ringSamples[idx]);
}

function measureBubbleAtCenter(
  gray: Uint8Array,
  width: number,
  height: number,
  tx: number,
  ty: number,
  innerRadius: number,
  paperWhite: number,
  lowLightBoost: boolean
): number {
  const r2 = innerRadius * innerRadius;
  const minX = Math.max(0, Math.floor(tx - innerRadius));
  const maxX = Math.min(width - 1, Math.ceil(tx + innerRadius));
  const minY = Math.max(0, Math.floor(ty - innerRadius));
  const maxY = Math.min(height - 1, Math.ceil(ty + innerRadius));
  const normBase = Math.max(55, paperWhite);

  const noiseFloor = lowLightBoost ? 0.13 : 0.15;
  const fullBlackDrop = lowLightBoost ? 0.43 : 0.50;
  const strongThreshold = lowLightBoost ? 0.29 : 0.34;
  const coverageThreshold = lowLightBoost ? 0.23 : 0.27;
  const inkSpan = Math.max(0.15, fullBlackDrop - noiseFloor);

  const inkValues: number[] = [];
  let strongPixels = 0;
  let coveragePixels = 0;
  let inkSum = 0;

  for (let y = minY; y <= maxY; y++) {
    const dy = y - ty;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - tx;
      if (dx * dx + dy * dy <= r2) {
        const drop = Math.max(0, paperWhite - gray[y * width + x]);
        const rel = Math.min(1, drop / normBase);
        const ink = rel <= noiseFloor ? 0 : Math.min(1, (rel - noiseFloor) / inkSpan);
        inkValues.push(ink);
        inkSum += ink;
        if (rel >= strongThreshold) {
          strongPixels++;
        }
        if (rel >= coverageThreshold) {
          coveragePixels++;
        }
      }
    }
  }

  const totalPixels = inkValues.length;
  if (totalPixels === 0) return 0;

  inkValues.sort((a, b) => a - b);
  const medianInk = inkValues[Math.floor(totalPixels * 0.5)] ?? 0;
  const strongFrac = strongPixels / totalPixels;
  const coverageFrac = coveragePixels / totalPixels;
  const meanInk = inkSum / totalPixels;

  return Math.min(
    1,
    strongFrac * 0.28 + meanInk * 0.28 + medianInk * 0.24 + coverageFrac * 0.2
  );
}

function measureBubbleFillRatio(
  gray: Uint8Array,
  _integral: Float64Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radiusPx: number,
  lowLightBoost = false
): number {
  const innerRadius = Math.max(2.2, radiusPx * 0.66);
  const paperWhite = estimateLocalPaperWhite(gray, width, height, cx, cy, radiusPx);
  // Constrain local center search within 0.28*R so probe disk (0.66*R) stays strictly inside bubble outline (< 0.94*R)
  const step = Math.max(1, Math.round(radiusPx * 0.24));

  const offsets = [
    [0, 0],
    [-step, 0],
    [step, 0],
    [0, -step],
    [0, step],
    [-step, -step],
    [step, -step],
    [-step, step],
    [step, step],
  ];

  let bestScore = 0;
  for (const [ox, oy] of offsets) {
    const score = measureBubbleAtCenter(
      gray,
      width,
      height,
      cx + ox,
      cy + oy,
      innerRadius,
      paperWhite,
      lowLightBoost
    );
    if (score > bestScore) {
      bestScore = score;
    }
  }

  return bestScore;
}

interface GridTargetSample {
  xPx: number;
  yPx: number;
  radiusPx: number;
}

/**
 * Estimates a local 2D block offset (dx, dy) in [-5..+5] px after homography warp
 * to compensate for slight lens distortion, paper curl, or printer margin scaling.
 */
function estimateBlockGridOffset(
  gray: Uint8Array,
  width: number,
  height: number,
  bubbles: GridTargetSample[],
  lowLightBoost = false
): Point2D {
  if (bubbles.length === 0) return { x: 0, y: 0 };

  // Identify candidate darkened bubbles at (0,0) with widened probe so only genuine marks drive alignment
  const scored = bubbles.map((b) => {
    const pw = estimateLocalPaperWhite(gray, width, height, b.xPx, b.yPx, b.radiusPx);
    let bestProbe = 0;
    const probeStep = Math.max(2, Math.round(b.radiusPx * 0.45));
    for (const [ox, oy] of [
      [0, 0],
      [-probeStep, 0],
      [probeStep, 0],
      [0, -probeStep],
      [0, probeStep],
    ]) {
      const s = measureBubbleAtCenter(
        gray,
        width,
        height,
        b.xPx + ox,
        b.yPx + oy,
        Math.max(2.2, b.radiusPx * 0.62),
        pw,
        lowLightBoost
      );
      if (s > bestProbe) bestProbe = s;
    }
    return { b, pw, bestProbe };
  });

  const active = scored
    .filter((item) => item.bestProbe >= 0.26)
    .sort((a, b) => b.bestProbe - a.bestProbe)
    .slice(0, 18);

  if (active.length < 3) {
    return { x: 0, y: 0 };
  }

  const evalOffset = (dx: number, dy: number): number => {
    let total = 0;
    for (const item of active) {
      total += measureBubbleAtCenter(
        gray,
        width,
        height,
        item.b.xPx + dx,
        item.b.yPx + dy,
        Math.max(2.2, item.b.radiusPx * 0.66),
        item.pw,
        lowLightBoost
      );
    }
    return total / active.length;
  };

  let bestDx = 0;
  let bestDy = 0;
  let bestVal = evalOffset(0, 0);

  for (let dy = -8; dy <= 8; dy += 2) {
    for (let dx = -8; dx <= 8; dx += 2) {
      if (dx === 0 && dy === 0) continue;
      const val = evalOffset(dx, dy);
      if (val > bestVal + 0.015) {
        bestVal = val;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Refine +/- 1px around coarse optimum
  const baseDx = bestDx;
  const baseDy = bestDy;
  for (let dy = baseDy - 1; dy <= baseDy + 1; dy++) {
    for (let dx = baseDx - 1; dx <= baseDx + 1; dx++) {
      if (dx < -8 || dx > 8 || dy < -8 || dy > 8) continue;
      const val = evalOffset(dx, dy);
      if (val > bestVal + 0.006) {
        bestVal = val;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  return { x: bestDx, y: bestDy };
}

function isBubbleFilledWithBaseline(
  fillRatio: number,
  emptyBaseline: number,
  effectiveSens: number
): boolean {
  if (fillRatio < effectiveSens) return false;
  const minDelta = Math.max(0.11, effectiveSens * 0.4);
  const strongAbsolute = Math.max(0.58, effectiveSens + 0.24);
  return fillRatio - emptyBaseline >= minDelta || fillRatio >= strongAbsolute;
}

export function processCanonicalOrRawRgba(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  exam: Pick<ExamConfig, 'questionCount' | 'choiceCount' | 'packageMode' | 'paperSize'>,
  sensitivity: number,
  manualAnchors?: DetectedAnchors,
  lowLightBoost = false
): Omit<OmrProcessingResult, 'warpedCanvasDataUrl'> & { warpedRgba: Uint8ClampedArray } {
  const paperSize: PaperSizeOption = exam.paperSize ?? 'a4';
  const anchors = manualAnchors ?? detectCornerAnchors(srcRgba, srcW, srcH, paperSize);
  const {
    warpedRgba,
    width: canonicalWidth,
    height: canonicalHeight,
  } = warpToCanonicalSheet(srcRgba, srcW, srcH, anchors, paperSize);
  const effectiveSens = lowLightBoost
    ? Math.max(0.14, sensitivity * 0.88)
    : sensitivity;

  const gray = toGrayscale(warpedRgba, canonicalWidth, canonicalHeight);
  const integral = buildIntegralImage(gray, canonicalWidth, canonicalHeight);

  const spec = buildLjkGeometry(
    exam.questionCount,
    exam.choiceCount,
    exam.packageMode === 'multi',
    paperSize
  );

  // Calibrate per-block grid micro-offsets to absorb real camera lens warp & paper curl
  const nisnGridTargets: GridTargetSample[] = spec.nisnColumns.flatMap((col) =>
    col.bubbles.map((b) => ({
      xPx: b.xMm * CANONICAL_PX_PER_MM,
      yPx: b.yMm * CANONICAL_PX_PER_MM,
      radiusPx: b.radiusMm * CANONICAL_PX_PER_MM,
    }))
  );
  const nisnOffset = estimateBlockGridOffset(
    gray,
    canonicalWidth,
    canonicalHeight,
    nisnGridTargets,
    lowLightBoost
  );

  const nisnDigits: string[] = [];
  const nisnFillSamples: OmrBubbleSample[][] = [];
  let totalReadStrength = 0;
  let totalReadItems = 0;

  for (const col of spec.nisnColumns) {
    const rawSamples = col.bubbles.map((b) => {
      const xPx = b.xMm * CANONICAL_PX_PER_MM + nisnOffset.x;
      const yPx = b.yMm * CANONICAL_PX_PER_MM + nisnOffset.y;
      const radiusPx = b.radiusMm * CANONICAL_PX_PER_MM;
      const fillRatio = measureBubbleFillRatio(
        gray,
        integral,
        canonicalWidth,
        canonicalHeight,
        xPx,
        yPx,
        radiusPx,
        lowLightBoost
      );
      return {
        label: b.label,
        xPx,
        yPx,
        radiusPx,
        fillRatio,
      };
    });

    const sortedRatios = rawSamples.map((s) => s.fillRatio).sort((a, b) => a - b);
    const colEmptyBaseline = sortedRatios[Math.min(2, sortedRatios.length - 1)] ?? 0;

    const colSamples: OmrBubbleSample[] = rawSamples.map((s) => ({
      ...s,
      isFilled: isBubbleFilledWithBaseline(s.fillRatio, colEmptyBaseline, effectiveSens),
    }));

    nisnFillSamples.push(colSamples);
    const filled = colSamples.filter((s) => s.isFilled);
    if (filled.length === 1) {
      nisnDigits.push(filled[0].label);
      totalReadStrength += Math.min(1, filled[0].fillRatio / 0.68);
      totalReadItems++;
    } else if (filled.length > 1) {
      const sorted = [...filled].sort((a, b) => b.fillRatio - a.fillRatio);
      nisnDigits.push(sorted[0].label);
      totalReadStrength += 0.72;
      totalReadItems++;
    } else {
      nisnDigits.push('?');
      totalReadStrength += 0.25;
      totalReadItems++;
    }
  }

  let packageCode: PackageCode = 'A';
  if (exam.packageMode === 'multi') {
    const pkgScores = spec.packageBubbles.map((pkg) => ({
      code: pkg.code,
      ratio: measureBubbleFillRatio(
        gray,
        integral,
        canonicalWidth,
        canonicalHeight,
        pkg.xMm * CANONICAL_PX_PER_MM,
        pkg.yMm * CANONICAL_PX_PER_MM,
        pkg.radiusMm * CANONICAL_PX_PER_MM,
        lowLightBoost
      ),
    }));
    const sortedPkg = [...pkgScores].sort((a, b) => a.ratio - b.ratio);
    const pkgBaseline = sortedPkg[0]?.ratio ?? 0;
    let bestPkgFill = 0;
    for (const item of pkgScores) {
      if (
        isBubbleFilledWithBaseline(item.ratio, pkgBaseline, effectiveSens) &&
        item.ratio > bestPkgFill
      ) {
        bestPkgFill = item.ratio;
        packageCode = item.code;
      }
    }
  }

  // Calibrate offset per answer column separately to handle regional curvature
  const rowsPerCol = Math.ceil(spec.answerRows.length / spec.columnsCount);
  const colOffsets: Point2D[] = [];
  for (let colIdx = 0; colIdx < spec.columnsCount; colIdx++) {
    const colRows = spec.answerRows.slice(colIdx * rowsPerCol, (colIdx + 1) * rowsPerCol);
    const colTargets: GridTargetSample[] = colRows.flatMap((row) =>
      row.bubbles.map((b) => ({
        xPx: b.xMm * CANONICAL_PX_PER_MM,
        yPx: b.yMm * CANONICAL_PX_PER_MM,
        radiusPx: b.radiusMm * CANONICAL_PX_PER_MM,
      }))
    );
    colOffsets.push(
      estimateBlockGridOffset(gray, canonicalWidth, canonicalHeight, colTargets, lowLightBoost)
    );
  }

  const answers: BubbleReadState[] = [];
  const answerSamples: OmrBubbleSample[][] = [];

  spec.answerRows.forEach((row, rIdx) => {
    const colIdx = Math.floor(rIdx / rowsPerCol);
    const offset = colOffsets[colIdx] ?? { x: 0, y: 0 };

    const rawSamples = row.bubbles.map((b) => {
      const xPx = b.xMm * CANONICAL_PX_PER_MM + offset.x;
      const yPx = b.yMm * CANONICAL_PX_PER_MM + offset.y;
      const radiusPx = b.radiusMm * CANONICAL_PX_PER_MM;
      const fillRatio = measureBubbleFillRatio(
        gray,
        integral,
        canonicalWidth,
        canonicalHeight,
        xPx,
        yPx,
        radiusPx,
        lowLightBoost
      );
      return {
        label: b.label,
        xPx,
        yPx,
        radiusPx,
        fillRatio,
      };
    });

    const sortedRatios = rawSamples.map((s) => s.fillRatio).sort((a, b) => a - b);
    const rowEmptyBaseline =
      sortedRatios.length >= 4
        ? (sortedRatios[0] + sortedRatios[1]) / 2
        : sortedRatios[0] ?? 0;

    const rowSamples: OmrBubbleSample[] = rawSamples.map((s) => ({
      ...s,
      isFilled: isBubbleFilledWithBaseline(s.fillRatio, rowEmptyBaseline, effectiveSens),
    }));

    answerSamples.push(rowSamples);
    const filled = rowSamples.filter((s) => s.isFilled);
    if (filled.length === 0) {
      answers.push('KOSONG');
      totalReadStrength += 0.72;
      totalReadItems++;
    } else if (filled.length === 1) {
      answers.push(filled[0].label as AnswerLetter);
      totalReadStrength += Math.min(1, filled[0].fillRatio / 0.66);
      totalReadItems++;
    } else {
      const sorted = [...filled].sort((a, b) => b.fillRatio - a.fillRatio);
      const leadMargin = sorted[0].fillRatio - sorted[1].fillRatio;
      if (leadMargin >= Math.max(0.22, effectiveSens * 0.62) && sorted[1].fillRatio < 0.55) {
        answers.push(sorted[0].label as AnswerLetter);
        totalReadStrength += 0.88;
      } else {
        answers.push('GANDA');
        totalReadStrength += 0.58;
      }
      totalReadItems++;
    }
  });

  const rawConfidence =
    totalReadItems > 0
      ? Math.max(55, Math.min(99, Math.round((totalReadStrength / totalReadItems) * 100)))
      : 80;
  const confidence = anchors.autoDetected ? rawConfidence : Math.min(rawConfidence, 68);

  return {
    success: true,
    paperSize,
    canonicalWidth,
    canonicalHeight,
    anchors,
    warpedRgba,
    nisnDigits,
    nisnString: nisnDigits.join(''),
    nisnFillSamples,
    packageCode,
    answers,
    answerSamples,
    confidence,
  };
}

export function processImageSourceInBrowser(
  source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement,
  exam: Pick<ExamConfig, 'questionCount' | 'choiceCount' | 'packageMode' | 'paperSize'>,
  sensitivity: number,
  manualAnchors?: DetectedAnchors,
  lowLightBoost = false
): OmrProcessingResult {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth || 1280
      : source instanceof HTMLImageElement
        ? source.naturalWidth || source.width
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight || 720
      : source instanceof HTMLImageElement
        ? source.naturalHeight || source.height
        : source.height;

  const maxDim = 1800;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const workW = Math.max(100, Math.round(srcW * scale));
  const workH = Math.max(100, Math.round(srcH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) {
    throw new Error('Konteks Canvas 2D tidak tersedia pada browser ini.');
  }

  workCtx.drawImage(source, 0, 0, workW, workH);
  const imageData = workCtx.getImageData(0, 0, workW, workH);

  const scaledManualAnchors = manualAnchors
    ? {
        ...manualAnchors,
        tl: { x: manualAnchors.tl.x * scale, y: manualAnchors.tl.y * scale },
        tr: { x: manualAnchors.tr.x * scale, y: manualAnchors.tr.y * scale },
        bl: { x: manualAnchors.bl.x * scale, y: manualAnchors.bl.y * scale },
        br: { x: manualAnchors.br.x * scale, y: manualAnchors.br.y * scale },
      }
    : undefined;

  const core = processCanonicalOrRawRgba(
    imageData.data,
    workW,
    workH,
    exam,
    sensitivity,
    scaledManualAnchors,
    lowLightBoost
  );

  const outCanvas = document.createElement('canvas');
  outCanvas.width = core.canonicalWidth;
  outCanvas.height = core.canonicalHeight;
  const outCtx = outCanvas.getContext('2d');
  if (outCtx) {
    const outImg = outCtx.createImageData(core.canonicalWidth, core.canonicalHeight);
    outImg.data.set(core.warpedRgba);
    outCtx.putImageData(outImg, 0, 0);
  }

  return {
    success: core.success,
    paperSize: core.paperSize,
    canonicalWidth: core.canonicalWidth,
    canonicalHeight: core.canonicalHeight,
    sourceWidth: workW,
    sourceHeight: workH,
    rawImageDataUrl: workCanvas.toDataURL('image/jpeg', 0.88),
    anchors: {
      ...core.anchors,
      // Keep anchor coordinates in the same workW x workH coordinate space as rawImageDataUrl
    },
    warpedCanvasDataUrl: outCanvas.toDataURL('image/jpeg', 0.88),
    nisnDigits: core.nisnDigits,
    nisnString: core.nisnString,
    nisnFillSamples: core.nisnFillSamples,
    packageCode: core.packageCode,
    answers: core.answers,
    answerSamples: core.answerSamples,
    confidence: core.confidence,
  };
}

export function renderVirtualLjkToRgba(options: {
  exam: ExamConfig;
  school: Pick<SchoolSettings, 'schoolName' | 'departmentName'>;
  nisn: string;
  studentName?: string;
  className?: string;
  packageCode: PackageCode;
  answers: BubbleReadState[];
  withPerspectiveTilt?: boolean;
}): { rgba: Uint8ClampedArray; width: number; height: number } {
  const paperSize: PaperSizeOption = options.exam.paperSize ?? 'a4';
  const paper = getPaperSpec(paperSize);
  const width = paper.widthMm * CANONICAL_PX_PER_MM;
  const height = paper.heightMm * CANONICAL_PX_PER_MM;
  const rgba = new Uint8ClampedArray(width * height * 4);

  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 252;
    rgba[i + 1] = 253;
    rgba[i + 2] = 255;
    rgba[i + 3] = 255;
  }

  const drawRect = (x0: number, y0: number, w: number, h: number, r: number, g: number, b: number) => {
    const ix0 = Math.max(0, Math.floor(x0));
    const iy0 = Math.max(0, Math.floor(y0));
    const ix1 = Math.min(width, Math.ceil(x0 + w));
    const iy1 = Math.min(height, Math.ceil(y0 + h));
    for (let y = iy0; y < iy1; y++) {
      for (let x = ix0; x < ix1; x++) {
        const idx = (y * width + x) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
      }
    }
  };

  const drawCircle = (
    cx: number,
    cy: number,
    radius: number,
    filled: boolean,
    strokeR: number,
    strokeG: number,
    strokeB: number
  ) => {
    const ix0 = Math.max(0, Math.floor(cx - radius - 2));
    const ix1 = Math.min(width - 1, Math.ceil(cx + radius + 2));
    const iy0 = Math.max(0, Math.floor(cy - radius - 2));
    const iy1 = Math.min(height - 1, Math.ceil(cy + radius + 2));
    const rOuter2 = radius * radius;
    const rInner2 = Math.max(1, (radius - 1.5) * (radius - 1.5));
    const rFill2 = (radius * 0.86) ** 2;

    for (let y = iy0; y <= iy1; y++) {
      const dy = y - cy;
      for (let x = ix0; x <= ix1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        const idx = (y * width + x) * 4;
        if (filled && d2 <= rFill2) {
          rgba[idx] = 28;
          rgba[idx + 1] = 30;
          rgba[idx + 2] = 36;
        } else if (d2 <= rOuter2 && d2 >= rInner2) {
          rgba[idx] = strokeR;
          rgba[idx + 1] = strokeG;
          rgba[idx + 2] = strokeB;
        }
      }
    }
  };

  for (const anchor of paper.anchors) {
    drawRect(
      anchor.xMm * CANONICAL_PX_PER_MM,
      anchor.yMm * CANONICAL_PX_PER_MM,
      anchor.sizeMm * CANONICAL_PX_PER_MM,
      anchor.sizeMm * CANONICAL_PX_PER_MM,
      10,
      10,
      15
    );
  }

  const spec = buildLjkGeometry(
    options.exam.questionCount,
    options.exam.choiceCount,
    options.exam.packageMode === 'multi',
    paperSize
  );

  const nisnPadded = options.nisn.padStart(10, '0').slice(0, 10);
  spec.nisnColumns.forEach((col, cIdx) => {
    const targetDigit = nisnPadded[cIdx];
    col.bubbles.forEach((b) => {
      drawCircle(
        b.xMm * CANONICAL_PX_PER_MM,
        b.yMm * CANONICAL_PX_PER_MM,
        b.radiusMm * CANONICAL_PX_PER_MM,
        b.label === targetDigit,
        148,
        163,
        184
      );
    });
  });

  if (spec.includePackages) {
    spec.packageBubbles.forEach((b) => {
      drawCircle(
        b.xMm * CANONICAL_PX_PER_MM,
        b.yMm * CANONICAL_PX_PER_MM,
        b.radiusMm * CANONICAL_PX_PER_MM,
        b.code === options.packageCode,
        148,
        163,
        184
      );
    });
  }

  spec.answerRows.forEach((row, rIdx) => {
    const ans = options.answers[rIdx] ?? 'KOSONG';
    row.bubbles.forEach((b) => {
      const shouldFill =
        ans === b.label ||
        (ans === 'GANDA' && (b.label === 'A' || b.label === 'B'));
      drawCircle(
        b.xMm * CANONICAL_PX_PER_MM,
        b.yMm * CANONICAL_PX_PER_MM,
        b.radiusMm * CANONICAL_PX_PER_MM,
        shouldFill,
        148,
        163,
        184
      );
    });
  });

  if (!options.withPerspectiveTilt) {
    return { rgba, width, height };
  }

  const deskW = width + 130;
  const deskH = height + 120;
  const desk = new Uint8ClampedArray(deskW * deskH * 4);
  for (let i = 0; i < desk.length; i += 4) {
    desk[i] = 44;
    desk[i + 1] = 51;
    desk[i + 2] = 63;
    desk[i + 3] = 255;
  }

  const paperDst: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 70, y: 55 },
    { x: deskW - 70, y: 74 },
    { x: 52, y: deskH - 65 },
    { x: deskW - 54, y: deskH - 82 },
  ];
  const paperSrc: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: 0, y: height - 1 },
    { x: width - 1, y: height - 1 },
  ];
  const H = computeHomographyDstToSrc(paperDst, paperSrc);

  for (let y = 40; y < deskH - 45; y++) {
    for (let x = 40; x < deskW - 40; x++) {
      const pt = applyHomography(H, x, y);
      const sx = Math.round(pt.x);
      const sy = Math.round(pt.y);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        const srcIdx = (sy * width + sx) * 4;
        const dstIdx = (y * deskW + x) * 4;
        const lightFactor = 0.92 + 0.08 * (1 - x / deskW);
        desk[dstIdx] = Math.min(255, Math.round(rgba[srcIdx] * lightFactor));
        desk[dstIdx + 1] = Math.min(255, Math.round(rgba[srcIdx + 1] * lightFactor));
        desk[dstIdx + 2] = Math.min(255, Math.round(rgba[srcIdx + 2] * lightFactor));
      }
    }
  }

  return { rgba: desk, width: deskW, height: deskH };
}

export function generateSimulatedLjkCanvas(options: {
  exam: ExamConfig;
  school: SchoolSettings;
  nisn: string;
  studentName: string;
  className: string;
  packageCode: PackageCode;
  answers: BubbleReadState[];
}): HTMLCanvasElement {
  const paperSize: PaperSizeOption = options.exam.paperSize ?? 'a4';
  const paper = getPaperSpec(paperSize);
  const isHalf = paperSize === 'half_a4';
  const cW = paper.widthMm * CANONICAL_PX_PER_MM;
  const cH = paper.heightMm * CANONICAL_PX_PER_MM;

  const sheet = document.createElement('canvas');
  sheet.width = cW;
  sheet.height = cH;
  const ctx = sheet.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cW, cH);

  const px = (mm: number) => mm * CANONICAL_PX_PER_MM;
  const midX = paper.widthMm / 2;

  ctx.fillStyle = '#090d16';
  for (const a of paper.anchors) {
    ctx.fillRect(px(a.xMm), px(a.yMm), px(a.sizeMm), px(a.sizeMm));
  }

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = `bold ${isHalf ? 15 : 20}px sans-serif`;
  ctx.fillText(options.school.schoolName, px(midX), px(isHalf ? 12.5 : 19));
  ctx.font = `${isHalf ? 10 : 14}px sans-serif`;
  ctx.fillStyle = '#475569';
  ctx.fillText(`${options.exam.name} · ${options.exam.subject}`, px(midX), px(isHalf ? 17.5 : 25.5));
  ctx.fillText('LEMBAR JAWABAN KOMPUTER (LJK) — SMARTOMR PRO', px(midX), px(isHalf ? 22 : 31));

  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px(isHalf ? 15 : 22), px(paper.dividerTopYMm));
  ctx.lineTo(px(paper.widthMm - (isHalf ? 15 : 22)), px(paper.dividerTopYMm));
  ctx.stroke();

  // Left identity panel
  const leftX = isHalf ? 10 : 16;
  const leftW = isHalf ? 58 : 82;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = `bold ${isHalf ? 10 : 13}px sans-serif`;
  ctx.fillText('NAMA PESERTA:', px(leftX), px(isHalf ? 30.5 : 44));
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px(leftX), px(isHalf ? 32 : 46), px(leftW), px(isHalf ? 6.5 : 8));
  ctx.fillStyle = '#0f172a';
  ctx.font = `bold ${isHalf ? 11 : 15}px sans-serif`;
  ctx.fillText(options.studentName.toUpperCase().slice(0, isHalf ? 22 : 28), px(leftX + 1.5), px(isHalf ? 36.4 : 51.3));

  ctx.fillStyle = '#334155';
  ctx.font = `bold ${isHalf ? 10 : 13}px sans-serif`;
  ctx.fillText(`KELAS: ${options.className}`, px(leftX), px(isHalf ? 45 : 61));

  const spec = buildLjkGeometry(
    options.exam.questionCount,
    options.exam.choiceCount,
    options.exam.packageMode === 'multi',
    paperSize
  );

  ctx.fillStyle = '#334155';
  ctx.font = `bold ${isHalf ? 10 : 13}px sans-serif`;
  ctx.fillText('PAKET:', px(leftX), px(isHalf ? 54.5 : 73));
  for (const b of spec.packageBubbles) {
    const filled = spec.includePackages ? b.code === options.packageCode : b.code === 'A';
    ctx.beginPath();
    ctx.arc(px(b.xMm), px(b.yMm), px(b.radiusMm), 0, Math.PI * 2);
    if (filled) {
      ctx.fillStyle = '#18181b';
      ctx.fill();
    } else {
      ctx.strokeStyle = '#94a3b8';
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${isHalf ? 9 : 12}px sans-serif`;
      ctx.fillText(b.label, px(b.xMm), px(b.yMm));
    }
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1e293b';
  ctx.font = `bold ${isHalf ? 9.5 : 13}px sans-serif`;
  ctx.fillText(
    isHalf ? 'NISN (10 DIGIT)' : 'NOMOR INDUK SISWA NASIONAL (NISN)',
    px(isHalf ? 105 : 147),
    px(isHalf ? 30.5 : 43.5)
  );

  const nisnPadded = options.nisn.padStart(10, '0').slice(0, 10);
  spec.nisnColumns.forEach((col, cIdx) => {
    const digit = nisnPadded[cIdx];
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(px(col.writeBoxXMm), px(col.writeBoxYMm), px(col.writeBoxSizeMm), px(col.writeBoxSizeMm));
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${isHalf ? 12 : 16}px monospace`;
    ctx.fillText(
      digit,
      px(col.writeBoxXMm + col.writeBoxSizeMm / 2),
      px(col.writeBoxYMm + (isHalf ? 3.8 : 4.7))
    );

    col.bubbles.forEach((b) => {
      ctx.beginPath();
      ctx.arc(px(b.xMm), px(b.yMm), px(b.radiusMm), 0, Math.PI * 2);
      if (b.label === digit) {
        ctx.fillStyle = '#18181b';
        ctx.fill();
      } else {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.textBaseline = 'middle';
        ctx.font = `${isHalf ? 8 : 11}px sans-serif`;
        ctx.fillText(b.label, px(b.xMm), px(b.yMm));
        ctx.textBaseline = 'alphabetic';
      }
    });
  });

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px(isHalf ? 8 : 14), px(paper.dividerMidYMm));
  ctx.lineTo(px(paper.widthMm - (isHalf ? 8 : 14)), px(paper.dividerMidYMm));
  ctx.stroke();

  spec.answerRows.forEach((row, rIdx) => {
    if (row.questionNumber % 5 === 1 && row.questionNumber > 1) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const lineLen = isHalf
        ? spec.columnsCount === 2
          ? 48
          : 34
        : spec.columnsCount === 2
          ? 64
          : 48;
      ctx.moveTo(px(row.numberLabelXMm - 1.5), px(row.yMm - (isHalf ? 3.2 : 4.3)));
      ctx.lineTo(px(row.numberLabelXMm + lineLen), px(row.yMm - (isHalf ? 3.2 : 4.3)));
      ctx.stroke();
    }

    ctx.fillStyle = '#334155';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${isHalf ? 10 : 13}px monospace`;
    ctx.fillText(
      String(row.questionNumber).padStart(2, '0'),
      px(row.numberLabelXMm + (isHalf ? 4 : 5)),
      px(row.yMm)
    );

    const ans = options.answers[rIdx] ?? 'KOSONG';
    row.bubbles.forEach((b) => {
      const filled =
        ans === b.label ||
        (ans === 'GANDA' && (b.label === 'A' || b.label === 'B'));
      ctx.beginPath();
      ctx.arc(px(b.xMm), px(b.yMm), px(b.radiusMm), 0, Math.PI * 2);
      if (filled) {
        ctx.fillStyle = '#18181b';
        ctx.fill();
      } else {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'center';
        ctx.font = `bold ${isHalf ? 8.5 : 11}px sans-serif`;
        ctx.fillText(b.label, px(b.xMm), px(b.yMm));
      }
    });
  });

  const photoCanvas = document.createElement('canvas');
  photoCanvas.width = cW + 130;
  photoCanvas.height = cH + 115;
  const pCtx = photoCanvas.getContext('2d')!;
  pCtx.fillStyle = '#334155';
  pCtx.fillRect(0, 0, photoCanvas.width, photoCanvas.height);

  pCtx.save();
  pCtx.translate(photoCanvas.width / 2, photoCanvas.height / 2);
  pCtx.rotate(0.024);
  pCtx.shadowColor = 'rgba(0,0,0,0.35)';
  pCtx.shadowBlur = 24;
  pCtx.drawImage(sheet, -cW / 2, -cH / 2);
  pCtx.restore();

  return photoCanvas;
}
