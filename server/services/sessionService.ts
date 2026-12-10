import crypto from 'crypto';

export const SESSION_COOKIE_NAME = 'sw_session';
export const ADMIN_COOKIE_NAME = 'sw_admin';

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const ADMIN_SESSION_TTL_SECONDS = 4 * 60 * 60; // 4 hours

export interface VerifiedSessionToken {
  valid: boolean;
  userId: string | null;
  reason?: string;
}

function getSessionSecret(): Buffer {
  const seed =
    process.env.SESSION_SECRET ||
    process.env.ADMIN_SECRET_KEY ||
    process.env.ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    'stremio-watchlist-session-dev-seed';
  return crypto.createHash('sha256').update(seed).digest();
}

function base64UrlEncodeJson(obj: Record<string, any>): string {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signJwt(payload: Record<string, any>, ttlSeconds: number): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncodeJson({ alg: 'HS256', typ: 'JWT' });
  const bodyB64 = base64UrlEncodeJson({
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  });
  const signingInput = `${headerB64}.${bodyB64}`;
  const sigB64 = crypto
    .createHmac('sha256', getSessionSecret())
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${sigB64}`;
}

function verifyJwt(token: string | null | undefined, expectedType: 'session' | 'admin'): VerifiedSessionToken {
  if (!token || typeof token !== 'string') {
    return { valid: false, userId: null, reason: 'missing_token' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return { valid: false, userId: null, reason: 'malformed_token' };
  }

  const [headerB64, bodyB64, sigB64] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    if (header?.alg !== 'HS256' || header?.typ !== 'JWT') {
      return { valid: false, userId: null, reason: 'invalid_header' };
    }

    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`${headerB64}.${bodyB64}`)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (
      providedSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(providedSig, expectedSig)
    ) {
      return { valid: false, userId: null, reason: 'invalid_signature' };
    }

    const payload = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
    if (payload?.type !== expectedType || !payload?.sub || typeof payload.sub !== 'string') {
      return { valid: false, userId: null, reason: 'invalid_claims' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(payload.exp) || payload.exp <= nowSec) {
      return { valid: false, userId: null, reason: 'expired_token' };
    }

    return { valid: true, userId: payload.sub };
  } catch {
    return { valid: false, userId: null, reason: 'parse_error' };
  }
}

export function createSessionToken(userId: string, ttlSeconds = SESSION_TTL_SECONDS): string {
  return signJwt({ sub: String(userId), type: 'session' }, ttlSeconds);
}

export function verifySessionToken(token: string | null | undefined): VerifiedSessionToken {
  return verifyJwt(token, 'session');
}

export function createAdminSessionToken(
  userId: string,
  ttlSeconds = ADMIN_SESSION_TTL_SECONDS
): string {
  return signJwt({ sub: String(userId), type: 'admin' }, ttlSeconds);
}

export function verifyAdminSessionToken(token: string | null | undefined): VerifiedSessionToken {
  return verifyJwt(token, 'admin');
}

export function verifyAdminPassphrase(candidate: string | null | undefined): boolean {
  const configured = (process.env.ADMIN_SECRET_KEY || '').trim();
  if (!configured || !candidate || typeof candidate !== 'string') return false;
  return safeTimingEqualStrings(candidate.trim(), configured);
}

function decodeBase32(input: string): Buffer | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = input.toUpperCase().replace(/[\s=-]+/g, '');
  if (!cleaned) return null;

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpAtCounter(secretBuf: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binCode % 1_000_000).padStart(6, '0');
}

/**
 * Verifies an RFC 6238 6-digit TOTP code against a base32 secret (+/-1 30s time step).
 */
export function verifyTotpCode(
  secretBase32: string | null | undefined,
  code: string | null | undefined,
  windowSteps = 1,
  nowMs = Date.now()
): boolean {
  if (!secretBase32 || !code) return false;
  const cleanCode = String(code).replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return false;

  const secretBuf = decodeBase32(String(secretBase32));
  if (!secretBuf || secretBuf.length === 0) return false;

  const currentCounter = Math.floor(nowMs / 1000 / 30);
  let matched = false;
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = generateTotpAtCounter(secretBuf, currentCounter + delta);
    if (safeTimingEqualStrings(cleanCode, expected)) {
      matched = true;
    }
  }
  return matched;
}

export function parseCookies(cookieHeader: string | undefined | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;

  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawVal);
    } catch {
      cookies[name] = rawVal;
    }
  }
  return cookies;
}

export function isHttpsRequest(req: any): boolean {
  if (!req) return false;
  if (req.secure) return true;
  if (req.protocol === 'https') return true;
  const forwarded = typeof req.get === 'function' ? req.get('x-forwarded-proto') : req.headers?.['x-forwarded-proto'];
  if (typeof forwarded === 'string') {
    const first = forwarded.split(',')[0].trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

function buildCookieString(
  name: string,
  value: string,
  options: { maxAgeSeconds: number; secure: boolean }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
  ];
  if (options.maxAgeSeconds === 0) {
    parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function appendSetCookieHeader(res: any, cookieStr: string): void {
  if (!res || typeof res.setHeader !== 'function') return;
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined;
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function setSessionCookie(res: any, req: any, token: string): void {
  const str = buildCookieString(SESSION_COOKIE_NAME, token, {
    maxAgeSeconds: SESSION_TTL_SECONDS,
    secure: isHttpsRequest(req),
  });
  appendSetCookieHeader(res, str);
}

export function clearSessionCookie(res: any, req: any): void {
  const str = buildCookieString(SESSION_COOKIE_NAME, '', {
    maxAgeSeconds: 0,
    secure: isHttpsRequest(req),
  });
  appendSetCookieHeader(res, str);
}

export function setAdminCookie(res: any, req: any, token: string): void {
  const str = buildCookieString(ADMIN_COOKIE_NAME, token, {
    maxAgeSeconds: ADMIN_SESSION_TTL_SECONDS,
    secure: isHttpsRequest(req),
  });
  appendSetCookieHeader(res, str);
}

export function clearAdminCookie(res: any, req: any): void {
  const str = buildCookieString(ADMIN_COOKIE_NAME, '', {
    maxAgeSeconds: 0,
    secure: isHttpsRequest(req),
  });
  appendSetCookieHeader(res, str);
}

export const sessionService = {
  SESSION_COOKIE_NAME,
  ADMIN_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  ADMIN_SESSION_TTL_SECONDS,
  createSessionToken,
  verifySessionToken,
  createAdminSessionToken,
  verifyAdminSessionToken,
  verifyAdminPassphrase,
  verifyTotpCode,
  parseCookies,
  isHttpsRequest,
  setSessionCookie,
  clearSessionCookie,
  setAdminCookie,
  clearAdminCookie,
};

export default sessionService;
