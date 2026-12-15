import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialDatabase } from '../data/seedData.ts';
import { HybridCloudPayload, mergeHybridPayload } from './hybridMerge.ts';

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
  const prev = createInitialDatabase();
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
  const prev = createInitialDatabase();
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
  const prev = createInitialDatabase();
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
  const prev = createInitialDatabase();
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
