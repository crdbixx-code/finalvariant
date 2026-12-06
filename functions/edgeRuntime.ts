import crypto from 'crypto';
import type { SafeUserAccount } from '../src/types/platform.ts';
import { store } from '../src/server/store.ts';
import { isAllowedAppOrigin } from '../src/server/security.ts';

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success: boolean }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface EdgeEnv {
  DB?: D1Database;
  APP_URL?: string;
  ALLOWED_ORIGIN?: string;
  SESSION_SECRET?: string;
  ADMIN_PASSCODE?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  USDT_TRC20_ADDRESS?: string;
  PLAYBEATTV_API_HOST?: string;
  PLAYBEATTV_STREAM_HOST?: string;
  PLAYBEATTV_ASSETS_HOST?: string;
  CLOUDFLARE_API_TOKEN?: string;
  R2_ENDPOINT?: string;
  MONGODB_URI?: string;
}

export interface EdgeContext {
  request: Request;
  env: EdgeEnv;
  params: Record<string, string | string[]>;
}

interface PlatformStateRow {
  key: string;
  value: string;
}

export interface OAuthExchangeEntry {
  user: SafeUserAccount;
  token: string;
  exp: number;
}

const memoryOAuthTickets = new Map<string, OAuthExchangeEntry>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

let schemaEnsured = false;

async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaEnsured) return;
  try {
    await db
      .prepare(
        'CREATE TABLE IF NOT EXISTS platform_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)'
      )
      .run();
    schemaEnsured = true;
  } catch {
    // Schema already exists or managed out-of-band
  }
}

export async function hydrateEdgeContext(env: EdgeEnv): Promise<{ sessionSecret: string }> {
  const envSecret = env.SESSION_SECRET?.trim();
  if (!env.DB) {
    return {
      sessionSecret: envSecret && envSecret.length >= 16 ? envSecret : 'fallback-edge-dev-secret-key',
    };
  }

  await ensureSchema(env.DB);

  const rowsResult = await env.DB.prepare(
    "SELECT key, value FROM platform_state WHERE key IN ('state', 'session_secret')"
  ).all<PlatformStateRow>();

  let stateJson: string | null = null;
  let storedSecret: string | null = null;

  for (const row of rowsResult.results || []) {
    if (row.key === 'state') stateJson = row.value;
    if (row.key === 'session_secret') storedSecret = row.value;
  }

  if (stateJson) {
    store.importStateSnapshot(stateJson);
  }

  if (envSecret && envSecret.length >= 16) {
    return { sessionSecret: envSecret };
  }

  if (storedSecret && storedSecret.length >= 16) {
    return { sessionSecret: storedSecret };
  }

  const generated = crypto.randomBytes(32).toString('hex');
  await env.DB.prepare(
    'INSERT INTO platform_state (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  )
    .bind('session_secret', generated, new Date().toISOString())
    .run();

  return { sessionSecret: generated };
}

export async function persistEdgeState(env: EdgeEnv): Promise<void> {
  if (!env.DB) return;
  await ensureSchema(env.DB);
  const snapshot = store.exportStateSnapshot();
  await env.DB.prepare(
    'INSERT INTO platform_state (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  )
    .bind('state', snapshot, new Date().toISOString())
    .run();
}

export async function saveOAuthTicket(
  env: EdgeEnv,
  ticket: string,
  entry: OAuthExchangeEntry
): Promise<void> {
  if (!env.DB) {
    memoryOAuthTickets.set(ticket, entry);
    return;
  }
  await ensureSchema(env.DB);
  const key = `oauth_ticket:${ticket}`;
  await env.DB.prepare(
    'INSERT INTO platform_state (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  )
    .bind(key, JSON.stringify(entry), new Date().toISOString())
    .run();
}

export async function consumeOAuthTicket(
  env: EdgeEnv,
  ticket: string
): Promise<OAuthExchangeEntry | null> {
  if (!env.DB) {
    const entry = memoryOAuthTickets.get(ticket) || null;
    memoryOAuthTickets.delete(ticket);
    return entry;
  }
  await ensureSchema(env.DB);
  const key = `oauth_ticket:${ticket}`;
  const row = await env.DB.prepare('SELECT value FROM platform_state WHERE key = ?1')
    .bind(key)
    .first<{ value: string }>();

  await env.DB.prepare('DELETE FROM platform_state WHERE key = ?1').bind(key).run();

  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as OAuthExchangeEntry;
  } catch {
    return null;
  }
}

export function getCorsHeaders(request: Request, env: EdgeEnv): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const allowedOrigin = env.ALLOWED_ORIGIN?.trim() || 'https://playbeatdigital.world';
  const appUrl = env.APP_URL?.trim() || 'https://playbeatdigital.world';

  const isTrusted =
    Boolean(origin) &&
    (isAllowedAppOrigin(origin) || origin === allowedOrigin || origin === appUrl);

  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  if (isTrusted) {
    headers['Access-Control-Allow-Origin'] = origin;
  }

  return headers;
}

export function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

export function checkEdgeRateLimit(
  request: Request,
  bucketSuffix: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  const key = `${ip}:${bucketSuffix}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key);

  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (bucket.count >= maxRequests) {
    return false;
  }

  bucket.count += 1;
  return true;
}

export function extractEdgeBearer(request: Request): string | null {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim();
}
