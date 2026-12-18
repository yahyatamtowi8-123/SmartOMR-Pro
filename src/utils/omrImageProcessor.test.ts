import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSeedDatabase } from './testFixtures';
import { BubbleReadState } from '../types/omr';
import { buildLjkGeometry } from './ljkLayout';
import {
  detectCornerAnchors,
  processCanonicalOrRawRgba,
  renderVirtualLjkToRgba,
} from './omrImageProcessor';

test('OMR engine detects 4 anchors, warps tilted virtual A4 LJK, and reads 10-digit leading-zero NISN + all answers accurately', () => {
  const db = createTestSeedDatabase();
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
  const db = createTestSeedDatabase();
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
  const db = createTestSeedDatabase();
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
  const db = createTestSeedDatabase();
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

test('OMR engine compensates for +7px/+6px sheet grid drift and dark desk corners on Half-A4', () => {
  const db = createTestSeedDatabase();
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

  // Test with anchors intentionally shifted by (+7px, +6px) to simulate lens warp / curl drift
  const detected = processCanonicalOrRawRgba(rgba, width, height, exam, 0.28).anchors;
  assert.equal(detected.autoDetected, true);

  const driftedAnchors = {
    tl: { x: detected.tl.x + 7, y: detected.tl.y + 6 },
    tr: { x: detected.tr.x + 7, y: detected.tr.y + 6 },
    bl: { x: detected.bl.x + 7, y: detected.bl.y + 6 },
    br: { x: detected.br.x + 7, y: detected.br.y + 6 },
    autoDetected: true,
  };

  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.28, driftedAnchors);
  assert.equal(result.nisnString, targetNisn);
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine detects portrait A4 LJK framed inside 16:9 Desktop webcam on dark wood desk', () => {
  const db = createTestSeedDatabase();
  const exam = { ...db.exams[0], packageMode: 'single' as const, paperSize: 'a4' as const };
  const targetNisn = '0085129034';
  const targetAnswers: BubbleReadState[] = [
    'B', 'A', 'D', 'C', 'E',
    'A', 'C', 'B', 'D', 'E',
    'C', 'B', 'A', 'E', 'D',
    'D', 'E', 'B', 'A', 'C',
  ];

  const sheet = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'A',
    answers: targetAnswers,
    withPerspectiveTilt: true,
  });

  // Composite portrait A4 sheet into a 1280x720 16:9 dark wood webcam frame slightly off-center
  const frameW = 1280;
  const frameH = 720;
  const frameRgba = new Uint8ClampedArray(frameW * frameH * 4);
  for (let i = 0; i < frameRgba.length; i += 4) {
    frameRgba[i] = 22;
    frameRgba[i + 1] = 24;
    frameRgba[i + 2] = 30;
    frameRgba[i + 3] = 255;
  }

  const targetH = Math.round(frameH * 0.86); // ~619 px tall inside 720px webcam
  const targetW = Math.round(targetH * (sheet.width / sheet.height));
  const offX = Math.round((frameW - targetW) * 0.44);
  const offY = Math.round((frameH - targetH) * 0.5);

  for (let y = 0; y < targetH; y++) {
    const sy = Math.min(sheet.height - 1, Math.floor((y / targetH) * sheet.height));
    for (let x = 0; x < targetW; x++) {
      const sx = Math.min(sheet.width - 1, Math.floor((x / targetW) * sheet.width));
      const sIdx = (sy * sheet.width + sx) * 4;
      const dIdx = ((offY + y) * frameW + (offX + x)) * 4;
      frameRgba[dIdx] = sheet.rgba[sIdx];
      frameRgba[dIdx + 1] = sheet.rgba[sIdx + 1];
      frameRgba[dIdx + 2] = sheet.rgba[sIdx + 2];
      frameRgba[dIdx + 3] = 255;
    }
  }

  const anchors = detectCornerAnchors(frameRgba, frameW, frameH, 'a4');
  assert.equal(anchors.autoDetected, true);

  const result = processCanonicalOrRawRgba(frameRgba, frameW, frameH, exam, 0.27, anchors);
  assert.equal(result.success, true);
  assert.equal(result.nisnString, targetNisn);
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine reads realistic classroom-glare 2B pencil graphite shading at standard sensitivity', () => {
  const db = createTestSeedDatabase();
  const exam = { ...db.exams[0], packageMode: 'single' as const, paperSize: 'a4' as const };
  const targetNisn = '0089441205';
  const targetAnswers: BubbleReadState[] = [
    'A', 'B', 'C', 'D', 'E',
    'E', 'D', 'C', 'B', 'A',
    'B', 'D', 'A', 'C', 'E',
    'C', 'A', 'E', 'B', 'D',
  ];

  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'A',
    answers: targetAnswers,
    withPerspectiveTilt: false,
  });

  // Simulate realistic 2B pencil graphite sheen + slightly dull classroom paper (~190 paper white, ~102 graphite fill)
  const glareRgba = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const lum = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    // Map pure black filled circles (lum < 75) to realistic graphite ~102; white paper (~250) to ~190
    const mapped = lum < 75 ? 98 + Math.round(lum * 0.22) : Math.round(lum * 0.76);
    glareRgba[i] = mapped;
    glareRgba[i + 1] = mapped;
    glareRgba[i + 2] = mapped;
    glareRgba[i + 3] = 255;
  }

  const result = processCanonicalOrRawRgba(glareRgba, width, height, exam, 0.27);
  assert.equal(result.anchors.autoDetected, true);
  assert.equal(result.nisnString, targetNisn);
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine recovers 4th corner via parallelogram when one corner is obscured by glare/thumb', () => {
  const db = createTestSeedDatabase();
  const exam = { ...db.exams[0], packageMode: 'single' as const, paperSize: 'a4' as const };
  const targetNisn = '0081122334';
  const targetAnswers: BubbleReadState[] = [
    'A', 'B', 'C', 'D', 'E',
    'A', 'B', 'C', 'D', 'E',
    'E', 'D', 'C', 'B', 'A',
    'C', 'A', 'D', 'B', 'E',
  ];

  // Use non-perspective sheet so 3-corner parallelogram math predicts 4th corner accurately
  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'A',
    answers: targetAnswers,
    withPerspectiveTilt: false,
  });

  // Cover bottom-right corner anchor area with bright white flash glare / thumb
  for (let y = height - 150; y < height; y++) {
    for (let x = width - 150; x < width; x++) {
      const idx = (y * width + x) * 4;
      rgba[idx] = 250;
      rgba[idx + 1] = 250;
      rgba[idx + 2] = 248;
    }
  }

  const anchors = detectCornerAnchors(rgba, width, height, 'a4');
  assert.equal(anchors.autoDetected, true);

  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.3, anchors);
  assert.equal(result.success, true);
  assert.equal(result.nisnString, targetNisn);
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine detects blue ballpoint pen marks on warm paper while keeping empty printed circles KOSONG', () => {
  const db = createTestSeedDatabase();
  const exam = { ...db.exams[0], packageMode: 'multi' as const, paperSize: 'a4' as const };
  const targetNisn = '0085566778';
  const blankExamAnswers: BubbleReadState[] = Array(exam.questionCount).fill('KOSONG');

  // Render empty answer bubbles (with NISN & corner anchors), then color filled answers in blue ink
  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'B',
    answers: blankExamAnswers,
    withPerspectiveTilt: false,
  });

  // Tint white paper pixels to warm fluorescent classroom paper
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i] > 210 && rgba[i + 1] > 210 && rgba[i + 2] > 210) {
      rgba[i] = 246;
      rgba[i + 1] = 238;
      rgba[i + 2] = 214;
    }
  }

  const spec = buildLjkGeometry(exam.questionCount, exam.choiceCount, true, 'a4');
  const pxPerMm = 5;
  const targetAnswers: BubbleReadState[] = [
    'B', 'C', 'A', 'D', 'E',
    'D', 'B', 'KOSONG', 'A', 'C',
    'E', 'A', 'B', 'C', 'D',
    'B', 'D', 'E', 'A', 'C',
  ];

  // Fill student's selected bubbles with dark blue ballpoint ink rgb(26, 58, 170)
  targetAnswers.forEach((ans, qIdx) => {
    if (ans === 'KOSONG' || ans === 'GANDA') return;
    const bubble = spec.answerRows[qIdx].bubbles.find((b) => b.label === ans);
    if (!bubble) return;
    const cx = bubble.xMm * pxPerMm;
    const cy = bubble.yMm * pxPerMm;
    const r = bubble.radiusMm * pxPerMm * 0.85;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        if (dx * dx + dy * dy <= r * r) {
          const x = Math.round(cx + dx);
          const y = Math.round(cy + dy);
          if (x >= 0 && x < width && y >= 0 && y < height) {
            const idx = (y * width + x) * 4;
            rgba[idx] = 26;
            rgba[idx + 1] = 58;
            rgba[idx + 2] = 170;
          }
        }
      }
    }
  });

  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.3);
  assert.equal(result.anchors.autoDetected, true);
  assert.equal(result.nisnString, targetNisn);
  assert.equal(result.packageCode, 'B');
  assert.deepEqual(result.answers, targetAnswers);
});

