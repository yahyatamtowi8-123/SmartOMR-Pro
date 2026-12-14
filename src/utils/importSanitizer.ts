import { StudentRecord } from '../types/omr';
import { isValidNisn, normalizeNisn } from './omrScoring';

export interface ImportRowIssue {
  rowNumber: number;
  rawNisn: string;
  rawName: string;
  reason: string;
}

export interface SanitizedImportResult {
  validStudents: Omit<StudentRecord, 'id'>[];
  issues: ImportRowIssue[];
  skippedEmptyRows: number;
  duplicateInFileCount: number;
}

function findField(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const matchedKey = keys.find(
      (k) => k.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === candidate
    );
    if (matchedKey !== undefined) {
      const val = row[matchedKey];
      if (val !== null && val !== undefined) {
        return String(val).trim();
      }
    }
  }
  return '';
}

function isCompletelyEmptyRow(row: Record<string, unknown>): boolean {
  return Object.values(row).every(
    (v) => v === null || v === undefined || String(v).trim() === ''
  );
}

/**
 * Sanitizes parsed spreadsheet rows (Excel/CSV) with case-insensitive headers,
 * preserving leading zeros on 10-digit NISNs and reporting per-row validation errors.
 */
export function sanitizeImportedStudentRows(
  rawRows: Record<string, unknown>[],
  existingNisns: Set<string> = new Set()
): SanitizedImportResult {
  const validStudents: Omit<StudentRecord, 'id'>[] = [];
  const issues: ImportRowIssue[] = [];
  const seenInFile = new Set<string>();
  let skippedEmptyRows = 0;
  let duplicateInFileCount = 0;

  rawRows.forEach((row, index) => {
    const rowNumber = index + 2; // Excel header assumed row 1
    if (!row || isCompletelyEmptyRow(row)) {
      skippedEmptyRows++;
      return;
    }

    const rawNisn = findField(row, ['nisn', 'nomorinduk', 'nisnsiswa', 'noinduk']);
    const rawName = findField(row, ['namalengkap', 'nama', 'namasiswa', 'studentname']);
    const rawClass = findField(row, ['kelas', 'rombel', 'class', 'classname']);
    const rawGender = findField(row, ['jeniskelamin', 'jk', 'gender', 'kelamin', 'lp']);

    if (!rawNisn) {
      issues.push({
        rowNumber,
        rawNisn: '-',
        rawName: rawName || '-',
        reason: 'Kolom NISN kosong.',
      });
      return;
    }

    // Preserve leading zeros if numeric Excel dropped them (e.g., 84512390 -> 0084512390)
    const digitsOnly = rawNisn.replace(/\D/g, '');
    let candidateNisn = rawNisn.replace(/\s+/g, '');
    if (/^\d+$/.test(digitsOnly) && digitsOnly.length >= 7 && digitsOnly.length <= 10) {
      candidateNisn = normalizeNisn(digitsOnly);
    }

    if (!isValidNisn(candidateNisn)) {
      issues.push({
        rowNumber,
        rawNisn,
        rawName: rawName || '-',
        reason: 'NISN harus tepat 10 digit angka.',
      });
      return;
    }

    if (!rawName || rawName.length < 2) {
      issues.push({
        rowNumber,
        rawNisn: candidateNisn,
        rawName: rawName || '-',
        reason: 'Nama lengkap siswa tidak valid atau kosong.',
      });
      return;
    }

    if (!rawClass) {
      issues.push({
        rowNumber,
        rawNisn: candidateNisn,
        rawName,
        reason: 'Kolom Kelas kosong.',
      });
      return;
    }

    if (seenInFile.has(candidateNisn)) {
      duplicateInFileCount++;
      issues.push({
        rowNumber,
        rawNisn: candidateNisn,
        rawName,
        reason: 'NISN duplikat di dalam berkas impor.',
      });
      return;
    }

    seenInFile.add(candidateNisn);

    const normalizedGender = rawGender.toUpperCase().startsWith('P') ||
      rawGender.toUpperCase() === 'W' ||
      rawGender.toUpperCase() === 'F'
      ? 'P'
      : 'L';

    // Note: if already exists in DB, we still treat as valid update/upsert candidate,
    // or caller can see if existingNisns.has(candidateNisn)
    void existingNisns;

    validStudents.push({
      nisn: candidateNisn,
      name: rawName.replace(/\s+/g, ' '),
      className: rawClass.toUpperCase().replace(/\s+/g, '-'),
      gender: normalizedGender,
    });
  });

  return {
    validStudents,
    issues,
    skippedEmptyRows,
    duplicateInFileCount,
  };
}
