import pg from 'pg';

/* ==========================================
   Neon Postgres (Lakebase) — live production persistence
   DATABASE_URL: Neon POOLED connection string (app traffic, pgbouncer)
   DATABASE_URL_UNPOOLED: direct endpoint, used by migrations (db:migrate)
   ========================================== */

export const PLATFORM_STATE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS pb_platform_state (
  id         TEXT PRIMARY KEY,
  data       JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export const dbState: { mode: 'none' | 'postgres'; connected: boolean; lastError?: string } = {
  mode: 'none',
  connected: false,
};

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

let pool: pg.Pool | null = null;

/** Neon and other cloud Postgres endpoints require TLS; local dev servers do not. */
function resolveSsl(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  try {
    const u = new URL(connectionString);
    const mode = (u.searchParams.get('sslmode') || '').toLowerCase();
    if (mode === 'disable') return false;
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1') return false;
  } catch {
    // Unparseable URL — fall through to secure default
  }
  return { rejectUnauthorized: false };
}

function getPool(): pg.Pool | null {
  if (!databaseConfigured()) return null;
  if (!pool) {
    const connectionString = process.env.DATABASE_URL!.trim();
    pool = new pg.Pool({
      connectionString,
      ssl: resolveSsl(connectionString),
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on('error', (err) => console.error('[postgres] pool error:', err.message));
  }
  return pool;
}

export function markDbConnected(): void {
  dbState.connected = true;
  dbState.mode = 'postgres';
  dbState.lastError = undefined;
}

export async function ensureDbSchema(): Promise<void> {
  const p = getPool();
  if (!p) throw new Error('DATABASE_URL is not configured');
  await p.query(PLATFORM_STATE_SCHEMA_SQL);
}

/** Load the persisted platform state snapshot (null when fresh/empty). */
export async function loadDbState(): Promise<string | null> {
  const p = getPool();
  if (!p) throw new Error('DATABASE_URL is not configured');
  const res = await p.query<{ data: string }>("SELECT data::text AS data FROM pb_platform_state WHERE id = 'singleton'");
  return res.rows[0]?.data ?? null;
}

/* Debounced write-through: mutations call persistState() on every change, so
   the DB save is coalesced into one UPDATE per quiet 1.5s window. */
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSnapshot: (() => string) | null = null;

export function schedulePgStateSave(getSnapshot: () => string): void {
  pendingSnapshot = getSnapshot;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const snapshot = pendingSnapshot?.() ?? '';
    pendingSnapshot = null;
    if (!snapshot) return;
    const p = getPool();
    if (!p) return;
    p.query(
      `INSERT INTO pb_platform_state (id, data, updated_at) VALUES ('singleton', $1::jsonb, now())
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [snapshot]
    )
      .then(() => markDbConnected())
      .catch((err) => {
        dbState.connected = false;
        dbState.lastError = err instanceof Error ? err.message : String(err);
        console.error('[postgres] state save failed:', dbState.lastError);
      });
  }, 1500);
  saveTimer.unref?.();
}

/** Cheap liveness probe for the dashboard API Services card. */
export async function probeDatabase(): Promise<{
  configured: boolean;
  connected: boolean;
  engine: string;
  latencyMs?: number;
  error?: string;
}> {
  const configured = databaseConfigured();
  if (!configured) {
    return { configured: false, connected: false, engine: 'Neon Postgres' };
  }
  const p = getPool()!;
  const started = Date.now();
  try {
    await p.query('SELECT 1');
    return { configured: true, connected: true, engine: 'Neon Postgres', latencyMs: Date.now() - started };
  } catch (err) {
    return { configured: true, connected: false, engine: 'Neon Postgres', error: err instanceof Error ? err.message : String(err) };
  }
}
