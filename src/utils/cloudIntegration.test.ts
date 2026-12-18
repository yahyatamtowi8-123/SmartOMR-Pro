import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { extractSpreadsheetId } from '../services/googleWorkspace.ts';
import { isDatabaseConnectivityError } from '../../netlify/functions/_lib/db.ts';

test('extractSpreadsheetId parses full Google Sheets URLs and raw IDs', () => {
  assert.equal(
    extractSpreadsheetId(
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0'
    ),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(
    extractSpreadsheetId('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'),
    '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  );
  assert.equal(extractSpreadsheetId('invalid-short'), null);
  assert.equal(extractSpreadsheetId(''), null);
});

test('firebase-blueprint.json and firestore.rules restrict Firestore strictly to sync_signals/global', () => {
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
  ) as { entities: Record<string, unknown>; firestore: Record<string, unknown> };

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  assert.deepEqual(Object.keys(blueprint.firestore), ['/sync_signals/global']);
  assert.ok(blueprint.entities.SyncSignal);

  assert.ok(rules.includes('allow read, write: if false;'));
  assert.ok(rules.includes('match /sync_signals/global'));
  assert.ok(rules.includes('function isValidSyncSignal(data)'));
  assert.ok(rules.includes('incoming().last_updated == request.time'));
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(!rules.includes('match /schools/'));
  assert.ok(!rules.includes('match /workspaces/'));
});

test('hybrid Netlify backend uses pg Pool with SSL and frontend uses relative Netlify endpoint', () => {
  const dbTs = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify/functions/_lib/db.ts'),
    'utf8'
  );
  const syncServiceTs = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify/functions/_lib/omrSyncService.ts'),
    'utf8'
  );
  const hybridClientTs = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/hybridSync.ts'),
    'utf8'
  );

  assert.ok(dbTs.includes("from 'pg'"));
  assert.ok(dbTs.includes('rejectUnauthorized: false'));
  assert.ok(dbTs.includes('DB_HOST'));
  assert.ok(dbTs.includes('DB_PORT'));
  assert.ok(dbTs.includes('DB_USER'));
  assert.ok(dbTs.includes('DB_PASSWORD'));
  assert.ok(dbTs.includes('DB_NAME'));
  assert.ok(dbTs.includes('CREATE TABLE IF NOT EXISTS school_workspaces'));
  assert.ok(dbTs.includes('updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()'));
  assert.ok(dbTs.includes('CREATE TABLE IF NOT EXISTS sync_deletions'));

  assert.ok(syncServiceTs.includes("searchParams.get('since')"));
  assert.ok(syncServiceTs.includes('verifyBearerToken'));

  assert.ok(hybridClientTs.includes("'/.netlify/functions/omr-sync'"));
  assert.ok(hybridClientTs.includes("'sync_signals', 'global'"));
  assert.ok(!hybridClientTs.includes("from 'pg'"));
});

test('Netlify auto-sync and camera permissions include race-safe timestamps, retry queue, and camera policy', () => {
  const syncServiceTs = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify/functions/_lib/omrSyncService.ts'),
    'utf8'
  );
  const hybridClientTs = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/hybridSync.ts'),
    'utf8'
  );
  const netlifyToml = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify.toml'),
    'utf8'
  );

  assert.ok(syncServiceTs.includes('clock_timestamp()'));
  assert.ok(syncServiceTs.includes('upsertStudentsBatch'));
  assert.ok(syncServiceTs.includes('DB_UNAVAILABLE'));
  assert.ok(hybridClientTs.includes('flushPendingHybridMutations'));
  assert.ok(hybridClientTs.includes("cache: 'no-store'"));
  assert.ok(hybridClientTs.includes('unavailable: true'));
  assert.ok(netlifyToml.includes('Permissions-Policy = "camera=(self), microphone=()"'));
});

