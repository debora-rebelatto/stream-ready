const { decryptText } = require('../crypto');
const {
  isSupabaseConfigured,
  fetchAllSupabaseRows,
  callSupabaseRpc,
} = require('./supabaseClient');
const {
  DEFAULT_SETTINGS,
  normalizeKey,
  isUserAdmin,
  initMemoryCache,
  findUserBucket,
} = require('./memoryStore');
const { rowToItem } = require('./itemMapper');
const { mapRowToNotificationSettings } = require('./notificationSettingsHelper');

const USER_COLUMNS =
  'id,email,is_admin,created_at,stremio_auth_key,min_quality,min_audio,auto_sync_watched,track_watchlist_watched,sync_previously_watched,onboarding_completed,notifications_enabled,discord_webhook_url,discord_notifications_enabled,telegram_chat_id,telegram_notifications_enabled,email_notifications_enabled,notification_email';
const USER_COLUMNS_LEGACY =
  'id,email,is_admin,created_at,stremio_auth_key,min_quality,min_audio,auto_sync_watched,track_watchlist_watched,sync_previously_watched,onboarding_completed';

const ITEM_COLUMNS =
  'id,user_id,imdb_id,name,year,poster,added_at,has_1080p_plus,best_quality,has_atmos,audio_format,stream_count,last_checked,ready_at,notified_at,is_watched,watched_at,custom_lists';
const ITEM_COLUMNS_LEGACY = ITEM_COLUMNS.replace(',notified_at', '');

function upsertItemInBucket(bucket, item) {
  if (!bucket || !item || !item.id) return;
  const idx = bucket.items.findIndex((i) => i.id === item.id);
  if (idx >= 0) {
    bucket.items[idx] = item;
  } else {
    bucket.items.push(item);
  }
}

function hydrateBucketFromCronRow(row) {
  const userId = row.user_id;
  if (!userId) return null;
  const email = normalizeKey(row.user_email || '');
  const cache = initMemoryCache();
  let bucket = findUserBucket(userId) || (email ? findUserBucket(email) : null);

  if (!bucket) {
    bucket = {
      id: userId,
      email,
      isAdmin: false,
      createdAt: null,
      settings: { ...DEFAULT_SETTINGS },
      items: [],
      customLists: [],
      _loadedFull: false,
    };
  }

  bucket.id = userId;
  if (email) bucket.email = email;
  bucket.settings = {
    ...DEFAULT_SETTINGS,
    ...(bucket.settings || {}),
    minQuality: row.min_quality || '1080p',
    minAudio: row.min_audio || 'any',
    ...mapRowToNotificationSettings(row, decryptText),
  };

  cache.usersById[userId] = bucket;
  cache.users[userId] = bucket;
  if (email) {
    cache.usersByEmail[email] = bucket;
    cache.users[email] = bucket;
  }
  return bucket;
}

/**
 * Fetches only the batch of least-recently-checked pending movies (and owning user settings)
 * computed inside Postgres via get_cron_pending_batch(p_batch_limit).
 */
async function loadCronPendingBatch(batchLimit = 30) {
  if (!isSupabaseConfigured()) return null;

  const rows = await callSupabaseRpc('get_cron_pending_batch', {
    p_batch_limit: batchLimit,
  });
  if (!Array.isArray(rows)) return null;

  const entries = [];
  for (const row of rows) {
    const bucket = hydrateBucketFromCronRow(row);
    if (!bucket) continue;
    const item = rowToItem({
      ...row,
      id: row.item_row_id || row.id,
    });
    upsertItemInBucket(bucket, item);
    entries.push({ userId: bucket.id, userEmail: bucket.email, item });
  }
  return entries;
}

