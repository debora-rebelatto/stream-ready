const express = require('express');
const db = require('../../lib/db');
const { rowToItem, itemToRow, normalizeItem } = require('../../lib/db/itemMapper');
const { buildItemPatchPayload } = require('../../lib/db/syncStore');
const { registerWatchlistRoutes } = require('../../server/controllers/watchlistController');
const { watchlistOperationService } = require('../../server/services/watchlistOperationService');

jest.mock('../../lib/cinemeta', () => ({
  getMeta: jest.fn(),
  searchMovies: jest.fn().mockResolvedValue([]),
}));

jest.mock('../../lib/qualityChecker', () => ({
  checkMovieQuality: jest.fn(),
}));

jest.mock('../../lib/stremioAuth', () => ({
  getUserInfo: jest.fn(),
  saveAccountWatchlist: jest.fn().mockResolvedValue(true),
  getAccountWatchlist: jest.fn().mockResolvedValue([]),
  getStremioWatchedMovies: jest.fn().mockResolvedValue([]),
}));

const { getMeta } = require('../../lib/cinemeta');
const { checkMovieQuality } = require('../../lib/qualityChecker');
const { createSessionToken, SESSION_COOKIE_NAME } = require('../../lib/session');

function futureDayIso(daysAhead = 5): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function pastDayIso(daysAgo = 10): string {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function todayDayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function dispatchWatchedRoute(app: any, imdbId: string, body: any, cookieHeader: string) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req: any = {
      method: 'POST',
      url: `/api/items/${imdbId}/watched`,
      path: `/api/items/${imdbId}/watched`,
      params: { id: imdbId },
      body,
      headers: {
        cookie: cookieHeader,
        host: 'localhost:7000',
      },
      protocol: 'http',
      get(name: string) {
        return this.headers[name.toLowerCase()];
      },
    };

    const res: any = {
      statusCode: 200,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(data: any) {
        resolve({ status: this.statusCode, body: data });
      },
    };

    const route = app._router.stack.find(
      (layer: any) => layer.route && layer.route.path === '/api/items/:id/watched'
    );
    if (!route) {
      reject(new Error('Route /api/items/:id/watched not found'));
      return;
    }
    route.route.stack[0].handle(req, res);
  });
}

