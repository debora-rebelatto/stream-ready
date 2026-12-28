import db from '../../lib/db';
import { watchlistOperationService } from '../../server/services';
import { popularReleasesRepository } from '../../server/repositories';
import { syncPopularNewReleases } from '../../server/services/popularReleasesService';
import { addCuratedListToUser } from '../../server/services/curatedListsService';

describe('Canonical public.movies normalization, bulk RPCs & shared cache optimizations', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    const supabaseClient = require('../../lib/db/supabaseClient');
    jest.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(false);
    await db.ensureLoaded();
    db.clearMoviesCache();
    db.clearPopularReleasesCache();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    global.fetch = originalFetch;
  });

  it('propagates 1 bulkUpsertMovies update across multiple users and popular_releases simultaneously', async () => {
    const userA = await db.resolveUser('key_bulk_a', () => ({ email: 'bulk_a@example.com' }));
    const userB = await db.resolveUser('key_bulk_b', () => ({ email: 'bulk_b@example.com' }));

    await db.addItem(
      {
        id: 'tt5500111',
        name: 'Shared Blockbuster',
        year: '2026',
        poster: 'https://example.com/sb.jpg',
        releaseDate: '2026-12-01',
        has1080pPlus: false,
        bestQuality: 'CAM / Theater Rip',
        streamCount: 3,
      },
      userA!.id!
    );
    await db.addItem(
      {
        id: 'tt5500111',
        name: 'Shared Blockbuster',
        year: '2026',
        poster: 'https://example.com/sb.jpg',
        releaseDate: '2026-12-01',
        has1080pPlus: false,
        bestQuality: 'CAM / Theater Rip',
        streamCount: 3,
      },
      userB!.id!
    );
    await db.upsertPopularReleases([
      {
        id: 'tt5500111',
        name: 'Shared Blockbuster',
        year: '2026',
        poster: 'https://example.com/sb.jpg',
        releaseDate: '2026-12-01',
        popularityScore: 300,
        has1080pPlus: false,
        bestQuality: 'CAM / Theater Rip',
      },
    ]);

    const checkedAt = '2026-12-17T15:00:00.000Z';
    const res = await db.bulkUpsertMovies([
      {
        id: 'tt5500111',
        has1080pPlus: true,
        bestQuality: '4K UHD',
        hasAtmos: true,
        audioFormat: 'Dolby Atmos',
        streamCount: 24,
        count1080pPlus: 18,
        lastChecked: checkedAt,
      },
    ]);

    expect(res.upsertedCount).toBe(1);
    expect(db.getItem('tt5500111', userA!.id!)?.bestQuality).toBe('4K UHD');
    expect(db.getItem('tt5500111', userB!.id!)?.bestQuality).toBe('4K UHD');
    expect(db.getItem('tt5500111', userB!.id!)?.hasAtmos).toBe(true);

    const popular = await db.getPopularReleases();
    const popEntry = popular.find((p: any) => p.id === 'tt5500111');
    expect(popEntry?.bestQuality).toBe('4K UHD');
    expect(popEntry?.has1080pPlus).toBe(true);
    expect(popEntry?.count1080pPlus).toBe(18);
  });

  it('skips Torrentio and Cinemeta completely when adding a movie that already has a fresh cache entry', async () => {
    const recentChecked = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    await db.upsertPopularReleases([
      {
        id: 'tt5500222',
        name: 'Cached Popular Film',
        year: '2026',
        releaseDate: '2026-11-20',
        poster: 'https://example.com/cached.jpg',
        popularityScore: 250,
        has1080pPlus: true,
        bestQuality: '1080p FHD',
        hasAtmos: false,
        audioFormat: 'DDP 5.1',
        streamCount: 14,
        lastChecked: recentChecked,
      },
    ]);

    const libCinemeta = require('../../lib/cinemeta');
    const libQualityChecker = require('../../lib/qualityChecker');
    const getMetaSpy = jest.spyOn(libCinemeta, 'getMeta');
    const checkQualitySpy = jest.spyOn(libQualityChecker, 'checkMovieQuality');
    const bulkUpsertSpy = jest.spyOn(db, 'bulkUpsertMovies');

    const user = await db.resolveUser('key_cache_hit', () => ({ email: 'cache_hit@example.com' }));
    const addRes = await watchlistOperationService.addMovieToWatchlist({
      authKey: 'key_cache_hit',
      userId: user!.id!,
      id: 'tt5500222',
    });

    expect(addRes.success).toBe(true);
    expect(addRes.item.bestQuality).toBe('1080p FHD');
    expect(addRes.item.computed.isReady).toBe(true);
    expect(getMetaSpy).not.toHaveBeenCalled();
    expect(checkQualitySpy).not.toHaveBeenCalled();
    // Movie row was already complete & fresh -> 0 redundant writes to public.movies
    expect(bulkUpsertSpy).not.toHaveBeenCalled();
  });

  it('re-checks Torrentio when cached movie entry is older than the freshness TTL', async () => {
    const staleChecked = new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(); // 8h old (> 6h pending TTL)
    await db.bulkUpsertMovies([
      {
        id: 'tt5500333',
        name: 'Stale Pending Film',
        year: '2026',
        releaseDate: '2026-12-10',
        poster: 'https://example.com/stale.jpg',
        has1080pPlus: false,
        bestQuality: 'CAM / Theater Rip',
        streamCount: 2,
        lastChecked: staleChecked,
      },
    ]);

    const libQualityChecker = require('../../lib/qualityChecker');
    const checkQualitySpy = jest.spyOn(libQualityChecker, 'checkMovieQuality').mockResolvedValue({
      has1080pPlus: true,
      isReady: true,
      bestQuality: '4K UHD',
      hasAtmos: true,
      audioFormat: 'Dolby Atmos',
      streamCount: 20,
      count1080pPlus: 15,
      checkedAt: new Date().toISOString(),
    });

    const user = await db.resolveUser('key_cache_stale', () => ({ email: 'stale@example.com' }));
    const addRes = await watchlistOperationService.addMovieToWatchlist({
      authKey: 'key_cache_stale',
      userId: user!.id!,
      id: 'tt5500333',
    });

    expect(checkQualitySpy).toHaveBeenCalledTimes(1);
    expect(addRes.item.bestQuality).toBe('4K UHD');
  });

  it('reuses sharedQualityCache in syncPopularNewReleases and batches quality updates into 1 call', async () => {
    const nowMs = new Date('2026-12-17T16:00:00.000Z').getTime();
    await db.upsertPopularReleases([
      {
        id: 'tt5500444',
        name: 'Shared Cron Film 1',
        year: '2026',
        releaseDate: '2026-12-01',
        popularityScore: 400,
        has1080pPlus: false,
        bestQuality: 'Pending',
      },
      {
        id: 'tt5500445',
        name: 'Shared Cron Film 2',
        year: '2026',
        releaseDate: '2026-12-02',
        popularityScore: 350,
        has1080pPlus: false,
        bestQuality: 'Pending',
      },
    ]);
    await db.setPopularReleasesLastDiscoveryAt(nowMs);

    const sharedQualityCache = new Map([
      [
        'tt5500444',
        {
          has1080pPlus: true,
          isReady: true,
          bestQuality: '4K UHD',
          hasAtmos: true,
          audioFormat: 'Dolby Atmos',
          streamCount: 19,
          count1080pPlus: 14,
          checkedAt: new Date(nowMs).toISOString(),
        },
      ],
      [
        'tt5500445',
        {
          has1080pPlus: true,
          isReady: true,
          bestQuality: '1080p FHD',
          hasAtmos: false,
          audioFormat: 'DDP 5.1',
          streamCount: 8,
          count1080pPlus: 6,
          checkedAt: new Date(nowMs).toISOString(),
        },
      ],
    ]);

    const torrentioFetchCalls: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      if (String(url).includes('torrentio')) {
        torrentioFetchCalls.push(String(url));
      }
      return { ok: true, status: 200, json: async () => ({ streams: [] }) } as any;
    });
    const bulkSpy = jest.spyOn(popularReleasesRepository, 'bulkUpdatePopularReleaseQualities');

    const summary = await syncPopularNewReleases({
      forceDiscovery: false,
      checkBatchLimit: 10,
      repository: popularReleasesRepository,
      nowMs,
      sharedQualityCache,
    });

    expect(torrentioFetchCalls).toHaveLength(0);
    expect(summary.reusedFromSharedCacheCount).toBe(2);
    expect(summary.newlyReadyCount).toBe(2);
    expect(bulkSpy).toHaveBeenCalledTimes(1);
    expect(bulkSpy.mock.calls[0][0]).toHaveLength(2);
  });

  it('persists discovery timestamp in cron_sync_state across cold starts and skips empty DELETE queries', async () => {
    const supabaseClient = require('../../lib/db/supabaseClient');
    jest.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);

    const nowMs = new Date('2026-12-17T16:00:00.000Z').getTime();
    const deleteCalls: string[] = [];

    jest.spyOn(supabaseClient, 'fetchAllSupabaseRows').mockImplementation(async (tablePath: string) => {
      if (tablePath.startsWith('cron_sync_state')) {
        return [{ key: 'popular_releases_discovery', value: { lastDiscoveryAt: nowMs - 60_000 } }];
      }
      if (tablePath.startsWith('popular_releases')) {
        return [
          {
            imdb_id: 'tt5500777',
            name: 'Active Film',
            year: '2026',
            release_date: '2026-12-01',
            popularity_score: 100,
            has_1080p_plus: true,
            best_quality: '1080p FHD',
            last_checked: new Date(nowMs).toISOString(),
          },
        ];
      }
      return [];
    });

    global.fetch = jest.fn(async (url: string, opts?: any) => {
      if (opts?.method === 'DELETE') {
        deleteCalls.push(url);
      }
      return { ok: true, status: 200, json: async () => [] } as any;
    });

    // Simulate cold start: in-memory lastDiscoveryAt starts at 0
    const { initMemoryCache } = require('../../lib/db/memoryStore');
    initMemoryCache().popularReleasesLastDiscoveryAt = 0;

    const meta = await db.loadPopularReleasesMeta();
    expect(meta.lastDiscoveryAt).toBe(nowMs - 60_000);

    const pruned = await db.pruneExpiredPopularReleases('2026-09-18', '2026-09-18T00:00:00.000Z');
    expect(pruned).toBe(0);
    expect(deleteCalls).toHaveLength(0);
  });

  it('batches curated list additions via addItemsBatch and skips Torrentio for cached movies', async () => {
    const curatedLists = db.getItems ? require('../../server/services/curatedListsService') : null;
    const allCurated = curatedLists.getCuratedLists();
    expect(allCurated.length).toBeGreaterThan(0);
    const sampleList = allCurated[0];
    const firstMovie = sampleList.items[0];

    // Pre-cache first movie as fresh in public.movies
    await db.bulkUpsertMovies([
      {
        id: firstMovie.id,
        name: firstMovie.name,
        year: firstMovie.year,
        poster: firstMovie.poster,
        has1080pPlus: true,
        bestQuality: '4K UHD',
        streamCount: 30,
        lastChecked: new Date().toISOString(),
      },
    ]);

    const user = await db.resolveUser('key_curated_batch', () => ({ email: 'curated_batch@example.com' }));
    const addBatchSpy = jest.spyOn(db, 'addItemsBatch');
    const checkMock = jest.fn().mockResolvedValue({
      has1080pPlus: true,
      bestQuality: '1080p FHD',
      streamCount: 10,
      checkedAt: new Date().toISOString(),
    });

    const result = await addCuratedListToUser(user!.id!, sampleList.id, db, checkMock);

    expect(result.success).toBe(true);
    expect(addBatchSpy).toHaveBeenCalledTimes(1);
    // Pre-cached movie must NOT be checked again via Torrentio
    const checkedIds = checkMock.mock.calls.map((c: any[]) => c[0]);
    expect(checkedIds).not.toContain(firstMovie.id);
    expect(db.getItem(firstMovie.id, user!.id!)?.bestQuality).toBe('4K UHD');
  });
});
