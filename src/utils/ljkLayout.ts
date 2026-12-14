import {
  ChoiceCountOption,
  PackageCode,
  PaperSizeOption,
  QuestionCountOption,
} from '../types/omr';

export const LJK_PAGE_WIDTH_MM = 210;
export const LJK_PAGE_HEIGHT_MM = 297;

export interface AnchorBox {
  id: 'tl' | 'tr' | 'bl' | 'br';
  xMm: number; // Top-left X of anchor square
  yMm: number; // Top-left Y of anchor square
  sizeMm: number;
  cxMm: number;
  cyMm: number;
}

export interface PaperSpec {
  paperSize: PaperSizeOption;
  label: string;
  widthMm: number;
  heightMm: number;
  anchors: AnchorBox[];
  dividerTopYMm: number;
  dividerMidYMm: number;
  answerHeaderYMm: number;
  footerYMm: number;
}

export const LJK_ANCHORS: AnchorBox[] = [
  { id: 'tl', xMm: 10, yMm: 10, sizeMm: 8, cxMm: 14, cyMm: 14 },
  { id: 'tr', xMm: 192, yMm: 10, sizeMm: 8, cxMm: 196, cyMm: 14 },
  { id: 'bl', xMm: 10, yMm: 279, sizeMm: 8, cxMm: 14, cyMm: 283 },
  { id: 'br', xMm: 192, yMm: 279, sizeMm: 8, cxMm: 196, cyMm: 283 },
];

export const HALF_A4_ANCHORS: AnchorBox[] = [
  { id: 'tl', xMm: 6, yMm: 6, sizeMm: 7, cxMm: 9.5, cyMm: 9.5 },
  { id: 'tr', xMm: 135, yMm: 6, sizeMm: 7, cxMm: 138.5, cyMm: 9.5 },
  { id: 'bl', xMm: 6, yMm: 197, sizeMm: 7, cxMm: 9.5, cyMm: 200.5 },
  { id: 'br', xMm: 135, yMm: 197, sizeMm: 7, cxMm: 138.5, cyMm: 200.5 },
];

export function getPaperSpec(paperSize: PaperSizeOption = 'a4'): PaperSpec {
  if (paperSize === 'half_a4') {
    return {
      paperSize: 'half_a4',
      label: 'Setengah A4 / A5 (148 × 210 mm)',
      widthMm: 148,
      heightMm: 210,
      anchors: HALF_A4_ANCHORS,
      dividerTopYMm: 26,
      dividerMidYMm: 79,
      answerHeaderYMm: 83.5,
      footerYMm: 201,
    };
  }
  return {
    paperSize: 'a4',
    label: 'A4 Penuh (210 × 297 mm)',
    widthMm: LJK_PAGE_WIDTH_MM,
    heightMm: LJK_PAGE_HEIGHT_MM,
    anchors: LJK_ANCHORS,
    dividerTopYMm: 36.5,
    dividerMidYMm: 112,
    answerHeaderYMm: 118,
    footerYMm: 285,
  };
}

export interface BubbleTarget {
  xMm: number;
  yMm: number;
  radiusMm: number;
  label: string;
}

export interface NisnColumnLayout {
  colIndex: number; // 0..9
  writeBoxXMm: number;
  writeBoxYMm: number;
  writeBoxSizeMm: number;
  bubbles: BubbleTarget[]; // digit '0'..'9'
}

export interface AnswerRowLayout {
  questionNumber: number; // 1..questionCount
  numberLabelXMm: number;
  yMm: number;
  bubbles: BubbleTarget[]; // 'A'..'D' or 'E'
}

export interface LjkGeometrySpec {
  paper: PaperSpec;
  questionCount: QuestionCountOption;
  choiceCount: ChoiceCountOption;
  includePackages: boolean;
  nisnColumns: NisnColumnLayout[];
  packageBubbles: Array<BubbleTarget & { code: PackageCode }>;
  answerRows: AnswerRowLayout[];
  columnsCount: 2 | 3;
}

