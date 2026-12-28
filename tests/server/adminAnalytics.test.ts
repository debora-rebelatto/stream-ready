const crypto = require('crypto');
const { adminRepository } = require('../../server/repositories/adminRepository');
const { registerAdminRoutes } = require('../../server/controllers/adminController');
const { createSessionToken, createAdminSessionToken } = require('../../lib/session');
const { clearAllRateLimits } = require('../../server/utils/rateLimiter');
const {
  calculatePercentage,
  calculateActiveUsers,
  calculateDailySignups,
  calculateDailyMoviesAdded,
  calculateUserPreferenceMetrics,
  calculateWatchlistItemMetrics,
  calculateEventFunnelMetrics,
  calculateAddonUsageMetrics,
  calculateTopUnreleasedMovies,
  formatPollMetrics,
  formatRecentEvents,
} = require('../../lib/adminAnalytics');
const db = require('../../lib/db');

function generateTestTotp(base32Secret, nowMs = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = base32Secret.toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of cleaned) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const counter = Math.floor(nowMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', Buffer.from(bytes)).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

describe('Admin Analytics & Access Control', () => {
  jest.setTimeout(15000);
  let routeHandler;
  let statusHandler;
  let verifyHandler;
  let lockHandler;
  const savedEnv = { ...process.env };

  beforeEach(() => {
    clearAllRateLimits();
    const app = {
      get: jest.fn((path, handler) => {
        if (path === '/api/admin/analytics') routeHandler = handler;
        if (path === '/api/admin/status') statusHandler = handler;
      }),
      post: jest.fn((path, handler) => {
        if (path === '/api/admin/verify') verifyHandler = handler;
        if (path === '/api/admin/lock') lockHandler = handler;
      }),
    };
    registerAdminRoutes(app);
  });

  afterEach(() => {
    clearAllRateLimits();
    process.env = { ...savedEnv };
  });

  const createMockReq = (headers = {}, query = {}, body = {}) => ({
    headers,
    query,
    body,
    ip: '127.0.0.1',
    get: (h) => headers[h.toLowerCase()],
  });

  const createMockRes = () => {
    const resHeaders = {};
    const res = {
      statusCode: 200,
      body: null,
      headers: resHeaders,
      getHeader: (name) => resHeaders[name.toLowerCase()],
      setHeader: (name, val) => {
        resHeaders[name.toLowerCase()] = val;
      },
      status: jest.fn().mockImplementation((code) => {
        res.statusCode = code;
        return res;
      }),
      json: jest.fn().mockImplementation((data) => {
        res.body = data;
        return res;
      }),
    };
    return res;
  };

  describe('adminRepository.getAdminAnalytics', () => {
    it('aggregates platform KPIs, service adoption, and top movies correctly', async () => {
      const analytics = await adminRepository.getAdminAnalytics('all');

      expect(analytics).toBeDefined();
      expect(analytics.kpis).toBeDefined();
      expect(typeof analytics.kpis.totalUsers).toBe('number');
      expect(typeof analytics.kpis.totalWatchlistItems).toBe('number');
      expect(analytics.serviceAdoption).toBeDefined();
      expect(analytics.serviceAdoption.addon).toBeDefined();
      expect(analytics.serviceAdoption.watchedSync).toBeDefined();
      expect(analytics.serviceAdoption.quality).toBeDefined();
      expect(Array.isArray(analytics.topMovies)).toBe(true);
      expect(Array.isArray(analytics.topUnreleasedMovies)).toBe(true);
      expect(analytics.pollResults).toBeDefined();
      expect(Array.isArray(analytics.eventsBreakdown)).toBe(true);
      expect(Array.isArray(analytics.dailySignups)).toBe(true);
      expect(Array.isArray(analytics.dailyMoviesAdded)).toBe(true);
    });

    it('correctly calculates ready, waiting, and watched movie KPIs and top movie stats', async () => {
      const testUser = await db.resolveUser('admin_kpi_calc_user', () => ({ email: 'kpi_test@example.com' }));
      const userId = testUser.id;

      // Add a ready unwatched item
      await db.addItem(
        {
          id: 'tt1111111',
          name: 'Ready Movie',
          has1080pPlus: true,
          bestQuality: '1080p',
          isWatched: false,
        },
        userId
      );

      // Add a waiting unwatched item
      await db.addItem(
        {
          id: 'tt2222222',
          name: 'Waiting Movie',
          has1080pPlus: false,
          bestQuality: 'CAM',
          isWatched: false,
        },
        userId
      );

      // Add a watched item
      await db.addItem(
        {
          id: 'tt3333333',
          name: 'Watched Movie',
          has1080pPlus: true,
          bestQuality: '1080p',
          isWatched: true,
        },
        userId
      );

      const analytics = await adminRepository.getAdminAnalytics('all');

      expect(analytics.kpis.readyWatchlistItems).toBeGreaterThanOrEqual(1);
      expect(analytics.kpis.waitingWatchlistItems).toBeGreaterThanOrEqual(1);
      expect(analytics.kpis.watchedWatchlistItems).toBeGreaterThanOrEqual(1);
      expect(analytics.kpis.totalWatchlistItems).toBe(
        analytics.kpis.readyWatchlistItems + analytics.kpis.waitingWatchlistItems
      );

      // Check top movies readyCount
      const readyMovie = analytics.topMovies.find((m) => m.id === 'tt1111111');
      if (readyMovie) {
        expect(readyMovie.readyCount).toBeGreaterThanOrEqual(1);
      }
    });

    it('aggregates poll results and formats breakdown and feedback correctly', async () => {
      const spy = jest.spyOn(db, 'getPollResults').mockResolvedValueOnce({
        totalVotes: 5,
        breakdown: { notifications: 3, tv_shows: 2 },
        votes: { notifications: 3, tv_shows: 2 },
        feedbackList: [
          { option: 'other', text: 'Please add trakt sync!', createdAt: '2026-11-18T00:00:00Z' },
        ],
        customFeedback: [
          { option: 'other', text: 'Please add trakt sync!', createdAt: '2026-11-18T00:00:00Z' },
        ],
      });

      const analytics = await adminRepository.getAdminAnalytics('all');

      expect(analytics.pollResults.totalVotes).toBe(5);
      expect(analytics.pollResults.breakdown.length).toBeGreaterThanOrEqual(2);
      expect(analytics.pollResults.breakdown[0].count).toBe(3);
      expect(analytics.pollResults.breakdown[0].percentage).toBe(60);
      expect(analytics.pollResults.customFeedback).toHaveLength(1);
      expect(analytics.pollResults.customFeedback[0].customText).toBe('Please add trakt sync!');

      spy.mockRestore();
    });

    it('uses getAdminAnalyticsSnapshot SQL RPC when Supabase is configured without calling ensureLoaded', async () => {
      const configuredSpy = jest.spyOn(db, 'isSupabaseConfigured').mockReturnValue(true);
      const ensureSpy = jest.spyOn(db, 'ensureLoaded');
      const rpcSpy = jest.spyOn(db, 'getAdminAnalyticsSnapshot').mockResolvedValueOnce({
        kpis: {
          totalUsers: 512,
          activeUsers24h: 20,
          activeUsers7d: 80,
          activeUsers30d: 210,
          totalWatchlistItems: 4000,
          totalTrackedItems: 6550,
          readyWatchlistItems: 2500,
          waitingWatchlistItems: 1500,
          watchedWatchlistItems: 2550,
          avgMoviesPerUser: 7.8,
          totalCustomLists: 300,
        },
        serviceAdoption: {
          addon: { manifestCopiedCount: 10, installClickedCount: 25, qrScannedCount: 5 },
          watchedSync: {
            trackWatchlistUsers: 450,
            trackWatchlistPercent: 88,
            autoSyncUsers: 120,
            autoSyncPercent: 23,
            syncPreviouslyWatchedUsers: 50,
            syncPreviouslyWatchedPercent: 10,
          },
          quality: {
            quality1080pUsers: 400,
            quality4kUsers: 112,
            quality1080pPercent: 78,
            quality4kPercent: 22,
          },
          customLists: { usersWithCustomLists: 150, curatedListAddedEvents: 40 },
          notifications: {
            enabledUsers: 100,
            enabledPercent: 20,
            emailUsers: 60,
            telegramUsers: 30,
            discordUsers: 10,
            sentTotal: 200,
            sentEmail: 120,
            sentTelegram: 60,
            sentDiscord: 20,
            clickedTotal: 50,
            clickedEmail: 30,
            clickedTelegram: 15,
            clickedDiscord: 5,
          },
        },
        topMovies: [],
        pollResults: {
          totalVotes: 2,
          breakdown: { tv_shows: 2 },
          customFeedback: [],
        },
        eventsBreakdown: [],
        recentEvents: [],
        dailySignups: [],
        dailyMoviesAdded: [],
        generatedAt: '2026-12-10T00:00:00Z',
      });

      try {
        const analytics = await adminRepository.getAdminAnalytics('30d');
        expect(ensureSpy).not.toHaveBeenCalled();
        expect(rpcSpy).toHaveBeenCalledWith('30d');
        expect(analytics.kpis.totalUsers).toBe(512);
      } finally {
        configuredSpy.mockRestore();
        ensureSpy.mockRestore();
        rpcSpy.mockRestore();
      }
    });
  });

  describe('GET /api/admin/* - Step-Up Security & Route Handlers', () => {
    it('returns 403 Forbidden when request has no admin credentials', async () => {
      const req = createMockReq();
      const res = createMockRes();

      await routeHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toMatch(/Forbidden/i);
    });

    it('fails closed (403) when x-admin-secret header is provided without an isAdmin user session', async () => {
      process.env.ADMIN_SECRET_KEY = 'super-secret-admin-pass';
      const req = createMockReq({ 'x-admin-secret': 'super-secret-admin-pass' });
      const res = createMockRes();

      await routeHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.body.success).toBe(false);
    });

    it('fails closed (403) for isAdmin user when neither ADMIN_SECRET_KEY nor ADMIN_TOTP_SECRET is configured', async () => {
      delete process.env.ADMIN_SECRET_KEY;
      delete process.env.ADMIN_TOTP_SECRET;
      const adminAuthKey = 'test_admin_failclosed_key';
      const user = await db.resolveUser(adminAuthKey, () => ({ email: 'admin_failclosed@example.com' }));
      const bucket = db.findUserBucket(user.id);
      bucket.isAdmin = true;

      const adminCookie = createAdminSessionToken(user.id);
      const sessionCookie = createSessionToken(user.id);
      const req = createMockReq({ cookie: `sw_session=${sessionCookie}; sw_admin=${adminCookie}` });
      const res = createMockRes();

      await routeHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.body.error).toMatch(/ADMIN_SECRET_KEY/i);
    });

    it('requires step-up verification before returning analytics and unlocks via dual passphrase + TOTP', async () => {
      process.env.ADMIN_SECRET_KEY = 'super-secret-admin-pass';
      process.env.ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

      const adminAuthKey = 'test_admin_authkey_xyz';
      const user = await db.resolveUser(adminAuthKey, () => ({ email: 'admin_test@example.com' }));
      const bucket = db.findUserBucket(user.id);
      bucket.isAdmin = true;
      const sessionCookie = createSessionToken(user.id);

      // 1. Check /api/admin/status initially locked
      const statusReq = createMockReq({ cookie: `sw_session=${sessionCookie}` });
      const statusRes = createMockRes();
      await statusHandler(statusReq, statusRes);
      expect(statusRes.body).toEqual({
        success: true,
        isAdmin: true,
        isUnlocked: false,
        requiresPassphrase: true,
        requiresTotp: true,
        configured: true,
      });

      // 2. GET /api/admin/analytics without step-up returns 403 ADMIN_STEP_UP_REQUIRED
      const blockedReq = createMockReq({ cookie: `sw_session=${sessionCookie}` });
      const blockedRes = createMockRes();
      await routeHandler(blockedReq, blockedRes);
      expect(blockedRes.status).toHaveBeenCalledWith(403);
      expect(blockedRes.body.code).toBe('ADMIN_STEP_UP_REQUIRED');

      // 3. POST /api/admin/verify with passphrase + valid TOTP issues sw_admin HttpOnly cookie
      const totpCode = generateTestTotp('JBSWY3DPEHPK3PXP');
      const verifyReq = createMockReq(
        { cookie: `sw_session=${sessionCookie}` },
        {},
        { secret: 'super-secret-admin-pass', totpCode }
      );
      const verifyRes = createMockRes();
      await verifyHandler(verifyReq, verifyRes);
      expect(verifyRes.body).toEqual({ success: true, isUnlocked: true });
      const setCookies = verifyRes.getHeader('set-cookie') || [];
      const adminSetCookie = setCookies.find((c) => c.startsWith('sw_admin='));
      expect(adminSetCookie).toContain('HttpOnly');
      const swAdminToken = adminSetCookie.split(';')[0].split('=')[1];

      // 4. Unlocked cookie grants access to GET /api/admin/analytics
      const unlockedReq = createMockReq({
        cookie: `sw_session=${sessionCookie}; sw_admin=${swAdminToken}`,
      });
      const unlockedRes = createMockRes();
      await routeHandler(unlockedReq, unlockedRes);
      expect(unlockedRes.body.success).toBe(true);
      expect(unlockedRes.body.analytics.kpis).toBeDefined();

      // 5. POST /api/admin/lock clears sw_admin cookie
      const lockRes = createMockRes();
      await lockHandler(unlockedReq, lockRes);
      expect(lockRes.body).toEqual({ success: true, isUnlocked: false });
      const clearedCookie = (lockRes.getHeader('set-cookie') || []).find((c) =>
        c.startsWith('sw_admin=')
      );
      expect(clearedCookie).toContain('Max-Age=0');
    });

    it('rate-limits /api/admin/verify after 5 failed attempts', async () => {
      process.env.ADMIN_SECRET_KEY = 'super-secret-admin-pass';
      const user = await db.resolveUser('test_admin_rl_key', () => ({ email: 'admin_rl@example.com' }));
      db.findUserBucket(user.id).isAdmin = true;
      const sessionCookie = createSessionToken(user.id);

      for (let i = 0; i < 5; i++) {
        const res = createMockRes();
        await verifyHandler(
          createMockReq({ cookie: `sw_session=${sessionCookie}` }, {}, { secret: 'wrong-pass' }),
          res
        );
        expect(res.statusCode).toBe(403);
      }

      const rateLimitedRes = createMockRes();
      await verifyHandler(
        createMockReq({ cookie: `sw_session=${sessionCookie}` }, {}, { secret: 'super-secret-admin-pass' }),
        rateLimitedRes
      );
      expect(rateLimitedRes.statusCode).toBe(429);
      expect(rateLimitedRes.getHeader('retry-after')).toBeDefined();
    });

    it('rejects access when authenticated user has isAdmin: false even with valid secret', async () => {
      process.env.ADMIN_SECRET_KEY = 'super-secret-admin-pass';
      const standardAuthKey = 'test_standard_authkey_abc';
      const user = await db.resolveUser(standardAuthKey, () => ({ email: 'standard_test@example.com' }));
      const bucket = db.findUserBucket(user.id);
      bucket.isAdmin = false;
      const sessionCookie = createSessionToken(user.id);

      const req = createMockReq({
        cookie: `sw_session=${sessionCookie}`,
        'x-admin-secret': 'super-secret-admin-pass',
      });
      const res = createMockRes();

      await routeHandler(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.body.success).toBe(false);
    });
  });

  describe('adminAnalyticsService granular calculators', () => {
    it('calculatePercentage handles zero denominator and normal percentages', () => {
      expect(calculatePercentage(0, 0)).toBe(0);
      expect(calculatePercentage(3, 5)).toBe(60);
      expect(calculatePercentage(1, 3)).toBe(33);
    });

    it('calculateActiveUsers computes 24h, 7d, and 30d sets accurately', () => {
      const now = Date.now();
      const events = [
        { user_id: 'u1', created_at: new Date(now - 2 * 60 * 60 * 1000).toISOString() },
        { user_id: 'u2', created_at: new Date(now - 3 * 24 * 60 * 60 * 1000).toISOString() },
        { user_id: 'u3', created_at: new Date(now - 15 * 24 * 60 * 60 * 1000).toISOString() },
      ];
      const active = calculateActiveUsers(events, now);
      expect(active.activeUsers24h).toBe(1);
      expect(active.activeUsers7d).toBe(2);
      expect(active.activeUsers30d).toBe(3);
    });

    it('calculateDailySignups aggregates newly registered accounts per day with cumulative totals', () => {
      const now = Date.UTC(2026, 10, 23, 15, 0, 0); // 2026-11-23T15:00:00Z
      const users = [
        // Created before the 7d window -> counted in cumulative baseline
        { id: 'u0', createdAt: '2026-11-01T10:00:00.000Z' },
        // Two users created on 2026-11-23
        { id: 'u1', createdAt: '2026-11-23T10:00:00.000Z' },
        { id: 'u2', created_at: '2026-11-23T12:00:00.000Z' },
        // One user created on 2026-11-21
        { id: 'u3', createdAt: '2026-11-21T08:00:00.000Z' },
      ];

      const series7d = calculateDailySignups(users, '7d', now);
      expect(series7d).toHaveLength(7);
      expect(series7d[0].date).toBe('2026-11-17');
      expect(series7d[0].newUsers).toBe(0);
      expect(series7d[0].cumulativeUsers).toBe(1);

      const nov21 = series7d.find((d) => d.date === '2026-11-21');
      expect(nov21?.newUsers).toBe(1);
      expect(nov21?.cumulativeUsers).toBe(2);

      const nov22 = series7d.find((d) => d.date === '2026-11-22');
      expect(nov22?.newUsers).toBe(0);
      expect(nov22?.cumulativeUsers).toBe(2);

      expect(series7d[6].date).toBe('2026-11-23');
      expect(series7d[6].newUsers).toBe(2);
      expect(series7d[6].cumulativeUsers).toBe(4);

      const series30d = calculateDailySignups(users, '30d', now);
      expect(series30d).toHaveLength(30);

      const seriesAll = calculateDailySignups(users, 'all', now);
      expect(seriesAll.length).toBeGreaterThanOrEqual(23);
    });

    it('calculateDailyMoviesAdded breaks down movies by exact analytics EventSource values', () => {
      const now = Date.UTC(2026, 10, 23, 15, 0, 0); // 2026-11-23T15:00:00Z
      const rawEvents = [
        { event_name: 'movie_added', metadata: { source: 'search' }, created_at: '2026-11-23T10:00:00.000Z' },
        { event_name: 'movie_added', metadata: { source: 'search' }, created_at: '2026-11-23T11:00:00.000Z' },
        { event_name: 'movie_added', metadata: { source: 'recommendations' }, created_at: '2026-11-23T12:00:00.000Z' },
        { event_name: 'movie_added', metadata: { source: 'manual' }, created_at: '2026-11-23T12:30:00.000Z' },
        { event_name: 'curated_list_added', metadata: { listName: 'Oscar 2026', addedMoviesCount: 5 }, created_at: '2026-11-23T13:00:00.000Z' },
        { event_name: 'movie_added', metadata: { source: 'curated_list' }, created_at: '2026-11-21T09:00:00.000Z' },
        // Non-movie event should be ignored
        { event_name: 'auth_login_success', metadata: {}, created_at: '2026-11-23T14:00:00.000Z' },
      ];

      const series7d = calculateDailyMoviesAdded(rawEvents, '7d', now);
      expect(series7d).toHaveLength(7);

      const today = series7d[6];
      expect(today.date).toBe('2026-11-23');
      expect(today.search).toBe(2);
      expect(today.recommendations).toBe(1);
      expect(today.manual).toBe(1);
      expect(today.curated_list).toBe(5);
      expect(today.total).toBe(9);

      const nov21 = series7d.find((d) => d.date === '2026-11-21');
      expect(nov21?.curated_list).toBe(1);
      expect(nov21?.total).toBe(1);

      const nov22 = series7d.find((d) => d.date === '2026-11-22');
      expect(nov22?.total).toBe(0);
    });

    it('calculateUserPreferenceMetrics aggregates quality, sync, and custom list counts', () => {
      const users = [
        { id: 'u1', settings: { minQuality: '4k', autoSyncWatched: true }, customLists: [{ id: 'l1' }] },
        { id: 'u2', settings: { minQuality: '1080p', syncPreviouslyWatched: true }, customLists: [] },
      ];
      const prefs = calculateUserPreferenceMetrics(users);
      expect(prefs.quality4kUsers).toBe(1);
      expect(prefs.quality1080pUsers).toBe(1);
      expect(prefs.autoSyncUsers).toBe(1);
      expect(prefs.syncPreviouslyWatchedUsers).toBe(1);
      expect(prefs.usersWithCustomListsCount).toBe(1);
      expect(prefs.totalListsCount).toBe(1);
    });

    it('calculateEventFunnelMetrics and formatRecentEvents process events cleanly', () => {
      const rawEvents = [
        { event_name: 'addon_manifest_copied', created_at: '2026-11-18T00:00:00Z' },
        { event_name: 'qr_code_scanned', created_at: '2026-11-18T00:01:00Z' },
        { event_name: 'qr_code_scanned', created_at: '2026-11-18T00:02:00Z' },
      ];
      const funnel = calculateEventFunnelMetrics(rawEvents);
      expect(funnel.manifestCopiedCount).toBe(1);
      expect(funnel.qrScannedCount).toBe(2);
      expect(funnel.eventsBreakdown[0].eventName).toBe('qr_code_scanned');

      const recent = formatRecentEvents(rawEvents, 2);
      expect(recent).toHaveLength(2);
    });

    it('deduplicates client mirror QR scans and ignores misattributed configure clicks', () => {
      const rawEvents = [
        // Genuine server scan
        {
          event_name: 'qr_code_scanned',
          created_at: '2026-11-20T10:00:00.000Z',
          metadata: { source: 'stremio_tv_qr', context: 'stremio_tv', ip: '192.168.1.5' },
        },
        // Client-side mirror fired 2 seconds later (duplicate)
        {
          event_name: 'qr_code_scanned',
          created_at: '2026-11-20T10:00:02.000Z',
          metadata: { source: 'stremio_tv_qr', context: 'stremio_tv' },
        },
        // Mislabeled configure event
        {
          event_name: 'qr_code_scanned',
          created_at: '2026-11-20T10:05:00.000Z',
          metadata: { source: 'stremio_configure', context: 'stremio_tv' },
        },
        // Separate server scan from another user
        {
          event_name: 'qr_code_scanned',
          created_at: '2026-11-20T10:10:00.000Z',
          metadata: { source: 'stremio_tv_qr', context: 'stremio_tv', ip: '10.0.0.1' },
        },
        // Landing viewed event
        {
          event_name: 'qr_landing_viewed',
          created_at: '2026-11-20T10:10:03.000Z',
          metadata: { source: 'stremio_tv_qr', context: 'stremio_tv' },
        },
      ];

      const funnel = calculateEventFunnelMetrics(rawEvents);
      // Only the 2 genuine server scans should be counted as qrScannedCount
      expect(funnel.qrScannedCount).toBe(2);

      const qrBreakdown = funnel.eventsBreakdown.find((b) => b.eventName === 'qr_code_scanned');
      expect(qrBreakdown?.count).toBe(2);

      const landingBreakdown = funnel.eventsBreakdown.find((b) => b.eventName === 'qr_landing_viewed');
      expect(landingBreakdown?.count).toBe(1);
    });

    it('calculateAddonUsageMetrics aggregates 30d active addon users, Smart TV count, and legacy->st1 migration', () => {
      const now = Date.UTC(2026, 11, 10, 12, 0, 0);
      const rawEvents = [
        // TV user still on legacy z_ token
        {
          event_name: 'addon_catalog_accessed',
          user_id: 'u_tv_legacy',
          created_at: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
          metadata: { tokenVersion: 'legacy', clientPlatform: 'tv' },
        },
        // TV user who started on legacy and then synced to st1 (counted only in migrated)
        {
          event_name: 'addon_catalog_accessed',
          user_id: 'u_tv_migrated',
          created_at: new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString(),
          metadata: { tokenVersion: 'legacy', clientPlatform: 'tv' },
        },
        {
          event_name: 'addon_catalog_accessed',
          user_id: 'u_tv_migrated',
          created_at: new Date(now - 1 * 60 * 60 * 1000).toISOString(),
          metadata: { tokenVersion: 'st1', clientPlatform: 'tv' },
        },
        // Desktop user on st1
        {
          event_name: 'addon_catalog_accessed',
          user_id: 'u_desktop',
          created_at: new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString(),
          metadata: { tokenVersion: 'st1', clientPlatform: 'desktop' },
        },
        // Stale event (> 30d old) must be ignored
        {
          event_name: 'addon_catalog_accessed',
          user_id: 'u_stale',
          created_at: new Date(now - 40 * 24 * 60 * 60 * 1000).toISOString(),
          metadata: { tokenVersion: 'legacy', clientPlatform: 'tv' },
        },
      ];

      expect(calculateAddonUsageMetrics(rawEvents, now)).toEqual({
        activeAddonUsers30d: 3,
        tvUsers30d: 2,
        migratedTokenUsers30d: 2,
        legacyTokenUsers30d: 1,
      });
    });

    it('calculateTopUnreleasedMovies ranks only genuinely unreleased movies by active tracker count', () => {
      const now = Date.UTC(2026, 11, 18, 12, 0, 0); // 2026-12-18
      const allUserItems = [
        // Unreleased #1: 3 distinct users tracking future release date
        {
          userId: 'u1',
          item: {
            id: 'tt9000001',
            name: 'Avengers: Doomsday',
            year: '2027',
            releaseDate: '2027-05-01',
            has1080pPlus: false,
            bestQuality: 'Unreleased',
          },
        },
        {
          userId: 'u2',
          item: {
            id: 'tt9000001',
            name: 'Avengers: Doomsday',
            year: '2027',
            releaseDate: '2027-05-01',
            has1080pPlus: false,
            bestQuality: 'Pending',
          },
        },
        {
          userId: 'u3',
          item: {
            id: 'tt9000001',
            name: 'Avengers: Doomsday',
            year: '2027',
            releaseDate: '2027-05-01',
            has1080pPlus: false,
            bestQuality: 'Pending',
          },
        },
        // Unreleased #2: 2 users tracking upcoming holiday premiere next week
        {
          userId: 'u1',
          item: {
            id: 'tt9000002',
            name: 'Nosferatu Sequel',
            year: '2026',
            releaseDate: '2026-12-25',
            has1080pPlus: false,
            bestQuality: 'Pending',
          },
        },
        {
          userId: 'u2',
          item: {
            id: 'tt9000002',
            name: 'Nosferatu Sequel',
            year: '2026',
            releaseDate: '2026-12-25',
            has1080pPlus: false,
            bestQuality: 'Pending',
          },
        },
        // Unreleased #3: 1 user tracking future year without exact day
        {
          userId: 'u1',
          item: {
            id: 'tt9000003',
            name: 'Beyond the Spider-Verse',
            year: '2028',
            has1080pPlus: false,
            bestQuality: 'Pending',
          },
        },
        // Excluded: Already released in theaters (past releaseDate, CAM only)
        {
          userId: 'u1',
          item: {
            id: 'tt8000001',
            name: 'In Theaters Now',
            year: '2026',
            releaseDate: '2026-12-01',
            has1080pPlus: false,
            streamCount: 2,
            bestQuality: 'CAM',
          },
        },
        // Excluded: Old catalog movie from 1994 with Pending/0 streams
        {
          userId: 'u1',
          item: {
            id: 'tt0111161',
            name: 'The Shawshank Redemption',
            year: '1994',
            has1080pPlus: false,
            streamCount: 0,
            bestQuality: 'Pending',
          },
        },
        // Excluded: Already ready in 1080p+
        {
          userId: 'u1',
          item: {
            id: 'tt8000002',
            name: 'Ready Release',
            year: '2026',
            has1080pPlus: true,
            bestQuality: '1080p FHD',
          },
        },
      ];

      const ranked = calculateTopUnreleasedMovies(allUserItems, 10, now);
      expect(ranked.map((m) => ({ id: m.id, userCount: m.userCount }))).toEqual([
        { id: 'tt9000001', userCount: 3 },
        { id: 'tt9000002', userCount: 2 },
        { id: 'tt9000003', userCount: 1 },
      ]);
      expect(ranked[0].releaseDate).toBe('2027-05-01');
      expect(ranked[0].bestQuality).toBe('Unreleased');
    });
  });
});