test('isDatabaseConnectivityError detects pg timeout and unexpected termination causes', () => {
  const innerCause = new Error('Connection terminated unexpectedly');
  const outerTimeout = new Error('Connection terminated due to connection timeout', {
    cause: innerCause,
  });
  const econnrefused = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
  const validationErr = new Error('Parameter since harus valid');

  assert.equal(isDatabaseConnectivityError(outerTimeout), true);
  assert.equal(isDatabaseConnectivityError(innerCause), true);
  assert.equal(isDatabaseConnectivityError(econnrefused), true);
  assert.equal(isDatabaseConnectivityError(validationErr), false);
});

test('automatic sync supports username/password school auth and public appearance across AI Studio and Netlify', () => {
  const dbTs = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify/functions/_lib/db.ts'),
    'utf8'
  );
  const syncServiceTs = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify/functions/_lib/omrSyncService.ts'),
    'utf8'
  );
  const hybridClientTs = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/hybridSync.ts'),
    'utf8'
  );

  assert.ok(dbTs.includes('CREATE TABLE IF NOT EXISTS school_auth_secrets'));
  assert.ok(syncServiceTs.includes("parsedUrl.searchParams.get('mode') === 'public'"));
  assert.ok(syncServiceTs.includes("payload.action === 'login'"));
  assert.ok(syncServiceTs.includes("action === 'bootstrap_workspace'"));
  assert.ok(syncServiceTs.includes("action === 'push_unpushed'"));
  assert.ok(syncServiceTs.includes("authHeader.startsWith('School ')"));

  assert.ok(hybridClientTs.includes('fetchPublicSchoolAppearance'));
  assert.ok(hybridClientTs.includes('loginWithSchoolCredentials'));
  assert.ok(hybridClientTs.includes('pushUnpushedToHybridCloud'));
  assert.ok(hybridClientTs.includes('School ${authInput.token}'));
});

test('omrSyncService uses clock_timestamp for sync_deletions and upserts with warm pool retry', () => {
  const syncServiceTs = fs.readFileSync(
    path.resolve(process.cwd(), 'netlify/functions/_lib/omrSyncService.ts'),
    'utf8'
  );

  assert.ok(syncServiceTs.includes('allowPoolRetry = true'));
  assert.ok(syncServiceTs.includes('if (allowPoolRetry && (hadExistingPool || Date.now() - startedAtMs < 2500))'));
  assert.ok(
    syncServiceTs.includes(
      "INSERT INTO sync_deletions (scope_key, entity_type, entity_id, deleted_at) VALUES ($1, $2, $3, clock_timestamp())"
    )
  );
  assert.ok(!syncServiceTs.includes('updated_at = NOW()'));
});

test('toHybridAuth keeps school token primary when Google is also connected and queues unauthenticated edits', async () => {
  const storageMap = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window: unknown }).window = {
    localStorage: {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => storageMap.set(key, val),
      removeItem: (key: string) => storageMap.delete(key),
    },
  };

  try {
    const {
      toHybridAuth,
      mutateHybridAndSignal,
      getPendingHybridMutationCount,
      clearPendingHybridMutations,
    } = await import('../services/hybridSync.ts');

    const fakeFirebaseUser = { uid: 'fb-1', email: 'personal@gmail.com' } as never;
    const fakeSession = {
      userId: 'usr-admin-1',
      username: 'admin',
      role: 'admin' as const,
      fullName: 'Administrator',
      nip: '',
      loggedInAt: '2026-12-17T00:00:00.000Z',
    };

    const resolved = toHybridAuth(fakeFirebaseUser, fakeSession, 'header.sig');
    assert.equal(resolved?.kind, 'school');

    clearPendingHybridMutations();
    assert.equal(getPendingHybridMutationCount(), 0);

    const queuedRes = await mutateHybridAndSignal(
      null,
      'POST',
      { action: 'upsert_student', student: { id: 'std-1' } },
      { queueIfUnauthenticated: true }
    );
    assert.equal(queuedRes.synced, false);
    assert.equal(getPendingHybridMutationCount(), 1);

    clearPendingHybridMutations();
    assert.equal(getPendingHybridMutationCount(), 0);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});


