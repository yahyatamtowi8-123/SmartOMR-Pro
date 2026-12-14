import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialDatabase } from '../data/seedData';
import { BubbleReadState } from '../types/omr';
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

