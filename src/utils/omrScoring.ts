import {
  AnswerLetter,
  BubbleReadState,
  ExamConfig,
  ItemAnalysisEntry,
  PackageCode,
  ScanResult,
} from '../types/omr';

export const ANSWER_LETTERS: AnswerLetter[] = ['A', 'B', 'C', 'D', 'E'];

/**
 * Normalizes a NISN input string into a clean 10-digit string preserving leading zeros.
 */
export function normalizeNisn(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length > 10) return digits.slice(0, 10);
  return digits.padStart(10, '0');
}

export function isValidNisn(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return /^\d{10}$/.test(raw.trim());
}

/**
 * Parses quick pasted answer key string like "1.A 2.B ..." or "ABCDEABCDE".
 */
export function parseAnswerKeyString(
  rawInput: string,
  questionCount: number,
  choiceCount: 4 | 5
): string[] {
  const allowed = choiceCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
  const cleaned = rawInput
    .toUpperCase()
    .split('')
    .filter((ch) => allowed.includes(ch));

  const result: string[] = [];
  for (let i = 0; i < questionCount; i++) {
    result.push(cleaned[i] ?? 'A');
  }
  return result;
}

export interface ScoreCalculationOutput {
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  doubleCount: number;
  finalScore: number;
  passed: boolean;
}

/**
 * Computes exam scores safely with division-by-zero guards and Bonus question handling.
 */
export function calculateExamScore(
  answers: BubbleReadState[],
  exam: Pick<ExamConfig, 'questionCount' | 'answerKeys' | 'bonusQuestions' | 'scoring' | 'kkm' | 'packageMode'>,
  packageCode: PackageCode
): ScoreCalculationOutput {
  const totalQuestions = Math.max(0, exam.questionCount);
  if (totalQuestions === 0) {
    return {
      correctCount: 0,
      wrongCount: 0,
      blankCount: 0,
      doubleCount: 0,
      finalScore: 0,
      passed: false,
    };
  }

  const activePkg: PackageCode = exam.packageMode === 'multi' ? packageCode : 'A';
  const key = exam.answerKeys[activePkg] ?? exam.answerKeys.A ?? [];
  const bonusSet = new Set(exam.bonusQuestions ?? []);

  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  let doubleCount = 0;

  for (let i = 0; i < totalQuestions; i++) {
    const qNum = i + 1;
    const studentAnswer = answers[i] ?? 'KOSONG';
    const expectedKey = key[i] ?? 'A';

    if (bonusSet.has(qNum) || expectedKey === 'BONUS') {
      correctCount++;
      continue;
    }

    if (studentAnswer === 'KOSONG') {
      blankCount++;
    } else if (studentAnswer === 'GANDA') {
      doubleCount++;
      wrongCount++;
    } else if (studentAnswer === expectedKey) {
      correctCount++;
    } else {
      wrongCount++;
    }
  }

  let rawScore = 0;
  if (exam.scoring.mode === 'scale100') {
    rawScore = (correctCount / totalQuestions) * 100;
  } else {
    const wrongNonDouble = wrongCount;
    rawScore =
      correctCount * exam.scoring.correctPoints +
      wrongNonDouble * exam.scoring.wrongPoints +
      blankCount * exam.scoring.blankPoints;
  }

  const finalScore = Number.isFinite(rawScore) ? Math.round(rawScore * 100) / 100 : 0;
  const passed = finalScore >= exam.kkm;

  return {
    correctCount,
    wrongCount,
    blankCount,
    doubleCount,
    finalScore,
    passed,
  };
}

export interface ExamSummaryStats {
  totalScanned: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  passedCount: number;
  remedialCount: number;
  passRatePercent: number;
}

export function computeExamSummary(results: ScanResult[]): ExamSummaryStats {
  if (results.length === 0) {
    return {
      totalScanned: 0,
      averageScore: 0,
      highestScore: 0,
      lowestScore: 0,
      passedCount: 0,
      remedialCount: 0,
      passRatePercent: 0,
    };
  }

  let sum = 0;
  let highest = -Infinity;
  let lowest = Infinity;
  let passedCount = 0;

  for (const r of results) {
    const score = Number.isFinite(r.finalScore) ? r.finalScore : 0;
    sum += score;
    if (score > highest) highest = score;
    if (score < lowest) lowest = score;
    if (r.passed) passedCount++;
  }

  const totalScanned = results.length;
  const averageScore = Math.round((sum / totalScanned) * 100) / 100;
  const remedialCount = totalScanned - passedCount;
  const passRatePercent = Math.round((passedCount / totalScanned) * 1000) / 10;

  return {
    totalScanned,
    averageScore,
    highestScore: highest === -Infinity ? 0 : highest,
    lowestScore: lowest === Infinity ? 0 : lowest,
    passedCount,
    remedialCount,
    passRatePercent,
  };
}

export function computeItemAnalysis(
  exam: ExamConfig,
  results: ScanResult[]
): ItemAnalysisEntry[] {
  const entries: ItemAnalysisEntry[] = [];
  const bonusSet = new Set(exam.bonusQuestions ?? []);

  for (let i = 0; i < exam.questionCount; i++) {
    const qNum = i + 1;
    const isBonus = bonusSet.has(qNum) || exam.answerKeys.A[i] === 'BONUS';
    const distribution: ItemAnalysisEntry['distribution'] = {
      A: 0,
      B: 0,
      C: 0,
      D: 0,
      E: 0,
      KOSONG: 0,
      GANDA: 0,
    };

    let correctCount = 0;
    const totalRespondents = results.length;

    for (const r of results) {
      const ans = r.answers[i] ?? 'KOSONG';
      if (ans in distribution) {
        distribution[ans]++;
      }
      const pkgKey = exam.packageMode === 'multi' ? r.packageCode : 'A';
      const expected = exam.answerKeys[pkgKey]?.[i] ?? exam.answerKeys.A[i] ?? 'A';
      if (isBonus || ans === expected) {
        correctCount++;
      }
    }

    const pIndex = totalRespondents > 0 ? correctCount / totalRespondents : 0;
    const correctPercent = Math.round(pIndex * 1000) / 10;
    let difficultyLabel: 'Mudah' | 'Sedang' | 'Sukar' = 'Sedang';
    if (pIndex >= 0.7) {
      difficultyLabel = 'Mudah';
    } else if (pIndex < 0.3) {
      difficultyLabel = 'Sukar';
    }

    entries.push({
      questionNumber: qNum,
      correctKey: isBonus ? 'BONUS' : (exam.answerKeys.A[i] ?? 'A'),
      isBonus,
      correctCount,
      totalRespondents,
      correctPercent,
      difficultyLabel,
      distribution,
    });
  }

  return entries;
}
