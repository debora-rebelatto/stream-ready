import http from 'http';
import type { AddressInfo } from 'net';

// Ensure integration tests run strictly in local memory mode without touching Supabase
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.SUPABASE_KEY;
process.env.VERCEL = '1'; // prevent background timer interval in server.js
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'integration-test-session-secret-32chars!';
process.env.RELEASE_SLOT = 'green';
process.env.RELEASE_VERSION = 'v1.0.0-int';
process.env.CANARY_PERCENT = '50';

const app = require('../../server');
const db = require('../../lib/db');
const cinemeta = require('../../lib/cinemeta');
const qualityChecker = require('../../lib/qualityChecker');
const stremioAuth = require('../../lib/stremioAuth');
const { createSessionToken } = require('../../lib/session');
const { createAddonToken } = require('../../lib/userData');

interface HttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
  json: any;
}

function request(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: { headers?: Record<string, string>; body?: unknown } = {}
): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(`${baseUrl}${urlPath}`);
    const payload = options.body !== undefined ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(payload)) } : {}),
      ...(options.headers || {}),
    };

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json: any;
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            text,
            json,
          });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('HTTP Integration Suite (Real Express Server)', () => {
  let server: http.Server;
  let baseUrl: string;
  let testUserId: string;
  let testAuthKey: string;
  let sessionCookie: string;

  beforeAll(async () => {
    jest.spyOn(db, 'isSupabaseConfigured').mockReturnValue(false);
    await db.ensureLoaded();

    server = await new Promise<http.Server>((resolve) => {
      const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Provision an isolated test user in memory
    testAuthKey = `int_auth_key_${Date.now()}`;
    const email = `integration_${Date.now()}@example.com`;
    const user = await db.resolveUser(testAuthKey, () => ({ email }));
    testUserId = user.id;
    const sessionToken = createSessionToken(testUserId);
    sessionCookie = `sw_session=${sessionToken}`;
  });

  afterAll(async () => {
    if (testUserId) {
      await db.deleteUser(testUserId).catch(() => {});
    }
    jest.restoreAllMocks();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    jest.spyOn(cinemeta, 'getMeta').mockResolvedValue({
      id: 'tt0133093',
      name: 'The Matrix',
      year: '1999',
      poster: 'https://example.com/matrix.jpg',
      imdbRating: '8.7',
      genres: ['Action', 'Sci-Fi'],
    });
    jest.spyOn(qualityChecker, 'checkMovieQuality').mockResolvedValue({
      has1080pPlus: true,
      has720pPlus: true,
      isReady: true,
      isCamOnly: false,
      bestQuality: '4K UHD',
      bestAudio: 'Dolby Atmos',
      streamCount: 42,
      goodStreams: [{ quality: '4K UHD', title: 'The.Matrix.1999.2160p.WEB-DL.Atmos' }],
    });
    jest.spyOn(stremioAuth, 'getAccountWatchlist').mockResolvedValue([]);
    jest.spyOn(stremioAuth, 'saveAccountWatchlist').mockResolvedValue({ success: true });
    jest.spyOn(stremioAuth, 'installAddonToAccount').mockResolvedValue({ success: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(db, 'isSupabaseConfigured').mockReturnValue(false);
  });

  describe('Health, Blue-Green & Canary Distribution Headers', () => {
    it('GET /health returns 200 with release metadata and Blue-Green/Canary headers', async () => {
      const res = await request(baseUrl, 'GET', '/health');
      expect(res.status).toBe(200);
      expect(res.json.status).toBe('ok');
      expect(typeof res.json.uptime).toBe('number');
      expect(typeof res.json.timestamp).toBe('string');
      expect(res.json.release).toMatchObject({
        slot: 'green',
        version: 'v1.0.0-int',
        canaryPercent: 50,
      });
      expect(res.headers['x-release-slot']).toBe('green');
      expect(res.headers['x-release-version']).toBe('v1.0.0-int');
      expect(['canary', 'stable']).toContain(res.headers['x-canary-cohort']);

      // Sticky canary cookie is set on first uncookied request when 0 < CANARY_PERCENT < 100
      const setCookies = Array.isArray(res.headers['set-cookie'])
        ? res.headers['set-cookie']
        : [res.headers['set-cookie'] || ''];
      expect(setCookies.some((c) => c.startsWith('sw_canary='))).toBe(true);
    });

    it('honors sticky sw_canary cookie and explicit X-Canary-Override header', async () => {
      const stickyCanary = await request(baseUrl, 'GET', '/health', {
        headers: { Cookie: 'sw_canary=1' },
      });
      expect(stickyCanary.headers['x-canary-cohort']).toBe('canary');

      const stickyStable = await request(baseUrl, 'GET', '/health', {
        headers: { Cookie: 'sw_canary=0' },
      });
      expect(stickyStable.headers['x-canary-cohort']).toBe('stable');

      const forcedCanary = await request(baseUrl, 'GET', '/health', {
        headers: { Cookie: 'sw_canary=0', 'X-Canary-Override': 'canary' },
      });
      expect(forcedCanary.headers['x-canary-cohort']).toBe('canary');
    });
  });

  describe('CORS, CSRF & Fail-Closed Security Boundaries', () => {
    it('allows wildcard CORS on public Stremio addon routes', async () => {
      const res = await request(baseUrl, 'GET', '/manifest.json', {
        headers: { Origin: 'https://web.stremio.com' },
      });
      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe('*');
    });

    it('blocks cross-origin mutating requests to /api/* with 403 CSRF protection', async () => {
      const res = await request(baseUrl, 'POST', '/api/settings', {
        headers: {
          Origin: 'https://malicious-site.example.com',
          Cookie: sessionCookie,
        },
        body: { minQuality: '720p' },
      });
      expect(res.status).toBe(403);
      expect(res.json.error).toMatch(/Forbidden/i);
    });

    it('fails closed on admin analytics endpoint without admin credentials', async () => {
      const res = await request(baseUrl, 'GET', '/api/events/stats', {
        headers: { Cookie: sessionCookie },
      });
      expect([401, 403]).toContain(res.status);
    });
  });

  describe('Stremio Addon Protocol over HTTP', () => {
    it('serves configurationRequired=true manifest for unauthenticated requests and guide card for catalog', async () => {
      const manifestRes = await request(baseUrl, 'GET', '/manifest.json');
      expect(manifestRes.status).toBe(200);
      expect(manifestRes.json.idPrefixes).toEqual(expect.arrayContaining(['tt', 'guide_']));
      expect(manifestRes.json.behaviorHints?.configurationRequired).toBe(true);

      const catalogRes = await request(baseUrl, 'GET', '/catalog/movie/watchlist_ready.json');
      expect(catalogRes.status).toBe(200);
      expect(Array.isArray(catalogRes.json.metas)).toBe(true);
      expect(catalogRes.json.metas[0]?.id).toMatch(/^guide_/);
    });

    it('serves personalized manifest with configurationRequired=false for opaque st1. addon token', async () => {
      const addonToken = createAddonToken(testUserId);
      expect(addonToken.startsWith('st1.')).toBe(true);

      const res = await request(baseUrl, 'GET', `/${addonToken}/manifest.json`);
      expect(res.status).toBe(200);
      expect(res.json.behaviorHints?.configurationRequired).toBe(false);
    });
  });

  describe('Authenticated Session, Watchlist CRUD & Custom Lists Flow', () => {
    it('resolves session via HttpOnly sw_session cookie on /api/auth/me', async () => {
      const res = await request(baseUrl, 'GET', '/api/auth/me', {
        headers: { Cookie: sessionCookie },
      });
      expect(res.status).toBe(200);
      expect(res.json.loggedIn).toBe(true);
      expect(res.json.user?.id).toBe(testUserId);
    });

    it('performs full Watchlist CRUD + Export + Custom List lifecycle over HTTP', async () => {
      // 1. Add movie
      const addRes = await request(baseUrl, 'POST', '/api/items', {
        headers: { Cookie: sessionCookie },
        body: { id: 'tt0133093', type: 'movie' },
      });
      expect(addRes.status).toBe(200);
      expect(addRes.json.item?.id).toBe('tt0133093');

      // 2. List items
      const listRes = await request(baseUrl, 'GET', '/api/items', {
        headers: { Cookie: sessionCookie },
      });
      expect(listRes.status).toBe(200);
      expect(listRes.json.items.some((m: any) => m.id === 'tt0133093')).toBe(true);

      // 3. Export backup
      const exportRes = await request(baseUrl, 'GET', '/api/export', {
        headers: { Cookie: sessionCookie },
      });
      expect(exportRes.status).toBe(200);
      expect(exportRes.headers['content-disposition']).toContain('stremio-watchlist.json');
      expect(Array.isArray(exportRes.json)).toBe(true);
      expect(exportRes.json.some((m: any) => m.id === 'tt0133093')).toBe(true);

      // 4. Create custom list
      const createListRes = await request(baseUrl, 'POST', '/api/lists', {
        headers: { Cookie: sessionCookie },
        body: { name: 'Sci-Fi Classics', icon: 'sparkles' },
      });
      expect(createListRes.status).toBe(200);
      const listId = createListRes.json.list?.id || createListRes.json.id;
      expect(listId).toBeTruthy();

      // 5. Delete custom list
      const delListRes = await request(baseUrl, 'DELETE', `/api/lists/${listId}`, {
        headers: { Cookie: sessionCookie },
      });
      expect(delListRes.status).toBe(200);

      // 6. Remove movie
      const delItemRes = await request(baseUrl, 'DELETE', '/api/items/tt0133093', {
        headers: { Cookie: sessionCookie },
      });
      expect(delItemRes.status).toBe(200);

      // 7. Verify logout clears session cookie
      const logoutRes = await request(baseUrl, 'POST', '/api/auth/logout', {
        headers: { Cookie: sessionCookie },
      });
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.json.success).toBe(true);
    });
  });
});
