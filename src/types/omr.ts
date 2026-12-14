export type UserRole = 'admin' | 'guru';

export type QuestionCountOption = 20 | 25 | 30 | 40 | 50;
export type ChoiceCountOption = 4 | 5; // 4 = A-D, 5 = A-E
export type PaperSizeOption = 'a4' | 'half_a4';
export type PackageMode = 'single' | 'multi';
export type PackageCode = 'A' | 'B' | 'C';
export type AnswerLetter = 'A' | 'B' | 'C' | 'D' | 'E';
export type BubbleReadState = AnswerLetter | 'KOSONG' | 'GANDA';

export interface UserAccount {
  id: string;
  username: string;
  password: string;
  role: UserRole;
  fullName: string;
  nip: string;
  googleEmail?: string;
  subjects: string[];
  classes: string[];
  isActive: boolean;
  createdAt: string;
}

export interface AuthSession {
  userId: string;
  username: string;
  role: UserRole;
  fullName: string;
  nip: string;
  loggedInAt: string;
}

export interface StudentRecord {
  id: string;
  nisn: string; // Strictly 10-digit string preserving leading zeros
  name: string;
  className: string;
  gender: 'L' | 'P';
}

export type ThemeMode = 'light' | 'dark';
export type ColorPaletteOption = 'emerald' | 'indigo' | 'ocean' | 'plum' | 'rose' | 'amber';
export type AppFontOption = 'jakarta' | 'poppins' | 'nunito' | 'ibm_plex';
export type BackgroundImageOption =
  | 'none'
  | 'geometric-grid'
  | 'campus-waves'
  | 'emerald-prism'
  | 'custom';
export type BackgroundAnimationOption =
  | 'none'
  | 'grid-scan'
  | 'floating-orbs'
  | 'wave-mesh';

export interface AppearanceSettings {
  themeMode: ThemeMode;
  colorPalette?: ColorPaletteOption;
  fontFamily: AppFontOption;
  backgroundImageMode: BackgroundImageOption;
  customBackgroundImageDataUrl?: string | null;
  backgroundOpacity: number; // 10 - 50
  backgroundAnimation: BackgroundAnimationOption;
}

export interface SchoolSettings {
  departmentName: string;
  schoolName: string;
  schoolAddress: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  principalName: string;
  principalNip: string;
  defaultKkm: number;
  defaultOmrSensitivity: number; // 0.15 - 0.55 darkness fill threshold
  schoolLogoDataUrl?: string | null;
}

export interface ScoringConfig {
  mode: 'scale100' | 'custom';
  correctPoints: number;
  wrongPoints: number;
  blankPoints: number;
}

export interface ExamConfig {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherNip: string;
  name: string;
  subject: string;
  targetClasses: string[];
  examDate: string;
  kkm: number;
  questionCount: QuestionCountOption;
  choiceCount: ChoiceCountOption;
  paperSize?: PaperSizeOption;
  packageMode: PackageMode;
  scoring: ScoringConfig;
  // Key per package ('A' used for single mode; 'A','B','C' for multi mode)
  answerKeys: Record<PackageCode, string[]>; // 'A'..'E' or 'BONUS'
  bonusQuestions: number[]; // 1-indexed question numbers marked BONUS/Anulir
  createdAt: string;
  updatedAt: string;
}

export interface ScanResult {
  id: string;
  examId: string;
  teacherId: string;
  nisn: string;
  studentId: string | null;
  studentName: string;
  className: string;
  packageCode: PackageCode;
  answers: BubbleReadState[]; // length = questionCount
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  doubleCount: number;
  finalScore: number;
  passed: boolean;
  confidence: number; // 0 - 100
  manuallyCorrected: boolean;
  scannedAt: string;
  imageId?: string; // IndexedDB key for warped preview thumbnail
}

export interface ActivityLog {
  id: string;
  actorName: string;
  actorRole: UserRole;
  description: string;
  timestamp: string;
}

export interface AppDatabase {
  version: number;
  users: UserAccount[];
  students: StudentRecord[];
  schoolSettings: SchoolSettings;
  appearance?: AppearanceSettings;
  exams: ExamConfig[];
  scanResults: ScanResult[];
  activities: ActivityLog[];
}

export interface ItemAnalysisEntry {
  questionNumber: number;
  correctKey: string;
  isBonus: boolean;
  correctCount: number;
  totalRespondents: number;
  correctPercent: number;
  difficultyLabel: 'Mudah' | 'Sedang' | 'Sukar';
  distribution: Record<'A' | 'B' | 'C' | 'D' | 'E' | 'KOSONG' | 'GANDA', number>;
}
