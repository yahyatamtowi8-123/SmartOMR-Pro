import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFrameBrightness,
  computeFrameSharpness,
  computeMotionDelta,
  evaluateFrameStability,
} from './omrCameraStability';
import { DetectedAnchors } from './omrImageProcessor';

function createSharpPattern(w: number, h: number): Uint8Array {
  const buf = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Crisp high-contrast checkerboard/printed text pattern
      const stripe = (x % 8 < 2 || y % 10 < 2) ? 20 : 240;
      buf[y * w + x] = stripe;
    }
  }
  return buf;
}

function createBlurryPattern(w: number, h: number): Uint8Array {
  const sharp = createSharpPattern(w, h);
  const blurred = new Uint8Array(w * h);
  // Strong 7x7 box blur
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = Math.max(0, Math.min(w - 1, x + dx));
          const ny = Math.max(0, Math.min(h - 1, y + dy));
          sum += sharp[ny * w + nx];
          count++;
        }
      }
      blurred[y * w + x] = Math.round(sum / count);
    }
  }
  return blurred;
}

test('computeFrameSharpness distinguishes crisp sheet from motion-blurred sheet', () => {
  const w = 160;
  const h = 120;
  const sharp = createSharpPattern(w, h);
  const blurry = createBlurryPattern(w, h);

  const sharpScore = computeFrameSharpness(sharp, w, h);
  const blurryScore = computeFrameSharpness(blurry, w, h);

  assert.ok(sharpScore > 40, `Expected sharpScore > 40, got ${sharpScore}`);
  assert.ok(blurryScore < 20, `Expected blurryScore < 20, got ${blurryScore}`);
});

test('computeFrameBrightness flags low-light scene accurately', () => {
  const darkBuf = new Uint8Array(200).fill(50);
  const brightBuf = new Uint8Array(200).fill(210);
  assert.ok(computeFrameBrightness(darkBuf) < 30);
  assert.ok(computeFrameBrightness(brightBuf) > 75);
});

test('evaluateFrameStability locks only when anchors detected, sharp, and steady', () => {
  const w = 160;
  const h = 120;
  const frameA = createSharpPattern(w, h);
  const frameB = createSharpPattern(w, h);
  const movedFrame = new Uint8Array(frameA).map((v) => Math.max(0, v - 45));

  const anchors: DetectedAnchors = {
    tl: { x: 10, y: 10 },
    tr: { x: 150, y: 10 },
    bl: { x: 10, y: 110 },
    br: { x: 150, y: 110 },
    autoDetected: true,
  };

  const steadyEval = evaluateFrameStability({
    currGray: frameB,
    prevGray: frameA,
    width: w,
    height: h,
    currAnchors: anchors,
    prevAnchors: anchors,
  });
  assert.equal(steadyEval.isSharp, true);
  assert.equal(steadyEval.isSteady, true);
  assert.equal(steadyEval.anchorsLocked, true);

  const shakyEval = evaluateFrameStability({
    currGray: movedFrame,
    prevGray: frameA,
    width: w,
    height: h,
    currAnchors: anchors,
    prevAnchors: anchors,
  });
  assert.ok(computeMotionDelta(frameA, movedFrame) > 10);
  assert.equal(shakyEval.isSteady, false);
  assert.equal(shakyEval.anchorsLocked, false);
});
