jest.mock('../../lib/db', () => ({
  isSupabaseConfigured: jest.fn().mockReturnValue(false),
  ensureLoaded: jest.fn().mockResolvedValue(true),
  loadCronPendingBatch: jest.fn(),
  loadCronAutoSyncUsers: jest.fn(),
  getAllUsers: jest.fn().mockReturnValue([]),
  getAllUsersItems: jest.fn().mockReturnValue([]),
  getItems: jest.fn().mockReturnValue([]),
  getSettings: jest.fn().mockReturnValue({}),
  getUserQualityCriteria: jest.fn().mockReturnValue({ minQuality: '1080p', minAudio: 'any' }),
  isItemReady: jest.fn((item: any) => Boolean(item?.has1080pPlus)),
  updateItem: jest.fn(async (_id: string, patch: any) => ({ ...patch })),
  syncWatchedWithStremio: jest.fn().mockResolvedValue({ count: 0 }),
}));

jest.mock('../../lib/stremioAuth', () => ({
  getUserInfo: jest.fn(),
  saveAccountWatchlist: jest.fn().mockResolvedValue(true),
}));

jest.mock('../../lib/qualityChecker', () => ({
  checkMovieQuality: jest.fn(),
}));

jest.mock('../../server/services/notificationOperationService', () => ({
  notificationOperationService: {
    notifyMovieReady: jest.fn().mockResolvedValue({ sent: false }),
  },
}));

const db = require('../../lib/db');
const { checkMovieQuality } = require('../../lib/qualityChecker');
const {
  runBackgroundCheck,
  triggerUserOnDemandSync,
  syncAddonUrlWithAccount,
  userSyncThrottle,
} = require('../../server/utils/requestContext');
const stremioAuth = require('../../lib/stremioAuth');
const { isItemUnreleased } = require('../../lib/db/qualityEvaluator');

