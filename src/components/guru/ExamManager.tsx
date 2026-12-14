import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Edit3,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuthSession,
  ChoiceCountOption,
  ExamConfig,
  PackageCode,
  PackageMode,
  PaperSizeOption,
  QuestionCountOption,
  SchoolSettings,
} from '../../types/omr';
import { parseAnswerKeyString } from '../../utils/omrScoring';

interface ExamManagerProps {
  session: AuthSession;
  teacherSubjects: string[];
  teacherClasses: string[];
  masterClasses: string[];
  school: SchoolSettings;
  exams: ExamConfig[];
  openCreateInitially?: boolean;
  onSaveExam: (exam: ExamConfig, isNew: boolean) => void;
  onDeleteExam: (examId: string) => void;
  onNavigateToPrint: (examId: string) => void;
}

const QUESTION_COUNTS: QuestionCountOption[] = [20, 25, 30, 40, 50];

export const ExamManager: React.FC<ExamManagerProps> = ({
  session,
  teacherSubjects,
  teacherClasses,
  masterClasses,
  school,
  exams,
  openCreateInitially = false,
  onSaveExam,
  onDeleteExam,
  onNavigateToPrint,
}) => {
  const availableClasses = Array.from(
    new Set([...teacherClasses, ...masterClasses])
  ).sort();

  const buildEmptyExam = (): ExamConfig => ({
    id: `exm-${Date.now()}`,
    teacherId: session.userId,
    teacherName: session.fullName,
    teacherNip: session.nip,
    name: '',
    subject: teacherSubjects[0] || '',
    targetClasses: availableClasses.slice(0, 1),
    examDate: new Date().toISOString().slice(0, 10),
    kkm: school.defaultKkm,
    questionCount: 20,
    choiceCount: 5,
    packageMode: 'single',
    scoring: {
      mode: 'scale100',
      correctPoints: 5,
      wrongPoints: 0,
      blankPoints: 0,
    },
    answerKeys: {
      A: Array(20).fill('A'),
      B: Array(20).fill('A'),
      C: Array(20).fill('A'),
    },
    bonusQuestions: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const [editingExam, setEditingExam] = useState<ExamConfig | null>(
    openCreateInitially ? buildEmptyExam() : null
  );
  const [isNewExam, setIsNewExam] = useState(openCreateInitially);
  const [activePackageTab, setActivePackageTab] = useState<PackageCode>('A');
  const [pasteInput, setPasteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const openCreate = () => {
    setIsNewExam(true);
    setEditingExam(buildEmptyExam());
    setActivePackageTab('A');
    setPasteInput('');
    setFormError(null);
  };

  const openEdit = (exam: ExamConfig) => {
    setIsNewExam(false);
    setEditingExam({
      ...exam,
      targetClasses: [...exam.targetClasses],
      scoring: { ...exam.scoring },
      answerKeys: {
        A: [...exam.answerKeys.A],
        B: [...exam.answerKeys.B],
        C: [...exam.answerKeys.C],
      },
      bonusQuestions: [...exam.bonusQuestions],
    });
    setActivePackageTab('A');
    setPasteInput('');
    setFormError(null);
  };

  const resizeKeys = (exam: ExamConfig, newCount: QuestionCountOption): ExamConfig => {
    const resizeArr = (arr: string[]) =>
      Array.from({ length: newCount }, (_, idx) => arr[idx] ?? 'A');
    return {
      ...exam,
      questionCount: newCount,
      answerKeys: {
        A: resizeArr(exam.answerKeys.A),
        B: resizeArr(exam.answerKeys.B),
        C: resizeArr(exam.answerKeys.C),
      },
      bonusQuestions: exam.bonusQuestions.filter((q) => q <= newCount),
    };
  };

  const handleToggleClass = (cls: string) => {
    if (!editingExam) return;
    const exists = editingExam.targetClasses.includes(cls);
    const next = exists
      ? editingExam.targetClasses.filter((c) => c !== cls)
      : [...editingExam.targetClasses, cls];
    setEditingExam({ ...editingExam, targetClasses: next });
  };

  const handleSetAnswer = (qIdx: number, letter: string) => {
    if (!editingExam) return;
    const updatedKey = [...editingExam.answerKeys[activePackageTab]];
    updatedKey[qIdx] = letter;
    setEditingExam({
      ...editingExam,
      answerKeys: {
        ...editingExam.answerKeys,
        [activePackageTab]: updatedKey,
      },
    });
  };

  const handleToggleBonus = (qNum: number) => {
    if (!editingExam) return;
    const exists = editingExam.bonusQuestions.includes(qNum);
    const nextBonus = exists
      ? editingExam.bonusQuestions.filter((q) => q !== qNum)
      : [...editingExam.bonusQuestions, qNum];
    setEditingExam({ ...editingExam, bonusQuestions: nextBonus });
  };

  const handleApplyPasteKey = () => {
    if (!editingExam) return;
    const parsed = parseAnswerKeyString(
      pasteInput,
      editingExam.questionCount,
      editingExam.choiceCount
    );
    setEditingExam({
      ...editingExam,
      answerKeys: {
        ...editingExam.answerKeys,
        [activePackageTab]: parsed,
      },
    });
    setPasteInput('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExam) return;
    setFormError(null);

    if (!editingExam.name.trim() || !editingExam.subject.trim()) {
      setFormError('Nama Ujian dan Mata Pelajaran wajib diisi.');
      return;
    }

    onSaveExam(
      {
        ...editingExam,
        name: editingExam.name.trim(),
        subject: editingExam.subject.trim(),
        updatedAt: new Date().toISOString(),
      },
      isNewExam
    );
    setEditingExam(null);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  const choiceLetters =
    editingExam?.choiceCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900 sm:text-2xl dark:text-white">
            Ujian &amp; Kunci Jawaban Saya
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 sm:mt-1 sm:text-sm dark:text-slate-400">
            Atur struktur soal (20–50 nomor), opsi A–D/A–E, multi-paket, dan kunci jawaban.
          </p>
        </div>

        {!editingExam && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:w-auto sm:py-2.5 sm:text-sm whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Buat Ujian Baru
          </button>
        )}
      </div>

      {savedToast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 sm:px-4 sm:py-3 sm:text-sm"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Ujian dan kunci jawaban berhasil disimpan.
        </div>
      )}

      {editingExam ? (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:space-y-6 sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 sm:pb-4 dark:border-slate-800">
            <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
              {isNewExam ? 'Buat Paket Ujian Baru' : `Edit Ujian: ${editingExam.name}`}
            </h2>
            <button
              type="button"
              onClick={() => setEditingExam(null)}
              aria-label="Tutup editor ujian"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="ex-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nama Ujian
              </label>
              <input
                id="ex-name"
                type="text"
                required
                value={editingExam.name}
                onChange={(e) => setEditingExam({ ...editingExam, name: e.target.value })}
                placeholder="Contoh: Penilaian Akhir Semester (PAS) Ganjil"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="ex-subj" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Mata Pelajaran
              </label>
              <input
                id="ex-subj"
                type="text"
                list="guru-subjects-list"
                required
                value={editingExam.subject}
                onChange={(e) => setEditingExam({ ...editingExam, subject: e.target.value })}
                placeholder="Contoh: Matematika"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <datalist id="guru-subjects-list">
                {teacherSubjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-2 lg:col-span-1">
              <div>
                <label htmlFor="ex-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Tanggal Ujian
                </label>
                <input
                  id="ex-date"
                  type="date"
                  value={editingExam.examDate}
                  onChange={(e) => setEditingExam({ ...editingExam, examDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 sm:px-3.5 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="ex-kkm" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  KKM
                </label>
                <input
                  id="ex-kkm"
                  type="number"
                  min={0}
                  max={100}
                  value={editingExam.kkm}
                  onChange={(e) => setEditingExam({ ...editingExam, kkm: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-2 lg:grid-cols-2">
              <div>
                <label htmlFor="ex-qcount" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Jumlah Soal
                </label>
                <select
                  id="ex-qcount"
                  value={editingExam.questionCount}
                  onChange={(e) =>
                    setEditingExam(
                      resizeKeys(editingExam, Number(e.target.value) as QuestionCountOption)
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {QUESTION_COUNTS.map((cnt) => (
                    <option key={cnt} value={cnt}>
                      {cnt} Soal PG
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="ex-choices" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Opsi Jawaban
                </label>
                <select
                  id="ex-choices"
                  value={editingExam.choiceCount}
                  onChange={(e) =>
                    setEditingExam({
                      ...editingExam,
                      choiceCount: Number(e.target.value) as ChoiceCountOption,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={4}>4 Opsi (A – D)</option>
                  <option value={5}>5 Opsi (A – E)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ex-papersize" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Ukuran Kertas LJK
              </label>
              <select
                id="ex-papersize"
                value={editingExam.paperSize ?? 'a4'}
                onChange={(e) =>
                  setEditingExam({
                    ...editingExam,
                    paperSize: e.target.value as PaperSizeOption,
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="a4">A4 Penuh (210 × 297 mm)</option>
                <option value="half_a4">Setengah A4 / A5 (148 × 210 mm)</option>
              </select>
            </div>

            <div>
              <label htmlFor="ex-pkgmode" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Mode Paket Soal
              </label>
              <select
                id="ex-pkgmode"
                value={editingExam.packageMode}
                onChange={(e) => {
                  const mode = e.target.value as PackageMode;
                  setEditingExam({ ...editingExam, packageMode: mode });
                  if (mode === 'single') setActivePackageTab('A');
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="single">Paket Tunggal</option>
                <option value="multi">Multi-Paket (A, B, C)</option>
              </select>
            </div>

            <div>
              <label htmlFor="ex-scoremode" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Mode Penilaian
              </label>
              <select
                id="ex-scoremode"
                value={editingExam.scoring.mode}
                onChange={(e) =>
                  setEditingExam({
                    ...editingExam,
                    scoring: {
                      ...editingExam.scoring,
                      mode: e.target.value as 'scale100' | 'custom',
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="scale100">Skala Otomatis 0 – 100</option>
                <option value="custom">Poin Kustom (Benar / Salah / Kosong)</option>
              </select>
            </div>
          </div>

          {editingExam.scoring.mode === 'custom' && (
            <div className="grid grid-cols-3 gap-2.5 rounded-lg bg-slate-50 p-3 sm:gap-3 sm:p-4 dark:bg-slate-800/60">
              <div>
                <label htmlFor="sc-b" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Benar
                </label>
                <input
                  id="sc-b"
                  type="number"
                  step="0.5"
                  value={editingExam.scoring.correctPoints}
                  onChange={(e) =>
                    setEditingExam({
                      ...editingExam,
                      scoring: { ...editingExam.scoring, correctPoints: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="sc-s" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Salah
                </label>
                <input
                  id="sc-s"
                  type="number"
                  step="0.5"
                  value={editingExam.scoring.wrongPoints}
                  onChange={(e) =>
                    setEditingExam({
                      ...editingExam,
                      scoring: { ...editingExam.scoring, wrongPoints: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="sc-k" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Kosong
                </label>
                <input
                  id="sc-k"
                  type="number"
                  step="0.5"
                  value={editingExam.scoring.blankPoints}
                  onChange={(e) =>
                    setEditingExam({
                      ...editingExam,
                      scoring: { ...editingExam.scoring, blankPoints: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {/* Target Classes Selector */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Kelas Peserta Ujian
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5 sm:gap-2">
              {availableClasses.map((cls) => {
                const selected = editingExam.targetClasses.includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => handleToggleClass(cls)}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold transition-colors sm:px-3 sm:py-1.5 ${
                      selected
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {cls}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Answer Key Editor */}
          <div className="border-t border-slate-200 pt-4 sm:pt-5 dark:border-slate-800">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Input Kunci Jawaban &amp; Soal Bonus
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klik huruf opsi atau tempel deretan kunci cepat. Klik ikon kilau untuk soal bonus.
                </p>
              </div>

              {editingExam.packageMode === 'multi' && (
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 sm:flex dark:bg-slate-800">
                  {(['A', 'B', 'C'] as PackageCode[]).map((pkg) => (
                    <button
                      key={pkg}
                      type="button"
                      onClick={() => setActivePackageTab(pkg)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                        activePackageTab === pkg
                          ? 'bg-[var(--app-accent)] text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      Paket {pkg}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Paste */}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                placeholder={`Tempel cepat ${editingExam.questionCount} huruf (misal: ABCDE...)`}
                aria-label="Tempel cepat string kunci jawaban"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleApplyPasteKey}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Terapkan Kunci
              </button>
            </div>

            {/* Interactive Grid */}
            <div className="mt-3.5 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-2 sm:gap-2.5 lg:grid-cols-4">
              {Array.from({ length: editingExam.questionCount }, (_, idx) => {
                const qNum = idx + 1;
                const activeVal = editingExam.answerKeys[activePackageTab][idx] ?? 'A';
                const isBonus = editingExam.bonusQuestions.includes(qNum);

                return (
                  <div
                    key={qNum}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 sm:px-3 ${
                      isBonus
                        ? 'border-amber-300 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30'
                        : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/40'
                    }`}
                  >
                    <span className="w-6 font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-slate-300">
                      {String(qNum).padStart(2, '0')}.
                    </span>

                    <div className="flex items-center gap-1">
                      {choiceLetters.map((letter) => {
                        const selected = !isBonus && activeVal === letter;
                        return (
                          <button
                            key={letter}
                            type="button"
                            disabled={isBonus}
                            onClick={() => handleSetAnswer(idx, letter)}
                            aria-label={`Soal ${qNum} kunci ${letter}`}
                            className={`h-7 w-7 rounded-md font-mono text-xs font-bold transition-colors ${
                              selected
                                ? 'bg-[var(--app-accent)] text-white'
                                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                            }`}
                          >
                            {letter}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleBonus(qNum)}
                      title="Tandai sebagai soal bonus/dianulir"
                      className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
                        isBonus
                          ? 'bg-amber-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-500 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                      }`}
                    >
                      <Sparkles className="inline h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {formError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3.5 sm:flex sm:justify-end sm:gap-3 sm:pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditingExam(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 sm:text-sm dark:border-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] sm:px-5 sm:text-sm"
            >
              <Save className="h-4 w-4" />
              Simpan Ujian
            </button>
          </div>
        </form>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          {exams.length === 0 ? (
            <div className="col-span-full rounded-xl border border-slate-200 bg-white p-8 text-center sm:p-10 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-600 sm:text-sm dark:text-slate-400">
                Belum ada ujian. Klik &quot;Buat Ujian Baru&quot; untuk menyiapkan kunci jawaban.
              </p>
            </div>
          ) : (
            exams.map((ex) => (
              <article
                key={ex.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                    {ex.name}
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                    <span>{ex.subject}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{ex.examDate}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>KKM {ex.kkm}</span>
                  </p>

                  <div className="mt-2.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-slate-600 sm:mt-3 sm:text-xs dark:text-slate-400">
                    <span className="font-mono">{ex.questionCount} soal</span>
                    <span aria-hidden="true">·</span>
                    <span>Opsi A–{ex.choiceCount === 4 ? 'D' : 'E'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ex.paperSize === 'half_a4' ? 'Setengah A4' : 'A4 Penuh'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ex.packageMode === 'multi' ? 'Paket A/B/C' : 'Tunggal'}</span>
                    {ex.bonusQuestions.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-amber-700 dark:text-amber-400">
                          {ex.bonusQuestions.length} bonus
                        </span>
                      </>
                    )}
                  </div>

                  <p className="mt-1.5 text-[11px] text-slate-500 sm:mt-2 sm:text-xs dark:text-slate-400">
                    Kelas: <span className="font-mono text-slate-700 dark:text-slate-200">{ex.targetClasses.join(', ') || '-'}</span>
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:mt-5 sm:pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onNavigateToPrint(ex.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5 text-[var(--app-accent-text)]" />
                    Cetak LJK
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(ex)}
                      aria-label={`Edit ujian ${ex.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteExam(ex.id)}
                      aria-label={`Hapus ujian ${ex.name}`}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
};