describe('Unreleased Movie Watched Prevention', () => {
  let userId: string;
  let sessionCookie: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    const email = `unreleased_${Date.now()}_${Math.random().toString(36).slice(2)}@test.com`;
    const authKey = `auth_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const user = await db.resolveUser(authKey, () => ({ email }));
    userId = user.id;
    const token = createSessionToken(userId);
    sessionCookie = `${SESSION_COOKIE_NAME}=${token}`;
  });

  describe('Database & Mapper Layer (itemMapper, syncStore, watchlistStore)', () => {
    test('persists and maps releaseDate / release_date across rowToItem, itemToRow, normalizeItem, and buildItemPatchPayload', () => {
      const item = normalizeItem(
        {
          id: 'tt21357150',
          name: 'Avengers: Doomsday',
          year: '2026',
          released: '2026-12-18T00:00:00.000Z',
        },
        userId
      );
      expect(item.releaseDate).toBe('2026-12-18T00:00:00.000Z');

      const row = itemToRow(item, userId);
      expect(row.release_date).toBe('2026-12-18T00:00:00.000Z');

      const roundTripped = rowToItem({ ...row, id: 'row-1' });
      expect(roundTripped.releaseDate).toBe('2026-12-18T00:00:00.000Z');

      expect(buildItemPatchPayload({ releaseDate: '2026-12-18' })).toEqual({
        release_date: '2026-12-18',
      });
      expect(buildItemPatchPayload({ released: '2026-12-20T00:00:00.000Z' })).toEqual({
        release_date: '2026-12-20T00:00:00.000Z',
      });
    });

    test('blocks setWatched(true) and updateItem({ isWatched: true }) when releaseDate is in the future', async () => {
      await db.addItem(
        {
          id: 'tt21357150',
          name: 'Avengers: Doomsday',
          year: '2026',
          releaseDate: futureDayIso(3),
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Unreleased',
        },
        userId
      );

      await expect(db.setWatched('tt21357150', true, userId)).rejects.toMatchObject({
        statusCode: 400,
        code: 'UNRELEASED_MOVIE',
      });
      expect(db.getItem('tt21357150', userId).isWatched).toBe(false);

      await expect(
        db.updateItem('tt21357150', { isWatched: true }, userId)
      ).rejects.toMatchObject({
        statusCode: 400,
        code: 'UNRELEASED_MOVIE',
      });
      expect(db.getItem('tt21357150', userId).isWatched).toBe(false);
    });

    test('strips isWatched=true in addItem for movies whose releaseDate is in the future', async () => {
      const saved = await db.addItem(
        {
          id: 'tt31378509',
          name: 'Dune: Part Three',
          year: '2026',
          releaseDate: futureDayIso(10),
          isWatched: true,
        },
        userId
      );

      expect(saved.isWatched).toBe(false);
      expect(saved.watchedAt).toBeNull();
    });

    test('allows setWatched(true) when releaseDate is today or in the past even with 0 streams', async () => {
      await db.addItem(
        {
          id: 'tt0001001',
          name: 'Releases Today Movie',
          year: String(new Date().getUTCFullYear()),
          releaseDate: `${todayDayIso()}T00:00:00.000Z`,
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Unreleased',
        },
        userId
      );

      await db.addItem(
        {
          id: 'tt0001002',
          name: 'Released Past Obscure Movie',
          year: '2024',
          releaseDate: pastDayIso(60),
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Unreleased',
        },
        userId
      );

      const updatedToday = await db.setWatched('tt0001001', true, userId);
      expect(updatedToday.isWatched).toBe(true);

      const updatedPast = await db.setWatched('tt0001002', true, userId);
      expect(updatedPast.isWatched).toBe(true);
    });

    test('allows restoring (setWatched false) even if an item has a future releaseDate', async () => {
      const bucket = db.findUserBucket(userId);
      bucket.items.push({
        id: 'tt9990001',
        type: 'movie',
        name: 'Legacy Trapped Movie',
        releaseDate: futureDayIso(5),
        isWatched: true,
        watchedAt: new Date().toISOString(),
      });

      const restored = await db.setWatched('tt9990001', false, userId);
      expect(restored.isWatched).toBe(false);
      expect(restored.watchedAt).toBeNull();
    });
  });

  describe('Service & HTTP Controller Layer (watchlistOperationService + POST /api/items/:id/watched)', () => {
    test('addMovieToWatchlist persists released from Cinemeta and sets canMarkWatched=false when unreleased', async () => {
      const releaseDate = `${futureDayIso(4)}T00:00:00.000Z`;
      getMeta.mockResolvedValueOnce({
        id: 'tt21357150',
        type: 'movie',
        name: 'Avengers: Doomsday',
        year: '2026',
        released: releaseDate,
        poster: 'poster.jpg',
        imdbRating: 'N/A',
      });
      checkMovieQuality.mockResolvedValueOnce({
        has1080pPlus: false,
        bestQuality: 'Unreleased',
        streamCount: 0,
      });

      const result = await watchlistOperationService.addMovieToWatchlist({
        authKey: 'auth',
        userId,
        id: 'tt21357150',
      });

      expect(result.item.releaseDate).toBe(releaseDate);
      expect(result.item.computed.isBeforeReleaseDate).toBe(true);
      expect(result.item.computed.canMarkWatched).toBe(false);
      expect(result.item.computed.isUnreleased).toBe(true);
    });

    test('POST /api/items/:id/watched backfills missing releaseDate from Cinemeta and returns 400 if unreleased', async () => {
      await db.addItem(
        {
          id: 'tt21357150',
          name: 'Avengers: Doomsday',
          year: '2026',
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Unreleased',
        },
        userId
      );

      const futureReleased = `${futureDayIso(2)}T00:00:00.000Z`;
      getMeta.mockResolvedValueOnce({
        id: 'tt21357150',
        type: 'movie',
        name: 'Avengers: Doomsday',
        year: '2026',
        released: futureReleased,
      });

      const app = express();
      app.use(express.json());
      registerWatchlistRoutes(app);

      const res = await dispatchWatchedRoute(
        app,
        'tt21357150',
        { watched: true },
        sessionCookie
      );

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('UNRELEASED_MOVIE');
      expect(res.body.error).toContain('release date');
      expect(res.body.item.releaseDate).toBe(futureReleased);
      expect(res.body.item.computed.canMarkWatched).toBe(false);
      expect(db.getItem('tt21357150', userId).isWatched).toBe(false);
    });

    test('POST /api/items/:id/watched allows marking watched after releaseDate even with 0 streams', async () => {
      await db.addItem(
        {
          id: 'tt29611136',
          name: 'Wicker',
          year: '2026',
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Unreleased',
        },
        userId
      );

      const pastReleased = `${pastDayIso(14)}T00:00:00.000Z`;
      getMeta.mockResolvedValueOnce({
        id: 'tt29611136',
        type: 'movie',
        name: 'Wicker',
        year: '2026',
        released: pastReleased,
      });

      const app = express();
      app.use(express.json());
      registerWatchlistRoutes(app);

      const res = await dispatchWatchedRoute(
        app,
        'tt29611136',
        { watched: true },
        sessionCookie
      );

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.item.isWatched).toBe(true);
      expect(res.body.item.releaseDate).toBe(pastReleased);
      expect(res.body.item.computed.isWatched).toBe(true);
    });

    test('listUserItems backfills missing releaseDate from Cinemeta so legacy items show canMarkWatched=false immediately', async () => {
      await db.addItem(
        {
          id: 'tt21357150',
          name: 'Legacy Future Movie',
          year: '2026',
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Unreleased',
        },
        userId
      );

      const futureIso = `${futureDayIso(6)}T00:00:00.000Z`;
      getMeta.mockResolvedValueOnce({
        id: 'tt21357150',
        type: 'movie',
        name: 'Legacy Future Movie',
        year: '2026',
        released: futureIso,
      });

      const listResult = await watchlistOperationService.listUserItems({
        authKey: 'auth',
        userId,
      });

      expect(listResult.items).toHaveLength(1);
      expect(listResult.items[0].releaseDate).toBe(futureIso);
      expect(listResult.items[0].computed.isBeforeReleaseDate).toBe(true);
      expect(listResult.items[0].computed.canMarkWatched).toBe(false);
    });
  });
});
