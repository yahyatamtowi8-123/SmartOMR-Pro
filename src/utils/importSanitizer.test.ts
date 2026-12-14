import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeImportedStudentRows } from './importSanitizer';

test('sanitizeImportedStudentRows handles case-insensitive headers, empty rows, and leading-zero NISNs', () => {
  const rawRows: Record<string, unknown>[] = [
    { nisn: '0084512390', 'nama lengkap': 'Aditya Pratama', kelas: 'x 1', jk: 'L' },
    { NISN: 91234567, Nama: 'Aisyah Nur', Rombel: 'X-1', 'Jenis Kelamin': 'Perempuan' },
    { nisn: '', nama: '', kelas: '' }, // Empty row should be skipped silently
    { nisn: '123', nama: 'Siswa Invalid', kelas: 'X-1', jk: 'L' }, // Too short NISN
    { nisn: '0084512390', nama: 'Duplikat NISN', kelas: 'X-1', jk: 'L' }, // Duplicate in file
  ];

  const result = sanitizeImportedStudentRows(rawRows);
  assert.equal(result.validStudents.length, 2);
  assert.equal(result.validStudents[0].nisn, '0084512390');
  assert.equal(result.validStudents[0].className, 'X-1');
  assert.equal(result.validStudents[1].nisn, '0091234567');
  assert.equal(result.validStudents[1].gender, 'P');
  assert.equal(result.skippedEmptyRows, 1);
  assert.equal(result.duplicateInFileCount, 1);
  assert.equal(result.issues.length, 2);
});
