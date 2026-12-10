const mockFetchAllRows = jest.fn();
const mockCallRpc = jest.fn();

jest.mock('../../lib/db/supabaseClient', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  DB_CACHE_TTL_MS: 900000,
  isSupabaseConfigured: () => true,
  getSupabaseHeaders: () => ({}),
  fetchAllSupabaseRows: (...args: unknown[]) => mockFetchAllRows(...args),
  callSupabaseRpc: (...args: unknown[]) => mockCallRpc(...args),
}));

const {
  ensureUserLoaded,
  ensureUserMetaItemLoaded,
  refreshUserFromSupabase,
} = require('../../lib/db/userRefresh');
const { loadCronPendingBatch, loadCronAutoSyncUsers } = require('../../lib/db/cronLoader');
const { initMemoryCache, syncState } = require('../../lib/db/memoryStore');

describe('Targeted Supabase loaders & SQL-filtered cron loaders', () => {
  beforeEach(() => {
    mockFetchAllRows.mockReset();
    mockCallRpc.mockReset();
    const cache = initMemoryCache();
    cache.usersById = {};
    cache.usersByEmail = {};
    cache.users = {};
    cache.authKeyMap = {};
    syncState.supabaseLoaded = false;
  });

  it('ensureUserLoaded fetches only a single user by UUID and caches the result', async () => {
    const uuid = '11111111-2222-3333-4444-555555555555';
    mockFetchAllRows.mockImplementation(async (path: string) => {
      if (path.startsWith('watchlist_users?')) {
        return [{ id: uuid, email: 'alice@example.com', min_quality: '4k' }];
      }
      if (path.startsWith('watchlist_custom_lists?')) {
        return [{ id: 'list-1', user_id: uuid, name: 'Sci-Fi', emoji: '🚀' }];
      }
      return [
        {
          id: 'row-1',
          user_id: uuid,
          imdb_id: 'tt0133093',
          name: 'The Matrix',
          has_1080p_plus: true,
        },
      ];
    });

    const bucket = await ensureUserLoaded(uuid);

    expect(bucket).not.toBeNull();
    expect(bucket.id).toBe(uuid);
    expect(bucket.email).toBe('alice@example.com');
    expect(bucket.settings.minQuality).toBe('4k');
    expect(bucket.items).toHaveLength(1);
    expect(bucket.customLists).toHaveLength(1);
    expect(mockFetchAllRows).toHaveBeenCalledTimes(3);
    expect(mockFetchAllRows.mock.calls[0][0]).toContain(`id=eq.${uuid}`);
    expect(mockFetchAllRows.mock.calls[1][0]).toContain(`user_id=eq.${uuid}`);
    expect(mockFetchAllRows.mock.calls[2][0]).toContain(`user_id=eq.${uuid}`);

    // Second call within TTL hits memory cache with zero Supabase requests
    await ensureUserLoaded(uuid);
    expect(mockFetchAllRows).toHaveBeenCalledTimes(3);
  });

  it('ensureUserLoaded fetches only a single user by email', async () => {
    const uuid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    mockFetchAllRows.mockImplementation(async (path: string) => {
      if (path.startsWith('watchlist_users?')) {
        return [{ id: uuid, email: 'bob@example.com' }];
      }
      return [];
    });

    const bucket = await ensureUserLoaded('Bob@Example.com');

    expect(bucket?.id).toBe(uuid);
    expect(mockFetchAllRows.mock.calls[0][0]).toContain('email=eq.bob%40example.com');
  });

  it('ensureUserMetaItemLoaded fetches only 1 user row and 1 imdb_id row without loading custom lists', async () => {
    const uuid = '33333333-4444-5555-6666-777777777777';
    mockFetchAllRows.mockImplementation(async (path: string) => {
      if (path.startsWith('watchlist_users?')) {
        return [{ id: uuid, email: 'meta@example.com', min_quality: '1080p' }];
      }
      if (path.startsWith('watchlist_items?')) {
        return [
          {
            id: 'row-meta-1',
            user_id: uuid,
            imdb_id: 'tt1375666',
            name: 'Inception',
            has_1080p_plus: true,
          },
        ];
      }
      return [];
    });

    const bucket = await ensureUserMetaItemLoaded(uuid, 'tt1375666');

    expect(bucket?.items).toHaveLength(1);
    expect(bucket?.items[0].id).toBe('tt1375666');
    expect(mockFetchAllRows).toHaveBeenCalledTimes(2);
    expect(mockFetchAllRows.mock.calls[0][0]).toContain(`id=eq.${uuid}`);
    expect(mockFetchAllRows.mock.calls[1][0]).toContain(`user_id=eq.${uuid}`);
    expect(mockFetchAllRows.mock.calls[1][0]).toContain('imdb_id=eq.tt1375666');
    expect(
      mockFetchAllRows.mock.calls.some(([p]) => String(p).includes('watchlist_custom_lists'))
    ).toBe(false);
  });

  it('loadCronPendingBatch calls get_cron_pending_batch RPC and hydrates user notification settings without full table scans', async () => {
    const uuid = '22222222-3333-4444-5555-666666666666';
    mockCallRpc.mockResolvedValueOnce([
      {
        user_id: uuid,
        user_email: 'cron@example.com',
        min_quality: '4k',
        min_audio: 'atmos',
        notifications_enabled: true,
        telegram_notifications_enabled: true,
        telegram_chat_id: '123456789',
        item_row_id: 'row-cron-1',
        imdb_id: 'tt9999999',
        name: 'Pending Movie',
        is_watched: false,
        has_1080p_plus: true,
        best_quality: '1080p FHD',
        custom_lists: ['list-1'],
      },
    ]);

    const entries = await loadCronPendingBatch(30);

    expect(mockCallRpc).toHaveBeenCalledWith('get_cron_pending_batch', { p_batch_limit: 30 });
    expect(mockFetchAllRows).not.toHaveBeenCalled();
    expect(entries).toHaveLength(1);
    expect(entries[0].userId).toBe(uuid);
    expect(entries[0].item.id).toBe('tt9999999');
    expect(entries[0].item.customLists).toEqual(['list-1']);

    const cache = initMemoryCache();
    expect(cache.usersById[uuid].settings.minQuality).toBe('4k');
    expect(cache.usersById[uuid].settings.telegramChatId).toBe('123456789');
  });

  it('loadCronAutoSyncUsers filters watchlist_users by auto_sync_watched=eq.true and queries items with user_id=in.(...)', async () => {
    const uuid = '44444444-5555-6666-7777-888888888888';
    mockFetchAllRows.mockImplementation(async (path: string) => {
      if (path.startsWith('watchlist_users?')) {
        return [
          {
            id: uuid,
            email: 'sync@example.com',
            stremio_auth_key: 'plain_or_legacy_auth_key',
            auto_sync_watched: true,
            sync_previously_watched: false,
          },
        ];
      }
      if (path.startsWith('watchlist_items?')) {
        return [
          {
            id: 'row-sync-1',
            user_id: uuid,
            imdb_id: 'tt0133093',
            name: 'The Matrix',
            is_watched: false,
          },
        ];
      }
      return [];
    });

    const users = await loadCronAutoSyncUsers();

    expect(users).toHaveLength(1);
    expect(users[0].id).toBe(uuid);
    expect(users[0].authKey).toBe('plain_or_legacy_auth_key');
    expect(mockFetchAllRows).toHaveBeenCalledTimes(2);
    expect(mockFetchAllRows.mock.calls[0][0]).toContain(
      'auto_sync_watched=eq.true&stremio_auth_key=not.is.null'
    );
    expect(mockFetchAllRows.mock.calls[1][0]).toContain(`user_id=in.(${uuid})`);
    expect(mockFetchAllRows.mock.calls[1][0]).toContain('is_watched=eq.false');
  });

  it('refreshUserFromSupabase fetches only the requested user rows and throttles repeats', async () => {
    const bucket = {
      id: 'user-1',
      email: 'a@b.c',
      settings: {},
      items: [],
      customLists: [],
      _loadedFull: true,
    };
    const cache = initMemoryCache();
    cache.usersById['user-1'] = bucket;
    cache.users['user-1'] = bucket;

    mockFetchAllRows.mockImplementation(async (path: string) => {
      if (path.startsWith('watchlist_custom_lists')) {
        return [{ id: 'l1', user_id: 'user-1', name: 'Favs', emoji: '⭐' }];
      }
      return [
        {
          id: 'row1',
          user_id: 'user-1',
          imdb_id: 'tt0000001',
          name: 'Movie',
          has_1080p_plus: true,
        },
      ];
    });

    const result = await refreshUserFromSupabase('user-1');

    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe('tt0000001');
    expect(result.customLists[0].name).toBe('Favs');
    for (const [path] of mockFetchAllRows.mock.calls) {
      expect(path).toContain('user_id=eq.user-1');
    }

    const callsAfterFirst = mockFetchAllRows.mock.calls.length;
    await refreshUserFromSupabase('user-1');
    expect(mockFetchAllRows.mock.calls.length).toBe(callsAfterFirst);
  });

  it('keeps cached items when Supabase returns an error', async () => {
    const existing = { id: 'tt1', name: 'Keep' };
    const bucket = {
      id: 'user-3',
      email: 'k@k.k',
      settings: {},
      items: [existing],
      customLists: [],
      _loadedFull: true,
    };
    const cache = initMemoryCache();
    cache.usersById['user-3'] = bucket;
    cache.users['user-3'] = bucket;
    mockFetchAllRows.mockResolvedValue(null);

    const result = await refreshUserFromSupabase('user-3');

    expect(result.items).toEqual([existing]);
  });
});
