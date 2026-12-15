import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialDatabase } from '../data/seedData';
import { BubbleReadState } from '../types/omr';
import { buildLjkGeometry } from './ljkLayout';
import {
  processCanonicalOrRawRgba,
  renderVirtualLjkToRgba,
} from './omrImageProcessor';

test('OMR engine detects 4 anchors, warps tilted virtual A4 LJK, and reads 10-digit leading-zero NISN + all answers accurately', () => {
  const db = createInitialDatabase();
  const exam = { ...db.exams[0], packageMode: 'multi' as const, paperSize: 'a4' as const };
  const targetNisn = '0084512390';
  const targetAnswers: BubbleReadState[] = [
    'A', 'C', 'B', 'D', 'E',
    'B', 'A', 'D', 'C', 'E',
    'C', 'D', 'A', 'B', 'E',
    'D', 'B', 'KOSONG', 'GANDA', 'E',
  ];

  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'B',
    answers: targetAnswers,
    withPerspectiveTilt: true,
  });

  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.32);

  assert.equal(result.success, true);
  assert.equal(result.anchors.autoDetected, true);
  assert.equal(result.nisnString, targetNisn);
  assert.equal(result.packageCode, 'B');
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine detects 4 anchors and reads tilted Half-A4 (A5 148x210mm) 50-question LJK with leading-zero NISN', () => {
  const db = createInitialDatabase();
  const targetAnswers: BubbleReadState[] = Array.from({ length: 50 }, (_, idx) => {
    if (idx === 17) return 'KOSONG';
    if (idx === 42) return 'GANDA';
    return (['A', 'B', 'C', 'D', 'E'][idx % 5]) as BubbleReadState;
  });

  const exam = {
    ...db.exams[0],
    questionCount: 50 as const,
    choiceCount: 5 as const,
    paperSize: 'half_a4' as const,
    packageMode: 'multi' as const,
  };
  const targetNisn = '0091234567';

  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'C',
    answers: targetAnswers,
    withPerspectiveTilt: true,
  });

  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.32);

  assert.equal(result.success, true);
  assert.equal(result.paperSize, 'half_a4');
  assert.equal(result.canonicalWidth, 740);
  assert.equal(result.canonicalHeight, 1050);
  assert.equal(result.anchors.autoDetected, true);
  assert.equal(result.nisnString, targetNisn);
  assert.equal(result.packageCode, 'C');
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine detects answers accurately under dim uneven lighting with lowLightBoost', () => {
  const db = createInitialDatabase();
  const exam = { ...db.exams[0], paperSize: 'a4' as const };
  const targetNisn = '0086321045';
  const targetAnswers: BubbleReadState[] = db.exams[0].answerKeys.A as BubbleReadState[];

  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'A',
    answers: targetAnswers,
    withPerspectiveTilt: true,
  });

  // Simulate dim indoor lighting with uneven left-to-right shadow gradient
  const dimRgba = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const shadow = 0.42 + 0.16 * (x / width);
      dimRgba[idx] = Math.round(rgba[idx] * shadow);
      dimRgba[idx + 1] = Math.round(rgba[idx + 1] * shadow);
      dimRgba[idx + 2] = Math.round(rgba[idx + 2] * shadow);
      dimRgba[idx + 3] = 255;
    }
  }

  const result = processCanonicalOrRawRgba(dimRgba, width, height, exam, 0.3, undefined, true);
  assert.equal(result.anchors.autoDetected, true);
  assert.equal(result.nisnString, targetNisn);
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine rejects heavy printed empty-bubble letters and detects 2B shading even next to erased smudges', () => {
  const db = createInitialDatabase();
  const exam = { ...db.exams[0], paperSize: 'a4' as const };
  const targetNisn = '0078901234';
  const targetAnswers: BubbleReadState[] = [
    'KOSONG', 'B', 'C', 'KOSONG', 'E',
    'A', 'D', 'KOSONG', 'GANDA', 'B',
    'C', 'A', 'D', 'E', 'KOSONG',
    'B', 'C', 'A', 'D', 'E',
  ];

  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'A',
    answers: targetAnswers,
    withPerspectiveTilt: false,
  });

  // Draw a thin dark printed cross/letter glyph inside ALL empty bubbles of Q1 & Q4,
  // and a faint erased smudge inside option 'A' of Q2 (while 'B' is genuinely shaded).
  const spec = buildLjkGeometry(exam.questionCount, exam.choiceCount, false, 'a4');
  const pxPerMm = 5;

  const drawDarkDot = (cx: number, cy: number, r: number, val: number) => {
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        if (dx * dx + dy * dy <= r * r) {
          const x = Math.round(cx + dx);
          const y = Math.round(cy + dy);
          if (x >= 0 && x < width && y >= 0 && y < height) {
            const idx = (y * width + x) * 4;
            rgba[idx] = val;
            rgba[idx + 1] = val;
            rgba[idx + 2] = val;
          }
        }
      }
    }
  };

  // Simulate printed letter strokes (thin cross lines) inside Q1 & Q4 empty bubbles
  for (const rowIdx of [0, 3]) {
    for (const b of spec.answerRows[rowIdx].bubbles) {
      const cx = b.xMm * pxPerMm;
      const cy = b.yMm * pxPerMm;
      for (let t = -4; t <= 4; t++) {
        drawDarkDot(cx + t, cy, 0.8, 95);
        drawDarkDot(cx, cy + t, 0.8, 95);
      }
    }
  }

  // Simulate faint erased smudge (light gray ~175) inside Q2 option A while B is filled black
  const q2A = spec.answerRows[1].bubbles[0];
  drawDarkDot(q2A.xMm * pxPerMm, q2A.yMm * pxPerMm, q2A.radiusMm * pxPerMm * 0.65, 172);

  // Even at sensitive setting (0.22), empty bubbles with letters stay KOSONG and Q2 picks B cleanly
  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.22);
  assert.equal(result.nisnString, targetNisn);
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine compensates for +4px/+3px sheet grid drift and dark desk corners on Half-A4', () => {
  const db = createInitialDatabase();
  const exam = {
    ...db.exams[0],
    questionCount: 40 as const,
    choiceCount: 5 as const,
    paperSize: 'half_a4' as const,
    packageMode: 'single' as const,
  };
  const targetNisn = '0097745120';
  const targetAnswers: BubbleReadState[] = Array.from({ length: 40 }, (_, i) =>
    (['A', 'B', 'C', 'D', 'E'][i % 5]) as BubbleReadState
  );

  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'A',
    answers: targetAnswers,
    withPerspectiveTilt: true,
  });

  // Add misleading pitch-black clutter right in the outer desk corners (outside paper)
  for (let y = 0; y < 28; y++) {
    for (let x = 0; x < 28; x++) {
      const tlIdx = (y * width + x) * 4;
      rgba[tlIdx] = 5;
      rgba[tlIdx + 1] = 5;
      rgba[tlIdx + 2] = 5;
      const brIdx = ((height - 1 - y) * width + (width - 1 - x)) * 4;
      rgba[brIdx] = 5;
      rgba[brIdx + 1] = 5;
      rgba[brIdx + 2] = 5;
    }
  }

  // Test with anchors intentionally shifted by (+4px, +3px) to simulate lens warp / printer margin drift
  const detected = processCanonicalOrRawRgba(rgba, width, height, exam, 0.28).anchors;
  assert.equal(detected.autoDetected, true);

  const driftedAnchors = {
    tl: { x: detected.tl.x + 4, y: detected.tl.y + 3 },
    tr: { x: detected.tr.x + 4, y: detected.tr.y + 3 },
    bl: { x: detected.bl.x + 4, y: detected.bl.y + 3 },
    br: { x: detected.br.x + 4, y: detected.br.y + 3 },
    autoDetected: true,
  };

  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.28, driftedAnchors);
  assert.equal(result.nisnString, targetNisn);
  assert.deepEqual(result.answers, targetAnswers);
});



