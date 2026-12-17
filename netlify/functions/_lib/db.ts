import { Pool } from 'pg';

declare global {
  var _omrPgPool: Pool | undefined;
  var _omrSchemaPromise: Promise<void> | undefined;
}

function resolveDbEnv() {
  const rawHost = (process.env.DB_HOST ?? process.env.SQL_HOST ?? '').trim();
  let host = rawHost;
  let inferredPort: number | undefined;

  if (host && !host.startsWith('/') && !host.includes('[') && host.includes(':')) {
    const colonParts = host.split(':');
    if (colonParts.length === 2 && /^\d+$/.test(colonParts[1])) {
      host = colonParts[0];
      inferredPort = Number(colonParts[1]);
    }
  }

  const explicitPort = process.env.DB_PORT ?? process.env.SQL_PORT;
  const parsedPort = Number(explicitPort || inferredPort || '5432');
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5432;

  const user = (process.env.DB_USER ?? process.env.SQL_USER ?? '').trim();
  const password = process.env.DB_PASSWORD ?? process.env.SQL_PASSWORD ?? '';
  const database = (process.env.DB_NAME ?? process.env.SQL_DB_NAME ?? '').trim();

  return { host, port, user, password, database };
}

export function isPostgresConfigured(): boolean {
  const { host, user, database } = resolveDbEnv();
  return Boolean(host && user && database);
}

export function isDatabaseConnectivityError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { message?: unknown; code?: unknown; cause?: unknown };
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  const code = typeof e.code === 'string' ? e.code.toUpperCase() : '';

  const connectivityCodes = new Set([
    'ETIMEDOUT',
    'ECONNREFUSED',
    'ENOTFOUND',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EPIPE',
    'EAI_AGAIN',
    '57P01',
    '57P02',
    '57P03',
    '08000',
    '08001',
    '08003',
    '08006',
  ]);

  if (connectivityCodes.has(code)) return true;

  if (
    msg.includes('connection terminated') ||
    msg.includes('connection timeout') ||
    msg.includes('timeout expired') ||
    msg.includes('the database system is starting up') ||
    msg.includes('connect etimedout') ||
    msg.includes('connect econnrefused') ||
    msg.includes('getaddrinfo enotfound')
  ) {
    return true;
  }

  return e.cause ? isDatabaseConnectivityError(e.cause) : false;
}

export async function resetPool(): Promise<void> {
  const existing = globalThis._omrPgPool;
  globalThis._omrPgPool = undefined;
  globalThis._omrSchemaPromise = undefined;
  if (existing) {
    await existing.end().catch(() => undefined);
  }
}

export function getPool(): Pool {
  if (!isPostgresConfigured()) {
    throw new Error('DB_NOT_CONFIGURED');
  }

  if (!globalThis._omrPgPool) {
    const { host, port, user, password, database } = resolveDbEnv();
    const isUnixSocket = host.startsWith('/');
    const useSsl = process.env.DB_SSL !== 'false' && !isUnixSocket;
    const isServerless = Boolean(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);

    globalThis._omrPgPool = new Pool({
      host,
      port,
      user,
      password,
      database,
      max: isServerless ? 5 : 10,
      connectionTimeoutMillis: isServerless ? 5500 : 4500,
      idleTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: isServerless,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    });

    globalThis._omrPgPool.on('error', (err) => {
      console.warn('Idle PostgreSQL pool client notice:', err instanceof Error ? err.message : err);
    });
  }

  return globalThis._omrPgPool;
}

const INIT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS school_workspaces (
  scope_key TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  school_id TEXT,
  school_name TEXT NOT NULL,
  department_name TEXT NOT NULL DEFAULT '',
  school_address TEXT NOT NULL DEFAULT '',
  academic_year TEXT NOT NULL,
  semester TEXT NOT NULL,
  principal_name TEXT NOT NULL DEFAULT '',
  principal_nip TEXT NOT NULL DEFAULT '',
  default_kkm NUMERIC NOT NULL DEFAULT 75,
  default_omr_sensitivity NUMERIC NOT NULL DEFAULT 0.3,
  school_logo_data_url TEXT,
  appearance JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_members (
  school_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  full_name TEXT NOT NULL,
  added_by_uid TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (school_id, email)
);

CREATE TABLE IF NOT EXISTS teachers (
  id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  username TEXT NOT NULL,
  password TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL,
  full_name TEXT NOT NULL,
  nip TEXT NOT NULL DEFAULT '',
  google_email TEXT,
  subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  classes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, id)
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  nisn TEXT NOT NULL,
  name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  gender TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, id)
);

CREATE TABLE IF NOT EXISTS exams (
  id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL DEFAULT '',
  teacher_nip TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  target_classes JSONB NOT NULL DEFAULT '[]'::jsonb,
  exam_date TEXT NOT NULL DEFAULT '',
  kkm NUMERIC NOT NULL DEFAULT 75,
  question_count INTEGER NOT NULL,
  choice_count INTEGER NOT NULL,
  paper_size TEXT NOT NULL DEFAULT 'a4',
  package_mode TEXT NOT NULL DEFAULT 'single',
  scoring JSONB NOT NULL,
  answer_keys JSONB NOT NULL,
  bonus_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, id)
);

CREATE TABLE IF NOT EXISTS scan_results (
  id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  exam_id TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  nisn TEXT NOT NULL,
  student_id TEXT,
  student_name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  package_code TEXT NOT NULL DEFAULT 'A',
  answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_count INTEGER NOT NULL DEFAULT 0,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  blank_count INTEGER NOT NULL DEFAULT 0,
  double_count INTEGER NOT NULL DEFAULT 0,
  final_score NUMERIC NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  confidence NUMERIC NOT NULL DEFAULT 0,
  manually_corrected BOOLEAN NOT NULL DEFAULT FALSE,
  scanned_at TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, id)
);

CREATE TABLE IF NOT EXISTS sheet_links (
  id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  spreadsheet_id TEXT NOT NULL,
  spreadsheet_url TEXT,
  title TEXT NOT NULL,
  sheet_title TEXT,
  kind TEXT NOT NULL,
  exam_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, id)
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  description TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, id)
);

CREATE TABLE IF NOT EXISTS sync_deletions (
  id BIGSERIAL PRIMARY KEY,
  scope_key TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_auth_secrets (
  scope_key TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_teachers_scope_updated ON teachers (scope_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_students_scope_updated ON students (scope_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_exams_scope_updated ON exams (scope_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_scan_results_scope_updated ON scan_results (scope_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_sheet_links_scope_updated ON sheet_links (scope_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_activities_scope_updated ON activities (scope_key, updated_at);
CREATE INDEX IF NOT EXISTS idx_sync_deletions_scope_deleted ON sync_deletions (scope_key, deleted_at);
`;

export async function ensureSchema(pool: Pool): Promise<void> {
  if (!globalThis._omrSchemaPromise) {
    globalThis._omrSchemaPromise = pool
      .query(INIT_SCHEMA_SQL)
      .then(() => undefined)
      .catch((err) => {
        globalThis._omrSchemaPromise = undefined;
        throw err;
      });
  }
  await globalThis._omrSchemaPromise;
}
