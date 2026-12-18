import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExamScore,
  computeExamSummary,
  computeItemAnalysis,
  isValidNisn,
  normalizeNisn,
  parseAnswerKeyString,
} from './omrScoring';
import { createTestSeedDatabase } from './testFixtures';
import { BubbleReadState } from '../types/omr';

test('normalizeNisn preserves leading zeros and enforces 10-digit padding', () => {
  assert.equal(normalizeNisn('0084512390'), '0084512390');
  assert.equal(normalizeNisn(84512390), '0084512390');
  assert.equal(isValidNisn('0084512390'), true);
  assert.equal(isValidNisn('12345'), false);
});

test('calculateExamScore handles scale100, bonus questions, and zero division safely', () => {
  const db = createTestSeedDatabase();
  const exam = db.exams[0];

  // Zero-question guard
  const zeroOut = calculateExamScore([], { ...exam, questionCount: 0 as unknown as 20 }, 'A');
  assert.equal(zeroOut.finalScore, 0);
  assert.equal(Number.isNaN(zeroOut.finalScore), false);

  // Full correct
  const perfectAnswers = exam.answerKeys.A.map((k) => k as BubbleReadState);
  const perfectOut = calculateExamScore(perfectAnswers, exam, 'A');
  assert.equal(perfectOut.correctCount, 20);
  assert.equal(perfectOut.finalScore, 100);
  assert.equal(perfectOut.passed, true);

  // One wrong becomes correct when marked BONUS
  const modifiedAnswers = [...perfectAnswers];
  modifiedAnswers[0] = 'E'; // key[0] is 'A'
  const normalOut = calculateExamScore(modifiedAnswers, exam, 'A');
  assert.equal(normalOut.correctCount, 19);
  assert.equal(normalOut.finalScore, 95);

  const bonusOut = calculateExamScore(modifiedAnswers, { ...exam, bonusQuestions: [1] }, 'A');
  assert.equal(bonusOut.correctCount, 20);
  assert.equal(bonusOut.finalScore, 100);
});

test('calculateExamScore supports custom scoring mode (+4 / -1 / 0)', () => {
  const db = createTestSeedDatabase();
  const exam = {
    ...db.exams[0],
    scoring: { mode: 'custom' as const, correctPoints: 4, wrongPoints: -1, blankPoints: 0 },
  };
  const answers: BubbleReadState[] = exam.answerKeys.A.map((k, idx) => {
    if (idx < 10) return k as BubbleReadState; // 10 correct -> +40
    if (idx < 15) return 'KOSONG'; // 5 blank -> 0
    return k === 'A' ? 'B' : 'A'; // 5 wrong -> -5
  });
  const out = calculateExamScore(answers, exam, 'A');
  assert.equal(out.correctCount, 10);
  assert.equal(out.blankCount, 5);
  assert.equal(out.wrongCount, 5);
  assert.equal(out.finalScore, 35);
});

test('computeExamSummary guards empty results without NaN or Infinity', () => {
  const empty = computeExamSummary([]);
  assert.equal(empty.totalScanned, 0);
  assert.equal(empty.averageScore, 0);
  assert.equal(empty.highestScore, 0);
  assert.equal(empty.lowestScore, 0);
  assert.equal(empty.passRatePercent, 0);
});

test('computeItemAnalysis classifies difficulty and distractor distribution', () => {
  const db = createTestSeedDatabase();
  const exam = db.exams[0];
  const analysis = computeItemAnalysis(exam, db.scanResults);
  assert.equal(analysis.length, 20);
  assert.equal(analysis[0].correctCount, 3);
  assert.equal(analysis[0].correctPercent, 100);
  assert.equal(analysis[0].difficultyLabel, 'Mudah');
});

test('parseAnswerKeyString filters invalid characters and pads to question count', () => {
  const parsed = parseAnswerKeyString('1.a 2.c 3.b 4.e 5.x', 5, 4);
  // 'E' is excluded when choiceCount === 4
  assert.deepEqual(parsed, ['A', 'C', 'B', 'A', 'A']);
});