function buildBucketForAutoSync(u) {
  const cache = initMemoryCache();
  const email = normalizeKey(u.email);
  const decryptedKey = u.stremio_auth_key ? decryptText(u.stremio_auth_key) : null;
  const existing = findUserBucket(u.id);
  const bucket = existing || {
    id: u.id,
    email,
    isAdmin: false,
    createdAt: u.created_at || null,
    settings: { ...DEFAULT_SETTINGS },
    items: [],
    customLists: [],
    _loadedFull: false,
  };

  bucket.id = u.id;
  bucket.email = email;
  bucket.isAdmin = isUserAdmin(u);
  bucket.createdAt = u.created_at || bucket.createdAt || null;
  bucket.settings = {
    ...DEFAULT_SETTINGS,
    ...(bucket.settings || {}),
    stremioAuthKey: decryptedKey,
    minQuality: u.min_quality || '1080p',
    minAudio: u.min_audio || 'any',
    autoSyncWatched: Boolean(u.auto_sync_watched),
    trackWatchlistWatched: u.track_watchlist_watched !== false,
    syncPreviouslyWatched: Boolean(u.sync_previously_watched),
    onboardingCompleted: Boolean(u.onboarding_completed),
    ...mapRowToNotificationSettings(u, decryptText),
  };

  cache.usersById[u.id] = bucket;
  cache.users[u.id] = bucket;
  if (email) {
    cache.usersByEmail[email] = bucket;
    cache.users[email] = bucket;
  }
  if (decryptedKey) {
    cache.authKeyMap[decryptedKey] = bucket;
  }
  return { bucket, decryptedKey };
}

async function fetchItemsForUserIds(userIds, unwatchedOnly) {
  if (!Array.isArray(userIds) || userIds.length === 0) return [];
  const chunkSize = 50;
  const allRows = [];
  for (let i = 0; i < userIds.length; i += chunkSize) {
    const chunk = userIds.slice(i, i + chunkSize).map((id) => encodeURIComponent(id));
    const inClause = `user_id=in.(${chunk.join(',')})`;
    const watchedClause = unwatchedOnly ? '&is_watched=eq.false' : '';
    let rows = await fetchAllSupabaseRows(
      `watchlist_items?${inClause}${watchedClause}&select=${ITEM_COLUMNS}&order=added_at.desc`
    );
    if (rows === null) {
      rows = await fetchAllSupabaseRows(
        `watchlist_items?${inClause}${watchedClause}&select=${ITEM_COLUMNS_LEGACY}&order=added_at.desc`
      );
    }
    if (Array.isArray(rows)) {
      allRows.push(...rows);
    }
  }
  return allRows;
}

/**
 * Fetches ONLY users who enabled auto_sync_watched (filtered in SQL) and their relevant items.
 */
async function loadCronAutoSyncUsers() {
  if (!isSupabaseConfigured()) return [];

  const filter = 'auto_sync_watched=eq.true&stremio_auth_key=not.is.null';
  let uRows = await fetchAllSupabaseRows(`watchlist_users?${filter}&select=${USER_COLUMNS}`);
  if (uRows === null) {
    uRows = await fetchAllSupabaseRows(`watchlist_users?${filter}&select=${USER_COLUMNS_LEGACY}`);
  }
  if (!Array.isArray(uRows) || uRows.length === 0) return [];

  const users = [];
  const unwatchedOnlyIds = [];
  const fullHistoryIds = [];

  for (const u of uRows) {
    if (!u.id || !u.email) continue;
    const { bucket, decryptedKey } = buildBucketForAutoSync(u);
    if (!decryptedKey) continue;

    if (bucket.settings.syncPreviouslyWatched) {
      fullHistoryIds.push(u.id);
    } else {
      unwatchedOnlyIds.push(u.id);
    }

    users.push({
      id: bucket.id,
      email: bucket.email,
      authKey: decryptedKey,
      settings: bucket.settings,
    });
  }

  const [unwatchedRows, fullRows] = await Promise.all([
    fetchItemsForUserIds(unwatchedOnlyIds, true),
    fetchItemsForUserIds(fullHistoryIds, false),
  ]);

  const bucketItemsReset = new Set();
  for (const row of [...unwatchedRows, ...fullRows]) {
    const bucket = findUserBucket(row.user_id);
    if (!bucket) continue;
    if (!bucketItemsReset.has(bucket.id)) {
      bucket.items = [];
      bucketItemsReset.add(bucket.id);
    }
    const item = rowToItem(row);
    if (!bucket.items.some((i) => i.id === item.id)) {
      bucket.items.push(item);
    }
  }

  return users;
}

module.exports = {
  loadCronPendingBatch,
  loadCronAutoSyncUsers,
};