export function buildLjkGeometry(
  questionCount: QuestionCountOption,
  choiceCount: ChoiceCountOption,
  includePackages: boolean,
  paperSize: PaperSizeOption = 'a4'
): LjkGeometrySpec {
  const paper = getPaperSpec(paperSize);
  const pkgCodes: PackageCode[] = ['A', 'B', 'C'];
  const letters = choiceCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];
  const columnsCount: 2 | 3 = questionCount <= 30 ? 2 : 3;
  const rowsPerCol = Math.ceil(questionCount / columnsCount);

  if (paperSize === 'half_a4') {
    // Half A4 (148 x 210 mm) compact calibrated grid
    const nisnColumns: NisnColumnLayout[] = [];
    const nisnStartX = 76.5;
    const nisnColPitch = 6.3;
    const nisnBubbleStartY = 41.2;
    const nisnRowPitch = 3.75;
    const nisnRadius = 1.42;

    for (let col = 0; col < 10; col++) {
      const cx = nisnStartX + col * nisnColPitch;
      const bubbles: BubbleTarget[] = [];
      for (let digit = 0; digit <= 9; digit++) {
        bubbles.push({
          xMm: cx,
          yMm: nisnBubbleStartY + digit * nisnRowPitch,
          radiusMm: nisnRadius,
          label: String(digit),
        });
      }
      nisnColumns.push({
        colIndex: col,
        writeBoxXMm: cx - 2.4,
        writeBoxYMm: 32.5,
        writeBoxSizeMm: 4.8,
        bubbles,
      });
    }

    const packageBubbles = pkgCodes.map((code, idx) => ({
      code,
      xMm: 34 + idx * 10.5,
      yMm: 53.5,
      radiusMm: 1.75,
      label: code,
    }));

    const colStarts = columnsCount === 2 ? [14, 78] : [11, 54, 97];
    const choicePitch = columnsCount === 2 ? 8.2 : 5.8;
    const answerRadius = columnsCount === 2 ? 1.85 : 1.55;
    const rowPitch = columnsCount === 2 ? 6.6 : 6.0;
    const gridStartY = 89;

    const answerRows: AnswerRowLayout[] = [];
    for (let i = 0; i < questionCount; i++) {
      const colIdx = Math.floor(i / rowsPerCol);
      const rowInCol = i % rowsPerCol;
      const baseX = colStarts[colIdx] ?? colStarts[0];
      const yMm = gridStartY + rowInCol * rowPitch;

      const bubbles: BubbleTarget[] = letters.map((letter, optIdx) => ({
        xMm: baseX + 8.5 + optIdx * choicePitch,
        yMm,
        radiusMm: answerRadius,
        label: letter,
      }));

      answerRows.push({
        questionNumber: i + 1,
        numberLabelXMm: baseX,
        yMm,
        bubbles,
      });
    }

    return {
      paper,
      questionCount,
      choiceCount,
      includePackages,
      nisnColumns,
      packageBubbles,
      answerRows,
      columnsCount,
    };
  }

  // Standard A4 (210 x 297 mm)
  const nisnColumns: NisnColumnLayout[] = [];
  const nisnStartX = 112;
  const nisnColPitch = 7.8;
  const nisnBubbleStartY = 58.5;
  const nisnRowPitch = 4.9;
  const nisnRadius = 1.85;

  for (let col = 0; col < 10; col++) {
    const cx = nisnStartX + col * nisnColPitch;
    const bubbles: BubbleTarget[] = [];
    for (let digit = 0; digit <= 9; digit++) {
      bubbles.push({
        xMm: cx,
        yMm: nisnBubbleStartY + digit * nisnRowPitch,
        radiusMm: nisnRadius,
        label: String(digit),
      });
    }
    nisnColumns.push({
      colIndex: col,
      writeBoxXMm: cx - 3.1,
      writeBoxYMm: 46.5,
      writeBoxSizeMm: 6.2,
      bubbles,
    });
  }

  const packageBubbles = pkgCodes.map((code, idx) => ({
    code,
    xMm: 46 + idx * 14,
    yMm: 72,
    radiusMm: 2.2,
    label: code,
  }));

  const colStarts = columnsCount === 2 ? [24, 118] : [20, 82, 144];
  const choicePitch = columnsCount === 2 ? 10.5 : 7.6;
  const answerRadius = columnsCount === 2 ? 2.4 : 2.05;
  const rowPitch = columnsCount === 2 ? 9.2 : 8.2;
  const gridStartY = 126;

  const answerRows: AnswerRowLayout[] = [];
  for (let i = 0; i < questionCount; i++) {
    const colIdx = Math.floor(i / rowsPerCol);
    const rowInCol = i % rowsPerCol;
    const baseX = colStarts[colIdx] ?? colStarts[0];
    const yMm = gridStartY + rowInCol * rowPitch;

    const bubbles: BubbleTarget[] = letters.map((letter, optIdx) => ({
      xMm: baseX + 11 + optIdx * choicePitch,
      yMm,
      radiusMm: answerRadius,
      label: letter,
    }));

    answerRows.push({
      questionNumber: i + 1,
      numberLabelXMm: baseX,
      yMm,
      bubbles,
    });
  }

  return {
    paper,
    questionCount,
    choiceCount,
    includePackages,
    nisnColumns,
    packageBubbles,
    answerRows,
    columnsCount,
  };
}
