import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialDatabase } from '../data/seedData.ts';
import { createTestSeedDatabase } from './testFixtures.ts';
import {
  HybridCloudPayload,
  findUnpushedLocalRecords,
  mergeHybridPayload,
  reconcileInitialHybridSync,
} from './hybridMerge.ts';

function makePayload(overrides: Partial<HybridCloudPayload> = {}): HybridCloudPayload {
  return {
    ok: true,
    incremental: false,
    serverTime: '2026-12-15T00:00:00.000Z',
    hasWorkspace: true,
    schoolSettings: null,
    appearance: null,
    teachers: [],
    students: [],
    exams: [],
    scanResults: [],
    activities: [],
    deletedIds: {
      teachers: [],
      students: [],
      exams: [],
      scanResults: [],
    },
    ...overrides,
  };
}

test('mergeHybridPayload preserves local data when remote workspace does not exist yet', () => {
  const prev = createTestSeedDatabase();
  const next = mergeHybridPayload(
    prev,
    makePayload({
      incremental: false,
      hasWorkspace: false,
      teachers: [],
      students: [],
    })
  );

  assert.equal(next, prev);
});

test('mergeHybridPayload full sync hydrates records while preserving custom background dataUrl', () => {
  const prev = createTestSeedDatabase();
  const prevWithBg = {
    ...prev,
    appearance: {
      ...prev.appearance!,
      customBackgroundImageDataUrl: 'data:image/png;base64,abc',
    },
  };

  const remoteStudent = {
    id: 'std-cloud-1',
    nisn: '9999999999',
    name: 'Siswa Cloud',
    className: 'XII-IPA-1',
    gender: 'P' as const,
  };

  const next = mergeHybridPayload(
    prevWithBg,
    makePayload({
      incremental: false,
      hasWorkspace: true,
      schoolSettings: {
        ...prev.schoolSettings,
        schoolName: 'SMA Negeri Cloud',
      },
      appearance: {
        themeMode: 'dark',
        colorPalette: 'indigo',
      },
      students: [remoteStudent],
    })
  );

  assert.equal(next.schoolSettings.schoolName, 'SMA Negeri Cloud');
  assert.equal(next.appearance?.themeMode, 'dark');
  assert.equal(next.appearance?.colorPalette, 'indigo');
  assert.equal(next.appearance?.customBackgroundImageDataUrl, 'data:image/png;base64,abc');
  assert.equal(next.students.length, 1);
  assert.equal(next.students[0]?.id, 'std-cloud-1');
  assert.ok(next.users.some((u) => u.role === 'admin'));
});

test('mergeHybridPayload incremental sync upserts updates and applies deletion tombstones', () => {
  const prev = createTestSeedDatabase();
  const existingExam = prev.exams[0]!;
  const existingStudent = prev.students[0]!;
  const deletedStudent = prev.students[1]!;

  const next = mergeHybridPayload(
    prev,
    makePayload({
      incremental: true,
      hasWorkspace: false,
      students: [
        { ...existingStudent, name: 'Nama Diperbarui' },
        {
          id: 'std-new-99',
          nisn: '8888888888',
          name: 'Siswa Baru',
          className: 'X-1',
          gender: 'L',
        },
      ],
      exams: [
        {
          ...existingExam,
          name: 'UAS Matematika Revisi',
        },
      ],
      deletedIds: {
        teachers: [],
        students: [deletedStudent.id],
        exams: [],
        scanResults: [],
      },
    })
  );

  assert.equal(
    next.students.find((s) => s.id === existingStudent.id)?.name,
    'Nama Diperbarui'
  );
  assert.equal(
    next.students.find((s) => s.id === deletedStudent.id),
    undefined
  );
  assert.equal(
    next.students.find((s) => s.id === 'std-new-99')?.name,
    'Siswa Baru'
  );
  assert.equal(
    next.exams.find((e) => e.id === existingExam.id)?.name,
    'UAS Matematika Revisi'
  );
});

test('mergeHybridPayload syncs remote custom background and explicit logo clearing across devices', () => {
  const prev = createTestSeedDatabase();
  const prevWithLogoAndBg = {
    ...prev,
    schoolSettings: {
      ...prev.schoolSettings,
      schoolLogoDataUrl: 'data:image/png;base64,oldlogo',
    },
    appearance: {
      ...prev.appearance!,
      customBackgroundImageDataUrl: 'data:image/png;base64,oldbg',
    },
  };

  const next = mergeHybridPayload(
    prevWithLogoAndBg,
    makePayload({
      incremental: true,
      hasWorkspace: true,
      schoolSettings: {
        ...prev.schoolSettings,
        schoolLogoDataUrl: null,
      },
      appearance: {
        themeMode: 'light',
        customBackgroundImageDataUrl: 'data:image/png;base64,newbg',
      },
    })
  );

  assert.equal(next.schoolSettings.schoolLogoDataUrl, null);
  assert.equal(next.appearance?.customBackgroundImageDataUrl, 'data:image/png;base64,newbg');
});

