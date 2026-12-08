const { isSupabaseConfigured, fetchAllSupabaseRows } = require('./supabaseClient');
const { syncState, findUserBucket } = require('./memoryStore');
const { rowToItem } = require('./itemMapper');

const USER_REFRESH_MIN_INTERVAL_MS = 5000;
const lastUserRefreshAt = new Map();

const ITEM_COLUMNS =
  'id,user_id,imdb_id,name,year,poster,added_at,has_1080p_plus,best_quality,has_atmos,audio_format,stream_count,last_checked,ready_at,notified_at,is_watched,watched_at,custom_lists';
const ITEM_COLUMNS_LEGACY = ITEM_COLUMNS.replace(',notified_at', '');

function rowToCustomList(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    emoji: row.emoji || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Cheap alternative to a forced full sync: re-reads ONLY one user's items and custom lists
 * (a few KB) so serverless instances see fresh data without downloading the whole database.
 * Falls back to the cached full load when the cache is cold.
 */
async function refreshUserFromSupabase(userId) {
  if (!isSupabaseConfigured() || !userId) return null;
  if (!syncState.supabaseLoaded) {
    // Lazy require avoids a circular dependency with syncStore.
    return require('./syncStore').ensureLoaded();
  }

  const bucket = findUserBucket(userId);
  if (!bucket || !bucket.id) return null;

  const now = Date.now();
  if (now - (lastUserRefreshAt.get(bucket.id) || 0) < USER_REFRESH_MIN_INTERVAL_MS) return bucket;
  lastUserRefreshAt.set(bucket.id, now);

  try {
    const uid = encodeURIComponent(bucket.id);
    const itemsPath = (cols) =>
      `watchlist_items?user_id=eq.${uid}&select=${cols}&order=added_at.desc`;
    const [listsRows, itemRowsRaw] = await Promise.all([
      fetchAllSupabaseRows(
        `watchlist_custom_lists?user_id=eq.${uid}&select=id,user_id,name,emoji,created_at,updated_at&order=created_at.asc`
      ),
      fetchAllSupabaseRows(itemsPath(ITEM_COLUMNS)),
    ]);
    const itemRows =
      itemRowsRaw === null ? await fetchAllSupabaseRows(itemsPath(ITEM_COLUMNS_LEGACY)) : itemRowsRaw;
    if (!Array.isArray(itemRows) || !Array.isArray(listsRows)) return bucket;

    const items = [];
    for (const row of itemRows) {
      const item = rowToItem(row);
      if (!items.some((i) => i.id === item.id)) items.push(item);
    }
    bucket.items = items;
    bucket.customLists = listsRows.map(rowToCustomList);
  } catch (err) {
    console.warn(`[Supabase] Per-user refresh failed for ${bucket.id}:`, err.message);
  }
  return bucket;
}

module.exports = { refreshUserFromSupabase };
