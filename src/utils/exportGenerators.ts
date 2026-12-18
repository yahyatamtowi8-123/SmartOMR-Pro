import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import {
  ExamConfig,
  ItemAnalysisEntry,
  ScanResult,
  SchoolSettings,
  StudentRecord,
} from '../types/omr';
import { buildLjkGeometry, getPaperSpec } from './ljkLayout';
import { ExamSummaryStats } from './omrScoring';

/**
 * Generates a printable LJK OMR PDF (A4 210x297mm or Half-A4 / A5 148x210mm) using jsPDF.
 */
export function generateLjkTemplatePdf(
  exam: ExamConfig,
  school: SchoolSettings
): void {
  const paperSize = exam.paperSize ?? 'a4';
  const paper = getPaperSpec(paperSize);
  const isHalf = paperSize === 'half_a4';

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isHalf ? [148, 210] : 'a4',
  });

  const midX = paper.widthMm / 2;

  // 1. 4 Solid Black Anchor Markers
  doc.setFillColor(10, 12, 18);
  for (const anchor of paper.anchors) {
    doc.rect(anchor.xMm, anchor.yMm, anchor.sizeMm, anchor.sizeMm, 'F');
  }

  // 2. Kop Sekolah & Exam Header
  if (school.schoolLogoDataUrl) {
    try {
      doc.addImage(
        school.schoolLogoDataUrl,
        isHalf ? 20 : 28,
        isHalf ? 7.2 : 10.5,
        isHalf ? 10 : 14,
        isHalf ? 10 : 14
      );
    } catch {
      // Ignore malformed image data
    }
  }
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalf ? 7.5 : 10);
  doc.text(school.departmentName.toUpperCase(), midX, isHalf ? 9.5 : 14.5, { align: 'center' });

  doc.setFontSize(isHalf ? 10 : 13);
  doc.text(school.schoolName.toUpperCase(), midX, isHalf ? 13.5 : 20, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalf ? 6.5 : 8);
  doc.setTextColor(71, 85, 105);
  doc.text(school.schoolAddress, midX, isHalf ? 17 : 24.5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalf ? 7.5 : 9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `LJK — ${exam.name.toUpperCase()}`,
    midX,
    isHalf ? 21 : 30.5,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalf ? 6.8 : 8.5);
  doc.text(
    `${exam.subject}  |  ${school.academicYear ? `TA ${school.academicYear} (${school.semester})` : `Semester ${school.semester}`}`,
    midX,
    isHalf ? 24.2 : 34.5,
    { align: 'center' }
  );

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.45);
  doc.line(isHalf ? 15 : 22, paper.dividerTopYMm, paper.widthMm - (isHalf ? 15 : 22), paper.dividerTopYMm);

  // 3. Left Quadrant: Identitas Siswa & Paket Soal
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.28);

  const leftX = isHalf ? 10 : 16;
  const leftW = isHalf ? 58 : 84;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalf ? 6.5 : 8);
  doc.setTextColor(30, 41, 59);
  doc.text('NAMA LENGKAP PESERTA', leftX, isHalf ? 30.5 : 43);
  doc.rect(leftX, isHalf ? 32 : 45, leftW, isHalf ? 6.5 : 9);

  doc.text('KELAS / RUANG', leftX, isHalf ? 42 : 59);
  doc.rect(leftX, isHalf ? 43.2 : 61, isHalf ? 28 : 44, isHalf ? 5.5 : 7.5);

  doc.text('TANGGAL', isHalf ? 40 : 63, isHalf ? 42 : 59);
  doc.rect(isHalf ? 40 : 63, isHalf ? 43.2 : 61, isHalf ? 28 : 37, isHalf ? 5.5 : 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalf ? 6.5 : 8);
  doc.setTextColor(100, 116, 139);
  doc.text(exam.examDate || '..../..../2026', isHalf ? 41.5 : 65, isHalf ? 46.8 : 66);

  const spec = buildLjkGeometry(
    exam.questionCount,
    exam.choiceCount,
    exam.packageMode === 'multi',
    paperSize
  );

  // Paket Soal
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalf ? 6.5 : 8);
  doc.setTextColor(30, 41, 59);
  doc.text('PAKET SOAL:', leftX, isHalf ? 54 : 73);
  if (exam.packageMode === 'single') {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isHalf ? 6 : 7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('(Tunggal)', leftX, isHalf ? 57 : 77.5);
  }
  for (const pkg of spec.packageBubbles) {
    doc.setDrawColor(148, 163, 184);
    doc.circle(pkg.xMm, pkg.yMm, pkg.radiusMm, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isHalf ? 5.8 : 7);
    doc.setTextColor(148, 163, 184);
    doc.text(pkg.label, pkg.xMm, pkg.yMm + 0.8, { align: 'center' });
  }

  // Petunjuk & Tanda Tangan Siswa
  doc.setDrawColor(148, 163, 184);
  doc.rect(leftX, isHalf ? 59.5 : 82, leftW, isHalf ? 16 : 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalf ? 6 : 7.5);
  doc.setTextColor(51, 65, 85);
  doc.text('PETUNJUK & TANDA TANGAN', leftX + 1.5, isHalf ? 63 : 86.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalf ? 5.3 : 6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('• Hitamkan bulatan penuh (pensil 2B / tinta hitam).', leftX + 1.5, isHalf ? 66 : 90.5);
  doc.text('• Jangan mengotori 4 kotak hitam di sudut kertas.', leftX + 1.5, isHalf ? 68.8 : 94);
  doc.line(leftX + 2, isHalf ? 73 : 102, leftX + 34, isHalf ? 73 : 102);
  doc.text('Tanda Tangan', leftX + 10, isHalf ? 75 : 104.8);

  // 4. Right Quadrant: Blok Bulatan NISN (10 Kolom x 10 Baris)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalf ? 6.5 : 8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    isHalf ? 'NISN (10 DIGIT)' : 'NOMOR INDUK SISWA NASIONAL (NISN)',
    isHalf ? 105 : 147,
    isHalf ? 30.5 : 43,
    { align: 'center' }
  );

  doc.setDrawColor(148, 163, 184);
  doc.rect(isHalf ? 71.5 : 105, isHalf ? 31.8 : 45, isHalf ? 67 : 87, isHalf ? 44.5 : 61);

  for (const col of spec.nisnColumns) {
    doc.setDrawColor(100, 116, 139);
    doc.rect(col.writeBoxXMm, col.writeBoxYMm, col.writeBoxSizeMm, col.writeBoxSizeMm);
    for (const b of col.bubbles) {
      doc.setDrawColor(148, 163, 184);
      doc.circle(b.xMm, b.yMm, b.radiusMm, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isHalf ? 5 : 6.5);
      doc.setTextColor(148, 163, 184);
      doc.text(b.label, b.xMm, b.yMm + 0.7, { align: 'center' });
    }
  }

  // Divider above answer area
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.line(isHalf ? 8 : 14, paper.dividerMidYMm, paper.widthMm - (isHalf ? 8 : 14), paper.dividerMidYMm);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalf ? 7 : 8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('PILIHAN JAWABAN', midX, paper.answerHeaderYMm, { align: 'center' });

  // 5. Answer Bubble Grid
  for (const row of spec.answerRows) {
    if (row.questionNumber % 5 === 1 && row.questionNumber > 1) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      const lineLen = isHalf
        ? spec.columnsCount === 2
          ? 48
          : 34
        : spec.columnsCount === 2
          ? 64
          : 48;
      doc.line(
        row.numberLabelXMm - 1.5,
        row.yMm - (isHalf ? 3.2 : 4.3),
        row.numberLabelXMm + lineLen,
        row.yMm - (isHalf ? 3.2 : 4.3)
      );
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isHalf ? 6.5 : 8);
    doc.setTextColor(30, 41, 59);
    doc.text(
      String(row.questionNumber).padStart(2, '0'),
      row.numberLabelXMm + (isHalf ? 3.5 : 4),
      row.yMm + 0.9,
      { align: 'right' }
    );

    for (const b of row.bubbles) {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.22);
      doc.circle(b.xMm, b.yMm, b.radiusMm, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isHalf ? 5.2 : 6.5);
      doc.setTextColor(148, 163, 184);
      doc.text(b.label, b.xMm, b.yMm + 0.75, { align: 'center' });
    }
  }

  // Footer note
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalf ? 5.8 : 7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `SmartOMR Pro · ${paper.label} · ${exam.questionCount} Soal · Opsi A–${exam.choiceCount === 4 ? 'D' : 'E'}`,
    midX,
    paper.footerYMm,
    { align: 'center' }
  );

  const safeSlug = exam.name.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32);
  doc.save(`LJK_${isHalf ? 'SetengahA4_' : 'A4_'}${safeSlug}.pdf`);
}

