import db from '../../lib/db';
import {
  isWithinPopularWindow,
  discoverPopularNewReleases,
  syncPopularNewReleases,
  POPULAR_TRACKING_WINDOW_DAYS,
} from '../../server/services/popularReleasesService';
import {
  popularReleasesOperationService,
  watchlistOperationService,
} from '../../server/services';
import { popularReleasesRepository } from '../../server/repositories';
import { getManifest, handleCatalog } from '../../server/services/stremioAddonService';

describe('Popular New Releases (90-Day Web Tracking & Isolation)', () => {
  const originalFetch = global.fetch;
  const savedTmdbKey = process.env.TMDB_API_KEY;

  beforeEach(async () => {
    jest.spyOn(db, 'isSupabaseConfigured').mockReturnValue(false);
    await db.ensureLoaded();
    db.clearPopularReleasesCache();
    delete process.env.TMDB_API_KEY;
    delete process.env.VITE_TMDB_API_KEY;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    global.fetch = originalFetch;
    if (savedTmdbKey) {
      process.env.TMDB_API_KEY = savedTmdbKey;
    } else {
      delete process.env.TMDB_API_KEY;
    }
  });

  it('keeps releases within the 90-day past and 60-day upcoming window and expires older titles', () => {
    const nowMs = new Date('2026-12-17T12:00:00.000Z').getTime();

    expect(POPULAR_TRACKING_WINDOW_DAYS).toBe(90);
    expect(isWithinPopularWindow({ releaseDate: '2026-11-01' }, nowMs)).toBe(true);
    expect(isWithinPopularWindow({ releaseDate: '2027-01-20' }, nowMs)).toBe(true);
    expect(isWithinPopularWindow({ releaseDate: '2026-09-18' }, nowMs)).toBe(true);
    expect(isWithinPopularWindow({ releaseDate: '2026-09-17' }, nowMs)).toBe(false);
    expect(isWithinPopularWindow({ releaseDate: '2027-03-15' }, nowMs)).toBe(false);
  });

  it('discovers popular releases from TMDB when TMDB_API_KEY is configured', async () => {
    process.env.TMDB_API_KEY = 'fake-tmdb-key';

    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/discover/movie') && url.includes('page=1')) {
        return {
          ok: true,
          json: async () => ({
            results: [
              {
                id: 101,
                title: 'Recent Blockbuster',
                release_date: '2026-11-10',
                poster_path: '/poster1.jpg',
                backdrop_path: '/bg1.jpg',
                genre_ids: [28, 878],
                overview: 'A big recent hit.',
                vote_average: 7.8,
                popularity: 420.5,
              },
            ],
          }),
        } as any;
      }
      if (url.includes('/discover/movie') && url.includes('page=2')) {
        return { ok: true, json: async () => ({ results: [] }) } as any;
      }
      if (url.includes('/movie/101/external_ids')) {
        return {
          ok: true,
          json: async () => ({ imdb_id: 'tt9100101' }),
        } as any;
      }
      return { ok: false, json: async () => ({}) } as any;
    });

    const discovered = await discoverPopularNewReleases({
      nowMs: new Date('2026-12-17T00:00:00.000Z').getTime(),
    });

    expect(discovered).toHaveLength(1);
    expect(discovered[0]).toMatchObject({
      id: 'tt9100101',
      name: 'Recent Blockbuster',
      releaseDate: '2026-11-10',
      popularityScore: 420.5,
    });
  });

  it('syncs, checks quality, prunes expired >90-day items, and enriches per-user criteria without polluting Stremio', async () => {
    const nowMs = new Date('2026-12-17T12:00:00.000Z').getTime();

    // Seed an expired entry (> 90 days ago) and verify it gets pruned
    await db.upsertPopularReleases([
      {
        id: 'tt9000001',
        name: 'Old Expired Hit',
        year: '2026',
        releaseDate: '2026-08-01',
        popularityScore: 500,
      },
    ]);

    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('v3-cinemeta.strem.io/catalog/movie/year/genre=')) {
        return {
          ok: true,
          json: async () => ({
            metas: [
              {
                id: 'tt9000002',
                name: 'Fresh Popular Movie',
                releaseInfo: '2026',
                released: '2026-11-25T00:00:00.000Z',
                poster: 'https://example.com/p2.jpg',
                genres: ['Action'],
                imdbRating: '7.5',
              },
            ],
          }),
        } as any;
      }
      if (url.includes('v3-cinemeta.strem.io/catalog/movie/top.json')) {
        return { ok: true, json: async () => ({ metas: [] }) } as any;
      }
      if (url.includes('torrentio')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            streams: [
              {
                name: 'Torrentio\n1080p',
                title: 'Fresh.Popular.Movie.2026.1080p.WEB-DL.DDP5.1.H264-GRP\n👤 120 💾 4.2 GB',
              },
            ],
          }),
        } as any;
      }
      if (url.includes('v3-cinemeta.strem.io/meta/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            meta: {
              id: 'tt9000002',
              type: 'movie',
              name: 'Fresh Popular Movie',
              year: '2026',
              released: '2026-11-25T00:00:00.000Z',
            },
          }),
        } as any;
      }
      return { ok: false, json: async () => ({}) } as any;
    });

    // Also mock lib/qualityChecker because popularReleasesOperationService / lib/popularReleases may resolve it
    const libQualityChecker = require('../../lib/qualityChecker');
    jest.spyOn(libQualityChecker, 'checkMovieQuality').mockResolvedValue({
      has1080pPlus: true,
      isReady: true,
      isCamOnly: false,
      bestQuality: '1080p FHD',
      hasAtmos: false,
      hasSurround: true,
      audioFormat: 'DDP 5.1',
      streamCount: 9,
      cleanStreamCount: 9,
      count1080pPlus: 9,
      checkedAt: new Date(nowMs).toISOString(),
    });

    const syncSummary = await syncPopularNewReleases({
      forceDiscovery: true,
      checkBatchLimit: 10,
      repository: popularReleasesRepository,
      nowMs,
    });

    expect(syncSummary.prunedCount).toBe(1);
    expect(syncSummary.totalTracked).toBe(1);

    const authKey = `pop_user_key_${Date.now()}`;
    const user = await db.resolveUser(authKey, () => ({ email: 'popular_test@example.com' }));
    const userId = user!.id!;

    // Default user prefers 1080p -> Fresh Popular Movie (1080p FHD) is ready
    const feed1080 = await popularReleasesOperationService.listPopularReleasesForUser({ userId });
    expect(feed1080.items).toHaveLength(1);
    expect(feed1080.items[0].id).toBe('tt9000002');
    expect(feed1080.items[0].computed.isReady).toBe(true);
    expect(feed1080.items[0].isInWatchlist).toBe(false);

    // User switches preference to 4K -> backend dynamically marks 1080p item as waiting
    await db.updateSettings({ minQuality: '4k' }, userId);
    const feed4k = await popularReleasesOperationService.listPopularReleasesForUser({ userId });
    expect(feed4k.items[0].computed.isReady).toBe(false);
    expect(feed4k.items[0].computed.activeTargetQuality).toBe('4k');

    // Stremio addon manifest & catalog MUST NOT expose popular_releases automatically
    const manifest = getManifest('https://stremiowatchlist.vercel.app', userId);
    expect(manifest.catalogs.some((c) => c.id.includes('popular'))).toBe(false);
    const catalog = await handleCatalog('movie', 'watchlist_all', {}, userId);
    expect(catalog.metas.some((m) => m.id === 'tt9000002')).toBe(false);
  });

  it('supports 1-click Quick Add (unlinked) and atomic list linking on POST /api/items flow', async () => {
    const authKey = `pop_add_key_${Date.now()}`;
    const user = await db.resolveUser(authKey, () => ({ email: 'popular_add@example.com' }));
    const userId = user!.id!;

    const sciFiList = await db.createCustomList(userId, { name: 'Sci-Fi Nights', emoji: 'rocket' });

    const libCinemeta = require('../../lib/cinemeta');
    jest.spyOn(libCinemeta, 'getMeta').mockResolvedValue({
      id: 'tt9200001',
      type: 'movie',
      name: 'Quick Add Film',
      year: '2026',
      poster: 'https://example.com/q1.jpg',
      banner: '',
      genres: ['Sci-Fi'],
      description: 'Test',
      imdbRating: '8.1',
      released: '2026-12-01',
    });

    const libQualityChecker = require('../../lib/qualityChecker');
    jest.spyOn(libQualityChecker, 'checkMovieQuality').mockResolvedValue({
      has1080pPlus: true,
      isReady: true,
      bestQuality: '4K UHD',
      hasAtmos: true,
      hasSurround: true,
      audioFormat: 'Dolby Atmos',
      streamCount: 12,
      cleanStreamCount: 12,
      count1080pPlus: 12,
      checkedAt: new Date().toISOString(),
    });

    // 1. Quick Add without linking any list
    const quickRes = await watchlistOperationService.addMovieToWatchlist({
      authKey,
      userId,
      id: 'tt9200001',
      customLists: [],
    });
    expect(quickRes.success).toBe(true);
    expect(quickRes.item.customLists).toEqual([]);

    // 2. Atomic add + link to custom list for a second movie
    jest.spyOn(libCinemeta, 'getMeta').mockResolvedValueOnce({
      id: 'tt9200002',
      type: 'movie',
      name: 'List Linked Film',
      year: '2026',
      poster: 'https://example.com/q2.jpg',
      banner: '',
      genres: ['Action'],
      description: 'Test 2',
      imdbRating: '7.9',
      released: '2026-12-05',
    });

    const linkedRes = await watchlistOperationService.addMovieToWatchlist({
      authKey,
      userId,
      id: 'tt9200002',
      customLists: [sciFiList.id, 'non_existent_list_id'],
    });
    expect(linkedRes.success).toBe(true);
    expect(linkedRes.item.customLists).toEqual([sciFiList.id]);

    // 3. Once added to watchlist, it DOES sync to Stremio catalogs
    const catalog = await handleCatalog('movie', `watchlist_custom_${sciFiList.id}`, {}, userId);
    expect(catalog.metas.map((m) => m.id)).toEqual(['tt9200002']);
  });
});
