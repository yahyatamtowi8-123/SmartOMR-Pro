import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { ExamConfig, PaperSizeOption, SchoolSettings } from '../../types/omr';
import { generateLjkTemplatePdf } from '../../utils/exportGenerators';
import { buildLjkGeometry } from '../../utils/ljkLayout';

interface LjkPrintPreviewProps {
  exams: ExamConfig[];
  selectedExamId: string;
  onSelectExam: (examId: string) => void;
  onChangePaperSize: (examId: string, paperSize: PaperSizeOption) => void;
  school: SchoolSettings;
}

export const LjkPrintPreview: React.FC<LjkPrintPreviewProps> = ({
  exams,
  selectedExamId,
  onSelectExam,
  onChangePaperSize,
  school,
}) => {
  const activeExam = exams.find((e) => e.id === selectedExamId) ?? exams[0] ?? null;
  const [downloading, setDownloading] = useState(false);

  if (!activeExam) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <p className="text-sm text-slate-600">
          Buat ujian terlebih dahulu pada menu &quot;Ujian &amp; Kunci Jawaban Saya&quot; untuk mencetak template LJK.
        </p>
      </div>
    );
  }

  const paperSize: PaperSizeOption = activeExam.paperSize ?? 'a4';
  const isHalf = paperSize === 'half_a4';
  const spec = buildLjkGeometry(
    activeExam.questionCount,
    activeExam.choiceCount,
    activeExam.packageMode === 'multi',
    paperSize
  );
  const { paper } = spec;
  const midX = paper.widthMm / 2;

  const handleDownloadPdf = () => {
    setDownloading(true);
    try {
      generateLjkTemplatePdf({ ...activeExam, paperSize }, school);
    } finally {
      setTimeout(() => setDownloading(false), 300);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Cetak Template LJK (Generator PDF Presisi)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pilih ukuran A4 Penuh atau Setengah A4 (A5) dengan 4 kotak penanda sudut dan blok bulatan NISN 10×10.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={downloading}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          {downloading
            ? 'Menyiapkan PDF...'
            : `Unduh PDF LJK (${isHalf ? 'Setengah A4' : 'A4'})`}
        </button>
      </div>

      {/* Selector & Paper Size Bar */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <label htmlFor="print-exam-select" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Pilih Ujian:
            </label>
            <select
              id="print-exam-select"
              value={activeExam.id}
              onChange={(e) => onSelectExam(e.target.value)}
              className="w-full min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 sm:max-w-md"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.subject} · {ex.questionCount} soal)
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
            <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Ukuran Kertas:
            </span>
            <div
              role="group"
              aria-label="Pilih ukuran kertas LJK"
              className="grid w-full grid-cols-1 gap-1 rounded-lg bg-slate-100 p-1 sm:inline-flex sm:w-auto"
            >
              <button
                type="button"
                onClick={() => onChangePaperSize(activeExam.id, 'a4')}
                className={`rounded-md px-3 py-1.5 text-center text-xs font-semibold transition-colors ${
                  paperSize === 'a4'
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 Penuh (210×297 mm)
              </button>
              <button
                type="button"
                onClick={() => onChangePaperSize(activeExam.id, 'half_a4')}
                className={`rounded-md px-3 py-1.5 text-center text-xs font-semibold transition-colors ${
                  paperSize === 'half_a4'
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Setengah A4 / A5 (148×210 mm)
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Printer className="h-3.5 w-3.5 text-emerald-700" />
            {paper.label}
          </span>
          <span aria-hidden="true">·</span>
          <span>{spec.columnsCount} Kolom Jawaban</span>
          <span aria-hidden="true">·</span>
          <span>{activeExam.packageMode === 'multi' ? 'Multi-Paket A/B/C' : 'Paket Tunggal'}</span>
        </div>
      </div>

      {/* Exact SVG Sheet Preview */}
      <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-100 p-4 sm:p-8">
        <div
          className={`ljk-paper-surface w-full overflow-hidden rounded-lg border border-slate-300 bg-white shadow-md ${
            isHalf ? 'max-w-[500px]' : 'max-w-[660px]'
          }`}
        >
          <svg
            viewBox={`0 0 ${paper.widthMm} ${paper.heightMm}`}
            className="h-auto w-full"
            role="img"
            aria-label={`Pratinjau Lembar Jawaban Komputer ${activeExam.name} (${paper.label})`}
          >
            <rect width={paper.widthMm} height={paper.heightMm} fill="#ffffff" />

            {/* 4 Black Anchor Markers */}
            {paper.anchors.map((a) => (
              <rect
                key={a.id}
                x={a.xMm}
                y={a.yMm}
                width={a.sizeMm}
                height={a.sizeMm}
                fill="#0a0c12"
              />
            ))}

            {/* Kop Sekolah */}
            {school.schoolLogoDataUrl && (
              <image
                href={school.schoolLogoDataUrl}
                x={isHalf ? 20 : 28}
                y={isHalf ? 7.2 : 10.5}
                width={isHalf ? 10 : 14}
                height={isHalf ? 10 : 14}
                preserveAspectRatio="xMidYMid meet"
              />
            )}
            <text
              x={midX}
              y={isHalf ? 9.5 : 14.5}
              textAnchor="middle"
              fontSize={isHalf ? 2.6 : 3.4}
              fontWeight="bold"
              fill="#0f172a"
            >
              {school.departmentName.toUpperCase()}
            </text>
            <text
              x={midX}
              y={isHalf ? 13.5 : 20}
              textAnchor="middle"
              fontSize={isHalf ? 3.5 : 4.6}
              fontWeight="bold"
              fill="#0f172a"
            >
              {school.schoolName.toUpperCase()}
            </text>
            <text
              x={midX}
              y={isHalf ? 17 : 24.5}
              textAnchor="middle"
              fontSize={isHalf ? 2.1 : 2.7}
              fill="#475569"
            >
              {school.schoolAddress}
            </text>
            <text
              x={midX}
              y={isHalf ? 21 : 30}
              textAnchor="middle"
              fontSize={isHalf ? 2.5 : 3.2}
              fontWeight="bold"
              fill="#0f172a"
            >
              LJK — {activeExam.name.toUpperCase()}
            </text>
            <text
              x={midX}
              y={isHalf ? 24.2 : 34}
              textAnchor="middle"
              fontSize={isHalf ? 2.2 : 2.8}
              fill="#475569"
            >
              {activeExam.subject} · TA {school.academicYear} ({school.semester})
            </text>
            <line
              x1={isHalf ? 15 : 22}
              y1={paper.dividerTopYMm}
              x2={paper.widthMm - (isHalf ? 15 : 22)}
              y2={paper.dividerTopYMm}
              stroke="#64748b"
              strokeWidth="0.45"
            />

            {/* Left Quadrant */}
            <text
              x={isHalf ? 10 : 16}
              y={isHalf ? 30.5 : 43}
              fontSize={isHalf ? 2.2 : 2.8}
              fontWeight="bold"
              fill="#1e293b"
            >
              NAMA LENGKAP PESERTA
            </text>
            <rect
              x={isHalf ? 10 : 16}
              y={isHalf ? 32 : 45}
              width={isHalf ? 58 : 84}
              height={isHalf ? 6.5 : 9}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="0.28"
            />
            <text
              x={isHalf ? 10 : 16}
              y={isHalf ? 42 : 59}
              fontSize={isHalf ? 2.2 : 2.8}
              fontWeight="bold"
              fill="#1e293b"
            >
              KELAS / RUANG
            </text>
            <rect
              x={isHalf ? 10 : 16}
              y={isHalf ? 43.2 : 61}
              width={isHalf ? 28 : 44}
              height={isHalf ? 5.5 : 7.5}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="0.28"
            />
            <text
              x={isHalf ? 40 : 63}
              y={isHalf ? 42 : 59}
              fontSize={isHalf ? 2.2 : 2.8}
              fontWeight="bold"
              fill="#1e293b"
            >
              TANGGAL
            </text>
            <rect
              x={isHalf ? 40 : 63}
              y={isHalf ? 43.2 : 61}
              width={isHalf ? 28 : 37}
              height={isHalf ? 5.5 : 7.5}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="0.28"
            />

            <text
              x={isHalf ? 10 : 16}
              y={isHalf ? 54 : 73}
              fontSize={isHalf ? 2.2 : 2.8}
              fontWeight="bold"
              fill="#1e293b"
            >
              PAKET SOAL:
            </text>
            {spec.packageBubbles.map((p) => (
              <g key={p.code}>
                <circle
                  cx={p.xMm}
                  cy={p.yMm}
                  r={p.radiusMm}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="0.28"
                />
                <text
                  x={p.xMm}
                  y={p.yMm + 0.75}
                  textAnchor="middle"
                  fontSize={isHalf ? 1.9 : 2.3}
                  fontWeight="bold"
                  fill="#94a3b8"
                >
                  {p.label}
                </text>
              </g>
            ))}

            <rect
              x={isHalf ? 10 : 16}
              y={isHalf ? 59.5 : 82}
              width={isHalf ? 58 : 84}
              height={isHalf ? 16 : 24}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="0.28"
            />
            <text
              x={isHalf ? 11.5 : 18}
              y={isHalf ? 63 : 86.5}
              fontSize={isHalf ? 2 : 2.5}
              fontWeight="bold"
              fill="#334155"
            >
              PETUNJUK &amp; TANDA TANGAN
            </text>
            <text
              x={isHalf ? 11.5 : 18}
              y={isHalf ? 66 : 90.5}
              fontSize={isHalf ? 1.8 : 2.3}
              fill="#64748b"
            >
              • Hitamkan bulatan penuh (2B / tinta hitam).
            </text>
            <text
              x={isHalf ? 11.5 : 18}
              y={isHalf ? 68.8 : 94}
              fontSize={isHalf ? 1.8 : 2.3}
              fill="#64748b"
            >
              • Jangan mengotori 4 kotak hitam sudut kertas.
            </text>
            <line
              x1={isHalf ? 12 : 18}
              y1={isHalf ? 73 : 102}
              x2={isHalf ? 44 : 58}
              y2={isHalf ? 73 : 102}
              stroke="#94a3b8"
              strokeWidth="0.28"
            />

            {/* Right Quadrant: NISN 10x10 */}
            <text
              x={isHalf ? 105 : 147}
              y={isHalf ? 30.5 : 43}
              textAnchor="middle"
              fontSize={isHalf ? 2.2 : 2.8}
              fontWeight="bold"
              fill="#0f172a"
            >
              {isHalf ? 'NISN (10 DIGIT)' : 'NOMOR INDUK SISWA NASIONAL (NISN)'}
            </text>
            <rect
              x={isHalf ? 71.5 : 105}
              y={isHalf ? 31.8 : 45}
              width={isHalf ? 67 : 87}
              height={isHalf ? 44.5 : 61}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="0.28"
            />
            {spec.nisnColumns.map((col) => (
              <g key={col.colIndex}>
                <rect
                  x={col.writeBoxXMm}
                  y={col.writeBoxYMm}
                  width={col.writeBoxSizeMm}
                  height={col.writeBoxSizeMm}
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="0.28"
                />
                {col.bubbles.map((b) => (
                  <g key={b.label}>
                    <circle
                      cx={b.xMm}
                      cy={b.yMm}
                      r={b.radiusMm}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth="0.24"
                    />
                    <text
                      x={b.xMm}
                      y={b.yMm + 0.65}
                      textAnchor="middle"
                      fontSize={isHalf ? 1.65 : 2.1}
                      fontWeight="bold"
                      fill="#94a3b8"
                    >
                      {b.label}
                    </text>
                  </g>
                ))}
              </g>
            ))}

            {/* Divider */}
            <line
              x1={isHalf ? 8 : 14}
              y1={paper.dividerMidYMm}
              x2={paper.widthMm - (isHalf ? 8 : 14)}
              y2={paper.dividerMidYMm}
              stroke="#64748b"
              strokeWidth="0.4"
            />
            <text
              x={midX}
              y={paper.answerHeaderYMm}
              textAnchor="middle"
              fontSize={isHalf ? 2.4 : 3}
              fontWeight="bold"
              fill="#1e293b"
            >
              PILIHAN JAWABAN
            </text>

            {/* Answer Bubble Grid */}
            {spec.answerRows.map((row) => (
              <g key={row.questionNumber}>
                {row.questionNumber % 5 === 1 && row.questionNumber > 1 && (
                  <line
                    x1={row.numberLabelXMm - 1.5}
                    y1={row.yMm - (isHalf ? 3.2 : 4.3)}
                    x2={
                      row.numberLabelXMm +
                      (isHalf
                        ? spec.columnsCount === 2
                          ? 48
                          : 34
                        : spec.columnsCount === 2
                          ? 64
                          : 48)
                    }
                    y2={row.yMm - (isHalf ? 3.2 : 4.3)}
                    stroke="#cbd5e1"
                    strokeWidth="0.2"
                  />
                )}
                <text
                  x={row.numberLabelXMm + (isHalf ? 3.5 : 4)}
                  y={row.yMm + 0.8}
                  textAnchor="end"
                  fontSize={isHalf ? 2.1 : 2.6}
                  fontWeight="bold"
                  fill="#1e293b"
                >
                  {String(row.questionNumber).padStart(2, '0')}
                </text>
                {row.bubbles.map((b) => (
                  <g key={b.label}>
                    <circle
                      cx={b.xMm}
                      cy={b.yMm}
                      r={b.radiusMm}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth="0.22"
                    />
                    <text
                      x={b.xMm}
                      y={b.yMm + 0.75}
                      textAnchor="middle"
                      fontSize={isHalf ? 1.75 : 2.2}
                      fontWeight="bold"
                      fill="#94a3b8"
                    >
                      {b.label}
                    </text>
                  </g>
                ))}
              </g>
            ))}
          </svg>
        </div>
      </div>
    </div>
  );
};