describe('Background quality check rotation & reliability', () => {
  const originalVercel = process.env.VERCEL;

  beforeEach(() => {
    jest.clearAllMocks();
    userSyncThrottle.clear();
    db.isSupabaseConfigured.mockReturnValue(false);
    db.ensureLoaded.mockResolvedValue(true);
    db.loadCronPendingBatch.mockResolvedValue([]);
    db.loadCronAutoSyncUsers.mockResolvedValue([]);
    db.getAllUsers.mockReturnValue([]);
    db.getAllUsersItems.mockReturnValue([]);
    db.getItems.mockReturnValue([]);
    db.getSettings.mockReturnValue({});
    db.getUserQualityCriteria.mockReturnValue({ minQuality: '1080p', minAudio: 'any' });
    db.isItemReady.mockImplementation((item: any) => Boolean(item?.has1080pPlus));
    db.updateItem.mockImplementation(async (id: string, patch: any) => ({ id, ...patch }));
  });

  afterAll(() => {
    if (originalVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = originalVercel;
    }
  });

  test('runBackgroundCheck forces Supabase reload and checks more than 5 unique movies on Vercel', async () => {
    process.env.VERCEL = '1';

    const pendingEntries = Array.from({ length: 12 }, (_, idx) => ({
      userId: 'user-1',
      item: {
        id: `tt00000${String(idx + 1).padStart(2, '0')}`,
        type: 'movie',
        name: `Movie ${idx + 1}`,
        year: '2026',
        has1080pPlus: false,
        bestQuality: 'CAM / Theater Rip',
        streamCount: 5,
        isWatched: false,
        lastChecked: new Date(Date.UTC(2026, 10, 20, idx)).toISOString(),
      },
    }));

    db.getAllUsersItems.mockReturnValue(pendingEntries);
    checkMovieQuality.mockResolvedValue({
      has1080pPlus: true,
      isReady: true,
      bestQuality: '4K UHD',
      hasAtmos: false,
      audioFormat: 'DDP 5.1',
      streamCount: 16,
      count1080pPlus: 8,
      checkedAt: new Date().toISOString(),
    });

    const summary = await runBackgroundCheck();

    expect(db.ensureLoaded).toHaveBeenCalledWith(true);
    expect(summary.uniqueCheckedCount).toBe(12);
    expect(summary.newlyReadyCount).toBe(12);
    expect(checkMovieQuality).toHaveBeenCalledTimes(12);
  });

  test('runBackgroundCheck prioritizes by oldest lastChecked across all users sharing a movie', async () => {
    process.env.VERCEL = '1';

    const entries = [
      // First entry for tt_shared has a newer timestamp, second has an older timestamp
      {
        userId: 'user-recent',
        item: {
          id: 'tt_shared',
          name: 'Shared Movie',
          year: '2026',
          has1080pPlus: false,
          isWatched: false,
          lastChecked: '2026-11-24T12:00:00.000Z',
        },
      },
      {
        userId: 'user-stale',
        item: {
          id: 'tt_shared',
          name: 'Shared Movie',
          year: '2026',
          has1080pPlus: false,
          isWatched: false,
          lastChecked: '2026-11-20T00:00:00.000Z',
        },
      },
      {
        userId: 'user-other',
        item: {
          id: 'tt_middle',
          name: 'Middle Movie',
          year: '2026',
          has1080pPlus: false,
          isWatched: false,
          lastChecked: '2026-11-22T00:00:00.000Z',
        },
      },
    ];

    db.getAllUsersItems.mockReturnValue(entries);
    const checkedOrder: string[] = [];
    checkMovieQuality.mockImplementation(async (id: string) => {
      checkedOrder.push(id);
      return {
        has1080pPlus: false,
        isReady: false,
        bestQuality: 'CAM / Theater Rip',
        streamCount: 4,
        checkedAt: new Date().toISOString(),
      };
    });

    await runBackgroundCheck();

    expect(checkedOrder[0]).toBe('tt_shared');
    // Both users sharing tt_shared must be updated
    expect(db.updateItem).toHaveBeenCalledWith('tt_shared', expect.any(Object), 'user-recent');
    expect(db.updateItem).toHaveBeenCalledWith('tt_shared', expect.any(Object), 'user-stale');
  });

  test('runBackgroundCheck does not overwrite existing movie status on transient Check Error', async () => {
    db.getAllUsersItems.mockReturnValue([
      {
        userId: 'user-1',
        item: {
          id: 'tt29611136',
          name: 'Wicker',
          year: '2026',
          has1080pPlus: false,
          bestQuality: 'CAM / Theater Rip',
          streamCount: 7,
          isWatched: false,
          lastChecked: '2026-11-23T06:49:38.390Z',
        },
      },
    ]);

    checkMovieQuality.mockResolvedValue({
      error: 'Torrentio responded with status 522',
      has1080pPlus: false,
      isReady: false,
      bestQuality: 'Check Error',
      streamCount: 0,
      checkedAt: new Date().toISOString(),
    });

    const summary = await runBackgroundCheck();

    expect(summary.uniqueCheckedCount).toBe(1);
    expect(db.updateItem).not.toHaveBeenCalled();
  });

  test('triggerUserOnDemandSync sorts pending items by oldest lastChecked and updates non-ready items to advance rotation', async () => {
    const items = [
      {
        id: 'tt_newest',
        name: 'Newest Added',
        year: '2026',
        has1080pPlus: false,
        isWatched: false,
        lastChecked: '2026-11-24T12:00:00.000Z',
      },
      {
        id: 'tt_newer_2',
        name: 'Newer 2',
        year: '2026',
        has1080pPlus: false,
        isWatched: false,
        lastChecked: '2026-11-24T11:00:00.000Z',
      },
      {
        id: 'tt_newer_3',
        name: 'Newer 3',
        year: '2026',
        has1080pPlus: false,
        isWatched: false,
        lastChecked: '2026-11-24T10:00:00.000Z',
      },
      {
        id: 'tt_newer_4',
        name: 'Newer 4',
        year: '2026',
        has1080pPlus: false,
        isWatched: false,
        lastChecked: '2026-11-24T09:00:00.000Z',
      },
      {
        id: 'tt_newer_5',
        name: 'Newer 5',
        year: '2026',
        has1080pPlus: false,
        isWatched: false,
        lastChecked: '2026-11-24T08:00:00.000Z',
      },
      {
        id: 'tt29611136',
        name: 'Wicker',
        year: '2026',
        has1080pPlus: false,
        isWatched: false,
        lastChecked: '2026-11-23T06:49:38.390Z',
      },
    ];

    db.getItems.mockReturnValue(items);
    checkMovieQuality.mockImplementation(async (id: string) => ({
      has1080pPlus: id === 'tt29611136',
      isReady: id === 'tt29611136',
      bestQuality: id === 'tt29611136' ? '4K UHD' : 'CAM / Theater Rip',
      streamCount: id === 'tt29611136' ? 16 : 7,
      checkedAt: new Date().toISOString(),
    }));

    triggerUserOnDemandSync('auth-key', 'user-1');

    // Wait for async IIFE microtasks to finish
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));

    const checkedIds = checkMovieQuality.mock.calls.map((call: any[]) => call[0]);
    expect(checkedIds).toContain('tt29611136');
    expect(checkedIds).not.toContain('tt_newest');
    // All 5 checked items should have their lastChecked updated so rotation advances
    expect(db.updateItem).toHaveBeenCalledTimes(5);
  });

  test('runBackgroundCheck runs quality checks before watched sync so slow watched sync cannot starve checks', async () => {
    const callOrder: string[] = [];

    db.getAllUsers.mockReturnValue([
      { id: 'user-1', email: 'test@example.com', authKey: 'key-1', settings: { autoSyncWatched: true } },
    ]);
    db.getAllUsersItems.mockReturnValue([
      {
        userId: 'user-1',
        item: {
          id: 'tt29611136',
          name: 'Wicker',
          year: '2026',
          has1080pPlus: false,
          isWatched: false,
          lastChecked: '2026-11-23T06:49:38.390Z',
        },
      },
    ]);

    checkMovieQuality.mockImplementation(async () => {
      callOrder.push('checkMovieQuality');
      return {
        has1080pPlus: true,
        isReady: true,
        bestQuality: '4K UHD',
        streamCount: 16,
        checkedAt: new Date().toISOString(),
      };
    });

    db.syncWatchedWithStremio.mockImplementation(async () => {
      callOrder.push('syncWatchedWithStremio');
      return { count: 0 };
    });

    await runBackgroundCheck();

    expect(callOrder).toEqual(['checkMovieQuality', 'syncWatchedWithStremio']);
  });

  test('isItemUnreleased does not misclassify Check Error as Unreleased', () => {
    expect(
      isItemUnreleased({
        has1080pPlus: false,
        streamCount: 0,
        bestQuality: 'Check Error',
        isWatched: false,
      })
    ).toBe(false);
  });

  test('runBackgroundCheck uses SQL-filtered cron loaders when Supabase is configured and never calls ensureLoaded', async () => {
    process.env.VERCEL = '1';
    db.isSupabaseConfigured.mockReturnValue(true);
    db.loadCronPendingBatch.mockResolvedValue([
      {
        userId: 'user-sql-1',
        item: {
          id: 'tt7777777',
          type: 'movie',
          name: 'Targeted Movie',
          year: '2026',
          has1080pPlus: false,
          isWatched: false,
          lastChecked: null,
        },
      },
    ]);
    db.loadCronAutoSyncUsers.mockResolvedValue([
      {
        id: 'user-sync-1',
        email: 'sync@example.com',
        authKey: 'auth-sync-1',
        settings: { autoSyncWatched: true },
      },
    ]);
    checkMovieQuality.mockResolvedValue({
      has1080pPlus: true,
      isReady: true,
      bestQuality: '1080p FHD',
      streamCount: 9,
      checkedAt: new Date().toISOString(),
    });

    const summary = await runBackgroundCheck();

    expect(db.ensureLoaded).not.toHaveBeenCalled();
    expect(db.loadCronPendingBatch).toHaveBeenCalledWith(30);
    expect(db.loadCronAutoSyncUsers).toHaveBeenCalledTimes(1);
    expect(summary.uniqueCheckedCount).toBe(1);
    expect(summary.syncedUsersCount).toBe(1);
  });

  test('syncAddonUrlWithAccount skips localhost origins and degraded Supabase configs without overwriting cloud backup', async () => {
    const saveMock = stremioAuth.saveAccountWatchlist as jest.Mock;
    saveMock.mockClear();
    const savedSupabaseUrl = process.env.SUPABASE_URL;

    try {
      await syncAddonUrlWithAccount('auth_1', 'http://localhost:7000', 'u_1');
      await syncAddonUrlWithAccount('auth_1', 'http://127.0.0.1:5173', 'u_1');
      expect(saveMock).not.toHaveBeenCalled();

      process.env.SUPABASE_URL = 'https://example.supabase.co';
      db.isSupabaseConfigured.mockReturnValue(false);
      await syncAddonUrlWithAccount('auth_1', 'https://stremiowatchlist.vercel.app', 'u_1');
      expect(saveMock).not.toHaveBeenCalled();

      db.isSupabaseConfigured.mockReturnValue(true);
      await syncAddonUrlWithAccount('auth_1', 'https://stremiowatchlist.vercel.app', 'u_1');
      expect(saveMock).toHaveBeenCalledTimes(1);
    } finally {
      if (savedSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = savedSupabaseUrl;
    }
  });

  test('runBackgroundCheck batches movie writes into 1 bulkUpsertMovies call and 1 bulkMarkItemsNotified call across multiple users', async () => {
    const { notificationOperationService } = require('../../server/services/notificationOperationService');
    (notificationOperationService.notifyMovieReady as jest.Mock).mockResolvedValue({
      sent: true,
      notifiedAt: '2026-12-17T16:00:00.000Z',
    });

    db.bulkUpsertMovies = jest.fn().mockResolvedValue({ upsertedCount: 2 });
    db.bulkMarkItemsNotified = jest.fn().mockResolvedValue({ updatedCount: 4 });

    try {
      db.getAllUsersItems.mockReturnValue([
        { userId: 'u1', item: { id: 'tt0000101', name: 'Film 1', year: '2026', has1080pPlus: false, isWatched: false } },
        { userId: 'u2', item: { id: 'tt0000101', name: 'Film 1', year: '2026', has1080pPlus: false, isWatched: false } },
        { userId: 'u3', item: { id: 'tt0000101', name: 'Film 1', year: '2026', has1080pPlus: false, isWatched: false } },
        { userId: 'u4', item: { id: 'tt0000102', name: 'Film 2', year: '2026', has1080pPlus: false, isWatched: false } },
      ]);

      checkMovieQuality.mockResolvedValue({
        has1080pPlus: true,
        isReady: true,
        bestQuality: '4K UHD',
        streamCount: 15,
        checkedAt: '2026-12-17T16:00:00.000Z',
      });

      const summary = await runBackgroundCheck();

      expect(checkMovieQuality).toHaveBeenCalledTimes(2);
      expect(db.bulkUpsertMovies).toHaveBeenCalledTimes(1);
      expect(db.bulkUpsertMovies.mock.calls[0][0]).toHaveLength(2);
      expect(db.updateItem).not.toHaveBeenCalled();
      expect(db.bulkMarkItemsNotified).toHaveBeenCalledTimes(1);
      expect(db.bulkMarkItemsNotified.mock.calls[0][0]).toHaveLength(4);
      expect(summary.bulkMoviesUpsertedCount).toBe(2);
      expect(summary.notificationsSentCount).toBe(4);
    } finally {
      delete db.bulkUpsertMovies;
      delete db.bulkMarkItemsNotified;
    }
  });
});
