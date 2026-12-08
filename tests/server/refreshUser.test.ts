const mockFetchAllRows = jest.fn();

jest.mock('../../lib/db/supabaseClient', () => ({
  SUPABASE_URL: 'https://example.supabase.co',
  DB_CACHE_TTL_MS: 900000,
  isSupabaseConfigured: () => true,
  getSupabaseHeaders: () => ({}),
  fetchAllSupabaseRows: (...args: unknown[]) => mockFetchAllRows(...args),
}));

const { refreshUserFromSupabase } = require('../../lib/db/userRefresh');
const { initMemoryCache, syncState } = require('../../lib/db/memoryStore');

describe('refreshUserFromSupabase (egress-saving per-user refresh)', () => {
  beforeEach(() => {
    mockFetchAllRows.mockReset();
    const cache = initMemoryCache();
    cache.usersById = {};
    cache.usersByEmail = {};
    cache.users = {};
    syncState.supabaseLoaded = true;
  });

  it('fetches only the requested user rows and never the whole tables', async () => {
    const bucket = { id: 'user-1', email: 'a@b.c', settings: {}, items: [], customLists: [] };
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
  });

  it('throttles repeated refreshes of the same user', async () => {
    const bucket = { id: 'user-2', email: 'x@y.z', settings: {}, items: [], customLists: [] };
    const cache = initMemoryCache();
    cache.usersById['user-2'] = bucket;
    cache.users['user-2'] = bucket;
    mockFetchAllRows.mockResolvedValue([]);

    await refreshUserFromSupabase('user-2');
    const callsAfterFirst = mockFetchAllRows.mock.calls.length;
    await refreshUserFromSupabase('user-2');

    expect(mockFetchAllRows.mock.calls.length).toBe(callsAfterFirst);
  });

  it('keeps cached items when Supabase returns an error', async () => {
    const existing = { id: 'tt1', name: 'Keep' };
    const bucket = { id: 'user-3', email: 'k@k.k', settings: {}, items: [existing], customLists: [] };
    const cache = initMemoryCache();
    cache.usersById['user-3'] = bucket;
    cache.users['user-3'] = bucket;
    mockFetchAllRows.mockResolvedValue(null);

    const result = await refreshUserFromSupabase('user-3');

    expect(result.items).toEqual([existing]);
  });
});
