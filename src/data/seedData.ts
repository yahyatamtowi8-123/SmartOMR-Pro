import { AppDatabase, AppearanceSettings, ExamConfig, StudentRecord, UserAccount } from '../types/omr';

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  themeMode: 'light',
  colorPalette: 'emerald',
  fontFamily: 'jakarta',
  backgroundImageMode: 'none',
  customBackgroundImageDataUrl: null,
  backgroundOpacity: 24,
  backgroundAnimation: 'none',
};

export const SEED_USERS: UserAccount[] = [
  {
    id: 'usr-admin-1',
    username: 'admin',
    password: 'admin123',
    role: 'admin',
    fullName: 'Administrator',
    nip: '',
    subjects: [],
    classes: [],
    isActive: true,
    createdAt: '2026-01-10T07:00:00.000Z',
  },
];

export const SEED_STUDENTS: StudentRecord[] = [];

export const SEED_EXAMS: ExamConfig[] = [];

export function createInitialDatabase(): AppDatabase {
  return {
    version: 2,
    users: SEED_USERS.map((u) => ({ ...u, subjects: [...u.subjects], classes: [...u.classes] })),
    students: [],
    schoolSettings: {
      departmentName: '',
      schoolName: 'SMA NEGERI 1 KABUN',
      schoolAddress: '',
      academicYear: '',
      semester: 'Ganjil',
      principalName: '',
      principalNip: '',
      defaultKkm: 75,
      defaultOmrSensitivity: 0.3,
      schoolLogoDataUrl: null,
    },
    appearance: { ...DEFAULT_APPEARANCE },
    exams: [],
    scanResults: [],
    activities: [],
  };
}
