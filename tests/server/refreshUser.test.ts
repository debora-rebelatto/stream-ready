const mockFetchAllRows = jest.fn();

jest.mock('../../lib/db/supabaseClient', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  DB_CACHE_TTL_MS: 900000,
  isSupabaseConfigured: () => true,
  getSupabaseHeaders: () => ({}),
  fetchAllSupabaseRows: (...args: unknown[]) => mockFetchAllRows(...args),
}));

const {
  ensureUserLoaded,
  refreshUserFromSupabase,
  ensureCronLoaded,
} = require('../../lib/db/userRefresh');
const { initMemoryCache, syncState } = require('../../lib/db/memoryStore');

describe('Targeted Supabase loaders (egress reduction)', () => {
  beforeEach(() => {
    mockFetchAllRows.mockReset();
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
      return [{ id: 'row-1', user_id: uuid, imdb_id: 'tt0133093', name: 'The Matrix', has_1080p_plus: true }];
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

  it('ensureCronLoaded fetches users and ONLY unwatched items (skipping watched rows and custom lists)', async () => {
    const uuid = '22222222-3333-4444-5555-666666666666';
    mockFetchAllRows.mockImplementation(async (path: string) => {
      if (path.startsWith('watchlist_users?')) {
        return [{ id: uuid, email: 'cron@example.com', min_quality: '1080p' }];
      }
      if (path.startsWith('watchlist_items?')) {
        return [{ id: 'r1', user_id: uuid, imdb_id: 'tt9999999', name: 'Pending Movie', is_watched: false }];
      }
      return [];
    });

    const cache = await ensureCronLoaded();

    expect(mockFetchAllRows).toHaveBeenCalledTimes(2);
    expect(mockFetchAllRows.mock.calls[1][0]).toContain('is_watched=eq.false');
    expect(cache.usersById[uuid].items).toHaveLength(1);
    expect(cache.usersById[uuid]._loadedFull).toBe(false);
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
      return [{ id: 'row1', user_id: 'user-1', imdb_id: 'tt0000001', name: 'Movie', has_1080p_plus: true }];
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
