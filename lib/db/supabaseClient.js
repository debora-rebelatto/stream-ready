const fs = require('fs');
const path = require('path');

// Auto-load local .env file (skipped during Jest test runs)
const IS_TEST_ENV = process.env.NODE_ENV === 'test' || Boolean(process.env.JEST_WORKER_ID);
const ENV_FILE = path.join(__dirname, '..', '..', '.env');

if (!IS_TEST_ENV && fs.existsSync(ENV_FILE)) {
  try {
    const envLines = fs.readFileSync(ENV_FILE, 'utf-8').split(/\r?\n/);
    for (const line of envLines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed
          .slice(eqIdx + 1)
          .trim()
          .replace(/^['"]|['"]$/g, '');
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  } catch (err) {
    console.warn('[DB] Failed to load local .env:', err.message);
  }
}

/**
 * Inspects a Supabase API key (JWT or sb_secret_/sb_publishable_) without exposing its value.
 */
function getSupabaseKeyRole(rawKey) {
  const key = String(rawKey || '').trim();
  if (!key) return 'none';
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload && typeof payload.role === 'string') {
        return payload.role;
      }
    } catch {
      return 'unknown';
    }
  }
  return 'unknown';
}

function isAnonOrPublishableKey(rawKey) {
  const role = getSupabaseKeyRole(rawKey);
  return role === 'anon' || role === 'publishable';
}

// Supabase configuration from environment variables (backend MUST use service_role, never anon)
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const RAW_SERVICE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_KEY ||
  ''
).trim();
const SUPABASE_KEY = isAnonOrPublishableKey(RAW_SERVICE_KEY) ? '' : RAW_SERVICE_KEY;

if (!IS_TEST_ENV && SUPABASE_URL && RAW_SERVICE_KEY && isAnonOrPublishableKey(RAW_SERVICE_KEY)) {
  console.error(
    '[Supabase] SECURITY ERROR: Backend configured with an anon/publishable key. ' +
      'Set SUPABASE_SERVICE_ROLE_KEY (service_role) so server-side reads bypass RLS safely.'
  );
}

const DB_CACHE_TTL_MS = parseInt(process.env.DB_CACHE_TTL_MS || '900000', 10);

function isSupabaseConfigured() {
  if (IS_TEST_ENV) return false;
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function getSupabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

/**
 * Fetches all paginated rows from a filtered Supabase PostgREST table path.
 */
async function fetchAllSupabaseRows(tablePath) {
  const pageSize = 1000;
  let offset = 0;
  const allRows = [];
  while (true) {
    const sep = tablePath.includes('?') ? '&' : '?';
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${tablePath}${sep}limit=${pageSize}&offset=${offset}`,
      {
        headers: getSupabaseHeaders(),
      }
    );
    if (!res.ok) {
      if (offset === 0) return null;
      break;
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    allRows.push(...rows);
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return allRows;
}

/**
 * Executes a server-only Postgres RPC function via PostgREST /rest/v1/rpc/<fnName>.
 */
async function callSupabaseRpc(fnName, params = {}, timeoutMs = 15000) {
  if (!isSupabaseConfigured() || !fnName) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (timer && typeof timer.unref === 'function') {
    timer.unref();
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${encodeURIComponent(fnName)}`, {
      method: 'POST',
      headers: getSupabaseHeaders(),
      body: JSON.stringify(params || {}),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[Supabase RPC:${fnName}] Status ${res.status}: ${errText}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[Supabase RPC:${fnName}] Request failed:`, err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  IS_TEST_ENV,
  SUPABASE_URL,
  SUPABASE_KEY,
  DB_CACHE_TTL_MS,
  getSupabaseKeyRole,
  isAnonOrPublishableKey,
  isSupabaseConfigured,
  getSupabaseHeaders,
  fetchAllSupabaseRows,
  callSupabaseRpc,
};