test('OMR engine detects Multi-Paket C accurately even under +6px/+5px sheet drift', () => {
  const db = createTestSeedDatabase();
  const exam = { ...db.exams[0], packageMode: 'multi' as const, paperSize: 'a4' as const };
  const targetNisn = '0090011223';
  const targetAnswers: BubbleReadState[] = db.exams[0].answerKeys.C as BubbleReadState[];

  const { rgba, width, height } = renderVirtualLjkToRgba({
    exam,
    school: db.schoolSettings,
    nisn: targetNisn,
    packageCode: 'C',
    answers: targetAnswers,
    withPerspectiveTilt: false,
  });

  const detected = detectCornerAnchors(rgba, width, height, 'a4');
  assert.equal(detected.autoDetected, true);

  const driftedAnchors = {
    tl: { x: detected.tl.x + 6, y: detected.tl.y + 5 },
    tr: { x: detected.tr.x + 6, y: detected.tr.y + 5 },
    bl: { x: detected.bl.x + 6, y: detected.bl.y + 5 },
    br: { x: detected.br.x + 6, y: detected.br.y + 5 },
    autoDetected: true,
  };

  const result = processCanonicalOrRawRgba(rgba, width, height, exam, 0.3, driftedAnchors);
  assert.equal(result.nisnString, targetNisn);
  assert.equal(result.packageCode, 'C');
  assert.deepEqual(result.answers, targetAnswers);
});