test('reconcileInitialHybridSync preserves unpushed second exam for Budi Santoso while applying remote appearance', () => {
  const local = createTestSeedDatabase();
  const seedExam = local.exams[0]!;
  const budiSecondExam = {
    ...seedExam,
    id: 'exm-budi-2',
    name: 'Ujian Akhir Semester Fisika',
    subject: 'Fisika',
    updatedAt: '2026-12-16T10:00:00.000Z',
  };
  const deletedRemoteExam = {
    ...seedExam,
    id: 'exm-deleted-remote',
    name: 'Ujian Sudah Dihapus',
  };
  local.exams = [budiSecondExam, seedExam, deletedRemoteExam];

  const remotePayload = makePayload({
    incremental: false,
    hasWorkspace: true,
    schoolSettings: {
      ...local.schoolSettings,
      schoolName: 'SMA Nusantara Terpadu',
    },
    appearance: {
      themeMode: 'dark',
      colorPalette: 'indigo',
    },
    exams: [seedExam],
    deletedIds: {
      teachers: [],
      students: [],
      exams: ['exm-deleted-remote'],
      scanResults: [],
    },
  });

  const { mergedDb, unpushed, hasUnpushed } = reconcileInitialHybridSync(local, remotePayload, {
    isAdmin: false,
    userId: 'usr-guru-1',
  });

  assert.equal(hasUnpushed, true);
  assert.deepEqual(
    unpushed.exams.map((e) => e.id),
    ['exm-budi-2']
  );
  assert.equal(mergedDb.schoolSettings.schoolName, 'SMA Nusantara Terpadu');
  assert.equal(mergedDb.appearance?.themeMode, 'dark');
  assert.equal(mergedDb.appearance?.colorPalette, 'indigo');
  assert.equal(mergedDb.exams.filter((e) => e.teacherId === 'usr-guru-1').length, 2);
  assert.ok(mergedDb.exams.some((e) => e.id === 'exm-budi-2'));
  assert.ok(!mergedDb.exams.some((e) => e.id === 'exm-deleted-remote'));
});

test('findUnpushedLocalRecords detects locally edited exam with newer updatedAt timestamp', () => {
  const local = createTestSeedDatabase();
  const newerLocalExam = {
    ...local.exams[0]!,
    name: 'PTS Matematika (Revisi Lokal)',
    updatedAt: '2026-12-17T08:00:00.000Z',
  };
  const olderRemoteExam = {
    ...local.exams[0]!,
    name: 'PTS Matematika (Lama)',
    updatedAt: '2026-12-17T07:00:00.000Z',
  };
  local.exams = [newerLocalExam];

  const unpushed = findUnpushedLocalRecords(
    local,
    makePayload({
      incremental: false,
      hasWorkspace: true,
      exams: [olderRemoteExam],
    }),
    { isAdmin: false, userId: 'usr-guru-1' }
  );

  assert.equal(unpushed.exams.length, 1);
  assert.equal(unpushed.exams[0]?.name, 'PTS Matematika (Revisi Lokal)');
});

test('createInitialDatabase starts empty before manual entry with schoolName SMA NEGERI 1 KABUN', () => {
  const initial = createInitialDatabase();

  assert.equal(initial.schoolSettings.schoolName, 'SMA NEGERI 1 KABUN');
  assert.equal(initial.schoolSettings.departmentName, '');
  assert.equal(initial.schoolSettings.schoolAddress, '');
  assert.equal(initial.schoolSettings.academicYear, '');
  assert.equal(initial.schoolSettings.principalName, '');
  assert.equal(initial.schoolSettings.principalNip, '');
  assert.equal(initial.users.filter((u) => u.role === 'guru').length, 0);
  assert.equal(initial.users.filter((u) => u.role === 'admin').length, 1);
  assert.equal(initial.students.length, 0);
  assert.equal(initial.exams.length, 0);
  assert.equal(initial.scanResults.length, 0);
  assert.equal(initial.activities.length, 0);
});

test('mergeHybridPayload full sync clears stale local activities when remote workspace has zero activities', () => {
  const base = createTestSeedDatabase();
  const prev = {
    ...base,
    activities: [
      {
        id: 'act-stale-1',
        actorName: 'Admin',
        actorRole: 'admin' as const,
        description: 'Log lama',
        timestamp: '2026-12-10T00:00:00.000Z',
      },
    ],
  };

  const next = mergeHybridPayload(
    prev,
    makePayload({
      incremental: false,
      hasWorkspace: true,
      activities: [],
    })
  );

  assert.equal(next.activities.length, 0);
});