/**
 * Downloads a clean Excel template (.xlsx) for Master Data Siswa with text-formatted NISN column.
 */
export function downloadStudentImportTemplate(): void {
  const wb = XLSX.utils.book_new();
  const rows = [
    ['NISN', 'Nama Lengkap', 'Kelas', 'Jenis Kelamin'],
    ['0084512390', 'Contoh Siswa Pertama', 'X-1', 'L'],
    ['0091234567', 'Contoh Siswi Kedua', 'X-1', 'P'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  // Enforce text format '@' on NISN column so Excel keeps leading zeros
  for (let r = 1; r < rows.length; r++) {
    const cellRef = XLSX.utils.encode_cell({ r, c: 0 });
    if (ws[cellRef]) {
      ws[cellRef].t = 's';
      ws[cellRef].z = '@';
    }
  }
  ws['!cols'] = [{ wch: 15 }, { wch: 28 }, { wch: 12 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Siswa');
  XLSX.writeFile(wb, 'Template_Master_Siswa_SmartOMR.xlsx');
}

/**
 * Exports Exam Results & Item Analysis to multi-sheet Excel (.xlsx) preserving NISN leading zeros.
 */
export function exportExamResultsToExcel(
  exam: ExamConfig,
  results: ScanResult[],
  itemAnalysis: ItemAnalysisEntry[],
  school: SchoolSettings
): void {
  const wb = XLSX.utils.book_new();

  const sorted = [...results].sort((a, b) => b.finalScore - a.finalScore);
  const aoa: Array<Array<string | number>> = [
    [school.schoolName],
    [`Laporan Hasil Ujian: ${exam.name} (${exam.subject})`],
    [`Tanggal: ${exam.examDate} | KKM: ${exam.kkm} | Guru: ${exam.teacherName} (NIP. ${exam.teacherNip})`],
    [],
    ['Peringkat', 'NISN', 'Nama Siswa', 'Kelas', 'Paket', 'Benar', 'Salah', 'Kosong', 'Nilai Akhir', 'Status'],
  ];

  sorted.forEach((r, idx) => {
    aoa.push([
      idx + 1,
      r.nisn,
      r.studentName,
      r.className,
      r.packageCode,
      r.correctCount,
      r.wrongCount,
      r.blankCount,
      r.finalScore,
      r.passed ? 'TUNTAS' : 'REMEDIAL',
    ]);
  });

  const wsResults = XLSX.utils.aoa_to_sheet(aoa);
  // Force NISN cells (col index 1, rows starting at 5) as text '@'
  for (let i = 0; i < sorted.length; i++) {
    const cellRef = XLSX.utils.encode_cell({ r: 5 + i, c: 1 });
    if (wsResults[cellRef]) {
      wsResults[cellRef].t = 's';
      wsResults[cellRef].z = '@';
    }
  }
  wsResults['!cols'] = [
    { wch: 10 },
    { wch: 15 },
    { wch: 28 },
    { wch: 12 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 12 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsResults, 'Rekap_Nilai');

  // Sheet 2: Analisis Butir Soal
  const itemAoa: Array<Array<string | number>> = [
    ['No Soal', 'Kunci', 'Benar (%)', 'Tingkat Kesukaran', 'Pilih A', 'Pilih B', 'Pilih C', 'Pilih D', 'Pilih E', 'Kosong', 'Ganda'],
  ];
  for (const item of itemAnalysis) {
    itemAoa.push([
      item.questionNumber,
      item.correctKey,
      item.correctPercent,
      item.difficultyLabel,
      item.distribution.A,
      item.distribution.B,
      item.distribution.C,
      item.distribution.D,
      item.distribution.E,
      item.distribution.KOSONG,
      item.distribution.GANDA,
    ]);
  }
  const wsItems = XLSX.utils.aoa_to_sheet(itemAoa);
  wsItems['!cols'] = [
    { wch: 9 }, { wch: 8 }, { wch: 11 }, { wch: 17 },
    { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 9 }, { wch: 8 },
  ];
  XLSX.utils.book_append_sheet(wb, wsItems, 'Analisis_Butir_Soal');

  const safeName = exam.name.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28);
  XLSX.writeFile(wb, `Rekap_Nilai_${safeName}.xlsx`);
}

/**
 * Exports official Indonesian School Exam Report PDF with Kop Sekolah, Summary, Ranked Table,
 * Item Analysis, and Kepala Sekolah + Guru Mata Pelajaran signature blocks.
 */
export function exportExamReportToPdf(
  exam: ExamConfig,
  results: ScanResult[],
  summary: ExamSummaryStats,
  itemAnalysis: ItemAnalysisEntry[],
  school: SchoolSettings
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const drawHeader = () => {
    if (school.schoolLogoDataUrl) {
      try {
        doc.addImage(school.schoolLogoDataUrl, 16, 10.5, 14, 14);
      } catch {
        // Ignore malformed image data
      }
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(school.departmentName.toUpperCase(), 105, 14, { align: 'center' });
    doc.setFontSize(13);
    doc.text(school.schoolName.toUpperCase(), 105, 19.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(school.schoolAddress, 105, 24, { align: 'center' });
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.7);
    doc.line(15, 27, 195, 27);
    doc.setLineWidth(0.25);
    doc.line(15, 28, 195, 28);
  };

  drawHeader();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('LAPORAN HASIL EVALUASI & ANALISIS BUTIR SOAL', 105, 34.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Ujian: ${exam.name}`, 15, 41);
  doc.text(`Mata Pelajaran: ${exam.subject}`, 15, 45.5);
  doc.text(`Tanggal / KKM: ${exam.examDate} / ${exam.kkm}`, 15, 50);

  doc.text(
    `Tahun Pelajaran: ${school.academicYear ? `${school.academicYear} (${school.semester})` : school.semester}`,
    125,
    41
  );
  doc.text(`Peserta Terpindai: ${summary.totalScanned} siswa`, 125, 45.5);
  doc.text(
    `Rata-rata: ${summary.averageScore} | Ketuntasan: ${summary.passRatePercent}%`,
    125,
    50
  );

  // Table Header
  let y = 57;
  const colX = [15, 25, 49, 102, 120, 132, 144, 156, 169, 182];
  const headers = ['No', 'NISN', 'Nama Siswa', 'Kelas', 'Pkt', 'B', 'S', 'K', 'Nilai', 'Ket.'];

  const drawTableHead = (curY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(15, curY, 180, 7, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(15, curY, 180, 7, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    headers.forEach((h, i) => {
      doc.text(h, colX[i] + 1.2, curY + 4.8);
    });
  };

  drawTableHead(y);
  y += 7;

  const sorted = [...results].sort((a, b) => b.finalScore - a.finalScore);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  sorted.forEach((r, idx) => {
    if (y > 260) {
      doc.addPage();
      drawHeader();
      y = 35;
      drawTableHead(y);
      y += 7;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
    }
    doc.setDrawColor(226, 232, 240);
    doc.rect(15, y, 180, 6.5, 'S');
    doc.setTextColor(15, 23, 42);
    doc.text(String(idx + 1), colX[0] + 1.5, y + 4.4);
    doc.text(r.nisn, colX[1] + 1, y + 4.4);
    doc.text(r.studentName.slice(0, 26), colX[2] + 1, y + 4.4);
    doc.text(r.className.slice(0, 10), colX[3] + 1, y + 4.4);
    doc.text(r.packageCode, colX[4] + 2, y + 4.4);
    doc.text(String(r.correctCount), colX[5] + 1.5, y + 4.4);
    doc.text(String(r.wrongCount), colX[6] + 1.5, y + 4.4);
    doc.text(String(r.blankCount), colX[7] + 1.5, y + 4.4);
    doc.setFont('helvetica', 'bold');
    doc.text(String(r.finalScore), colX[8] + 1.5, y + 4.4);
    doc.setTextColor(r.passed ? 5 : 185, r.passed ? 150 : 28, r.passed ? 105 : 28);
    doc.text(r.passed ? 'Tuntas' : 'Rem.', colX[9] + 1, y + 4.4);
    doc.setFont('helvetica', 'normal');
    y += 6.5;
  });

  // Add Item Analysis summary section on same or next page
  y += 8;
  if (y > 220) {
    doc.addPage();
    drawHeader();
    y = 35;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('RINGKASAN ANALISIS BUTIR SOAL', 15, y);
  y += 4;

  const mudahCount = itemAnalysis.filter((i) => i.difficultyLabel === 'Mudah').length;
  const sedangCount = itemAnalysis.filter((i) => i.difficultyLabel === 'Sedang').length;
  const sukarCount = itemAnalysis.filter((i) => i.difficultyLabel === 'Sukar').length;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Distribusi Tingkat Kesukaran: Mudah (${mudahCount} soal) · Sedang (${sedangCount} soal) · Sukar (${sukarCount} soal)`,
    15,
    y + 4
  );

  // Official Signature Blocks (Kepala Sekolah & Guru Mata Pelajaran)
  y += 14;
  if (y > 245) {
    doc.addPage();
    drawHeader();
    y = 40;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  doc.text('Mengetahui,', 25, y);
  doc.text('Kepala Sekolah,', 25, y + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text(school.principalName, 25, y + 23);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${school.principalNip || '-'}`, 25, y + 27.5);

  doc.text(`Dicetak, ${exam.examDate}`, 130, y);
  doc.text(`Guru Mata Pelajaran ${exam.subject},`, 130, y + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.text(exam.teacherName, 130, y + 23);
  doc.setFont('helvetica', 'normal');
  doc.text(`NIP. ${exam.teacherNip || '-'}`, 130, y + 27.5);

  const safeName = exam.name.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 28);
  doc.save(`Laporan_Resmi_${safeName}.pdf`);
}

export function exportStudentsToExcel(students: StudentRecord[]): void {
  const wb = XLSX.utils.book_new();
  const rows = [
    ['NISN', 'Nama Lengkap', 'Kelas', 'Jenis Kelamin'],
    ...students.map((s) => [s.nisn, s.name, s.className, s.gender]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  for (let r = 1; r < rows.length; r++) {
    const cellRef = XLSX.utils.encode_cell({ r, c: 0 });
    if (ws[cellRef]) {
      ws[cellRef].t = 's';
      ws[cellRef].z = '@';
    }
  }
  ws['!cols'] = [{ wch: 15 }, { wch: 28 }, { wch: 12 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Master_Siswa');
  XLSX.writeFile(wb, 'Data_Master_Siswa_SmartOMR.xlsx');
}
