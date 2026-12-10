import crypto from 'crypto';
import zlib from 'zlib';
import type { UserDataDecoded, UserDataDecodedItem } from '../types';

export const DEFAULT_LEGACY_ADDON_CUTOFF_ISO = '2026-12-24T23:59:59Z';
const ADDON_TOKEN_PREFIX = 'st1.';

function getAddonSigningSecret(): Buffer {
  const seed =
    process.env.ADDON_TOKEN_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    'stremio-watchlist-addon-token-dev-seed';
  return crypto.createHash('sha256').update(seed).digest();
}

/**
 * Generates an opaque, HMAC-SHA256 signed Stremio addon URL token embedding only the userId.
 * Never embeds the user's Stremio authKey in manifest or catalog URLs.
 */
export function createAddonToken(userId: string): string {
  if (!userId || typeof userId !== 'string') return '';
  const uidB64 = Buffer.from(userId.trim(), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAddonSigningSecret())
    .update(`st1:${uidB64}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url');
  return `${ADDON_TOKEN_PREFIX}${uidB64}.${sig}`;
}

/**
 * Verifies an opaque st1.<uid>.<sig> Stremio addon URL token in constant time.
 */
export function verifyAddonToken(
  token: string | null | undefined
): { valid: boolean; userId: string | null } {
  if (!token || typeof token !== 'string' || !token.startsWith(ADDON_TOKEN_PREFIX)) {
    return { valid: false, userId: null };
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'st1' || !parts[1] || !parts[2]) {
    return { valid: false, userId: null };
  }

  const [, uidB64, sigB64] = parts;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getAddonSigningSecret())
      .update(`st1:${uidB64}`)
      .digest()
      .subarray(0, 16);
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (
      providedSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(providedSig, expectedSig)
    ) {
      return { valid: false, userId: null };
    }
    const userId = Buffer.from(uidB64, 'base64url').toString('utf8').trim();
    if (!userId) {
      return { valid: false, userId: null };
    }
    return { valid: true, userId };
  } catch {
    return { valid: false, userId: null };
  }
}

/**
 * Checks whether legacy z_... addon tokens are still permitted during the 14-day migration window.
 * Automatically returns false once LEGACY_ADDON_TOKENS_CUTOFF_AT (default 2026-12-24T23:59:59Z) passes.
 */
export function isLegacyAddonTokenAllowed(nowMs = Date.now()): boolean {
  const flag = String(process.env.ALLOW_LEGACY_ADDON_TOKENS ?? 'true')
    .trim()
    .toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'no') {
    return false;
  }

  const cutoffRaw = String(
    process.env.LEGACY_ADDON_TOKENS_CUTOFF_AT || DEFAULT_LEGACY_ADDON_CUTOFF_ISO
  ).trim();
  if (cutoffRaw.toLowerCase() === 'none' || cutoffRaw.toLowerCase() === 'off') {
    return true;
  }

  const cutoffMs = Date.parse(cutoffRaw);
  if (Number.isNaN(cutoffMs)) {
    return false;
  }
  return nowMs <= cutoffMs;
}

/**
 * Codifica de forma ultracompacta o authKey e os filmes na URL (formato legado)
 */
export function encodeUserData(authKey: string, itemsOrIds: any[] = []): string {
  try {
    let compactItems: any[] = [];
    if (Array.isArray(itemsOrIds)) {
      compactItems = itemsOrIds
        .map((item) => {
          if (!item) return null;
          if (typeof item === 'string') return { i: item, r: 0 };
          return {
            i: item.id,
            n: item.name || '',
            p: item.poster || '',
            y: item.year || '',
            q: item.bestQuality || 'Pending',
            r: item.has1080pPlus ? 1 : 0,
          };
        })
        .filter(Boolean);
    }
    const payload = {
      k: authKey || '',
      v: compactItems,
    };
    const jsonStr = JSON.stringify(payload);
    const compressed = zlib.deflateRawSync(Buffer.from(jsonStr, 'utf-8'));
    return 'z_' + compressed.toString('base64url');
  } catch (err) {
    const payload = {
      authKey: authKey || '',
      ids: Array.isArray(itemsOrIds)
        ? itemsOrIds.map((i) => (typeof i === 'string' ? i : i?.id)).filter(Boolean)
        : [],
    };
    return Buffer.from(JSON.stringify(payload)).toString('base64url');
  }
}

/**
 * Decodifica o parâmetro da URL restaurando os filmes e status (formato legado)
 */
export function decodeUserData(param: string): UserDataDecoded {
  if (!param) return { authKey: '', items: [], ids: [] };
  try {
    if (param.startsWith('z_')) {
      const raw = Buffer.from(param.slice(2), 'base64url');
      const decompressed = zlib.inflateRawSync(raw).toString('utf-8');
      const parsed = JSON.parse(decompressed);
      const items: UserDataDecodedItem[] = (parsed.v || []).map((v: any) => ({
        id: v.i,
        name: v.n || v.i,
        poster: v.p || '',
        year: v.y || '',
        bestQuality: v.q || 'Pending',
        has1080pPlus: v.r === 1,
        streamCount: 0,
        type: 'movie',
      }));
      return {
        authKey: parsed.k || '',
        items,
        ids: items.map((i) => i.id),
      };
    }
    const raw = Buffer.from(param, 'base64url').toString('utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const items: UserDataDecodedItem[] = (parsed.items || parsed.v || []).map((item: any) => ({
        id: item.id || item.i,
        name: item.name || item.n || item.id,
        poster: item.poster || item.p || '',
        year: item.year || item.y || '',
        bestQuality: item.bestQuality || item.q || 'Pending',
        has1080pPlus: !!(item.has1080pPlus || item.r),
        streamCount: item.streamCount || item.s || 0,
        type: 'movie',
      }));
      const ids: string[] = Array.isArray(parsed.ids) ? parsed.ids : items.map((i) => i.id);
      return {
        authKey: parsed.authKey || parsed.k || '',
        items,
        ids,
      };
    }
  } catch (err) {
    console.warn('[UserData] Failed to decode user data param, using raw fallback:', err);
  }
  return { authKey: param, items: [], ids: [] };
}

export const userDataService = {
  DEFAULT_LEGACY_ADDON_CUTOFF_ISO,
  createAddonToken,
  verifyAddonToken,
  isLegacyAddonTokenAllowed,
  encodeUserData,
  decodeUserData,
};

export default userDataService;
