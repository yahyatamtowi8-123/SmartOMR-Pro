import { ExamConfig, ItemAnalysisEntry, ScanResult, SchoolSettings } from '../types/omr';
import { computeExamSummary } from '../utils/omrScoring';

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheets: Array<{ sheetId: number; title: string }>;
}

export class GoogleAuthExpiredError extends Error {
  constructor(message = 'Sesi akses Google Sheets berakhir. Silakan masuk ulang dengan Google.') {
    super(message);
    this.name = 'GoogleAuthExpiredError';
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9\-_]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9\-_]{15,120}$/.test(trimmed)) return trimmed;
  return null;
}

async function googleApiFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 || res.status === 403) {
    throw new GoogleAuthExpiredError();
  }
  if (!res.ok) {
    let errText = `HTTP ${res.status}`;
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json.error?.message) errText = json.error.message;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(`Gagal mengakses Google API: ${errText}`);
  }
  return res;
}

export async function listDriveSpreadsheets(
  accessToken: string,
  searchQuery = ''
): Promise<DriveSpreadsheetFile[]> {
  const escaped = searchQuery.trim().replace(/'/g, "\\'");
  const qParts = [
    "mimeType='application/vnd.google-apps.spreadsheet'",
    'trashed=false',
  ];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });
  const res = await googleApiFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  const data = (await res.json()) as { files?: DriveSpreadsheetFile[] };
  return data.files ?? [];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const params = new URLSearchParams({
    fields: 'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)',
  });
  const res = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?${params.toString()}`,
    accessToken
  );
  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    title: data.properties?.title ?? 'Spreadsheet Tanpa Judul',
    sheets: (data.sheets ?? []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title ?? `Sheet${idx + 1}`,
    })),
  };
}

export async function readSpreadsheetRows(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<Record<string, unknown>[]> {
  const escapedTitle = sheetTitle.replace(/'/g, "''");
  const range = encodeURIComponent(`'${escapedTitle}'!A1:Z1000`);
  const res = await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}?valueRenderOption=FORMATTED_VALUE`,
    accessToken
  );
  const data = (await res.json()) as { values?: string[][] };
  const rows = data.values ?? [];
  if (rows.length < 2) return [];

  const headers = rows[0].map((h, i) => (String(h ?? '').trim() || `KOLOM_${i + 1}`));
  return rows.slice(1).map((row) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      obj[header] = row[idx] ?? '';
    });
    return obj;
  });
}

function buildResultsSheetValues(
  exam: ExamConfig,
  results: ScanResult[],
  itemAnalysis: ItemAnalysisEntry[],
  school: SchoolSettings
): { gradebookValues: unknown[][]; analysisValues: unknown[][] } {
  const sorted = [...results].sort((a, b) => b.finalScore - a.finalScore);
  const summary = computeExamSummary(sorted);

  const gradebookValues: unknown[][] = [
    ['LAPORAN HASIL KOREKSI OMR — SMARTOMR PRO'],
    ['Sekolah', school.schoolName, 'Tahun Ajaran', `${school.academicYear} (${school.semester})`],
    ['Ujian', exam.name, 'Mata Pelajaran', exam.subject],
    ['Tanggal Ujian', exam.examDate, 'KKM', exam.kkm],
    [
      'Jumlah Peserta',
      summary.totalScanned,
      'Rata-Rata',
      summary.averageScore,
      'Ketuntasan (%)',
      summary.passRatePercent,
    ],
    [],
    [
      'Peringkat',
      'NISN (Teks)',
      'Nama Lengkap Siswa',
      'Kelas',
      'Paket Soal',
      'Benar',
      'Salah',
      'Kosong',
      'Ganda',
      'Nilai Akhir',
      'Status Ketuntasan',
      'Akurasi OMR (%)',
    ],
    ...sorted.map((r, idx) => [
      idx + 1,
      `'${r.nisn}`, // Force leading-zero preservation in Google Sheets
      r.studentName,
      r.className,
      r.packageCode,
      r.correctCount,
      r.wrongCount,
      r.blankCount,
      r.doubleCount,
      r.finalScore,
      r.passed ? 'Tuntas' : 'Belum Tuntas',
      r.confidence,
    ]),
  ];

  const analysisValues: unknown[][] = [
    ['ANALISIS BUTIR SOAL & DISTRIBUSI JAWABAN'],
    ['Ujian', `${exam.name} (${exam.subject})`, 'Total Responden', sorted.length],
    [],
    [
      'Nomor Soal',
      'Kunci Jawaban',
      'Bonus/Anulir',
      'Jumlah Benar',
      'Persentase Benar (%)',
      'Tingkat Kesukaran',
      'Pilihan A',
      'Pilihan B',
      'Pilihan C',
      'Pilihan D',
      'Pilihan E',
      'Kosong',
      'Ganda',
    ],
    ...itemAnalysis.map((item) => [
      item.questionNumber,
      item.correctKey,
      item.isBonus ? 'Ya' : 'Tidak',
      item.correctCount,
      item.correctPercent,
      item.difficultyLabel,
      item.distribution.A,
      item.distribution.B,
      item.distribution.C,
      item.distribution.D,
      item.distribution.E,
      item.distribution.KOSONG,
      item.distribution.GANDA,
    ]),
  ];

  return { gradebookValues, analysisValues };
}

export async function createExamResultsSpreadsheet(
  accessToken: string,
  title: string,
  exam: ExamConfig,
  results: ScanResult[],
  itemAnalysis: ItemAnalysisEntry[],
  school: SchoolSettings
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const createRes = await googleApiFetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title },
        sheets: [
          { properties: { title: 'Rekap Nilai' } },
          { properties: { title: 'Analisis Butir Soal' } },
        ],
      }),
    }
  );
  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
  };

  const spreadsheetId = created.spreadsheetId;
  const { gradebookValues, analysisValues } = buildResultsSheetValues(
    exam,
    results,
    itemAnalysis,
    school
  );

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Rekap Nilai'!A1", values: gradebookValues },
          { range: "'Analisis Butir Soal'!A1", values: analysisValues },
        ],
      }),
    }
  );

  return {
    spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    title: created.properties?.title ?? title,
  };
}

export async function updateExamResultsSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  exam: ExamConfig,
  results: ScanResult[],
  itemAnalysis: ItemAnalysisEntry[],
  school: SchoolSettings
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existingTitles = new Set(meta.sheets.map((s) => s.title));

  const addSheetRequests: Array<{ addSheet: { properties: { title: string } } }> = [];
  if (!existingTitles.has('Rekap Nilai')) {
    addSheetRequests.push({ addSheet: { properties: { title: 'Rekap Nilai' } } });
  }
  if (!existingTitles.has('Analisis Butir Soal')) {
    addSheetRequests.push({ addSheet: { properties: { title: 'Analisis Butir Soal' } } });
  }

  if (addSheetRequests.length > 0) {
    await googleApiFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({ requests: addSheetRequests }),
      }
    );
  }

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: ["'Rekap Nilai'!A1:Z1000", "'Analisis Butir Soal'!A1:Z1000"],
      }),
    }
  );

  const { gradebookValues, analysisValues } = buildResultsSheetValues(
    exam,
    results,
    itemAnalysis,
    school
  );

  await googleApiFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Rekap Nilai'!A1", values: gradebookValues },
          { range: "'Analisis Butir Soal'!A1", values: analysisValues },
        ],
      }),
    }
  );

  return {
    spreadsheetId,
    spreadsheetUrl: meta.spreadsheetUrl,
    title: meta.title,
  };
}
