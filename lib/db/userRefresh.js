const { decryptText } = require('../crypto');
const {
  DB_CACHE_TTL_MS,
  isSupabaseConfigured,
  fetchAllSupabaseRows,
} = require('./supabaseClient');
const {
  DEFAULT_SETTINGS,
  normalizeKey,
  isUserAdmin,
  initMemoryCache,
  findUserBucket,
} = require('./memoryStore');
const { cleanImdbId, rowToItem } = require('./itemMapper');
const { mapRowToNotificationSettings } = require('./notificationSettingsHelper');

const USER_REFRESH_MIN_INTERVAL_MS = 5000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const lastUserRefreshAt = new Map();
const inFlightUserLoads = new Map();

const USER_COLUMNS =
  'id,email,is_admin,created_at,stremio_auth_key,min_quality,min_audio,auto_sync_watched,track_watchlist_watched,sync_previously_watched,onboarding_completed,notifications_enabled,discord_webhook_url,discord_notifications_enabled,telegram_chat_id,telegram_notifications_enabled,email_notifications_enabled,notification_email';
const USER_COLUMNS_LEGACY =
  'id,email,is_admin,created_at,stremio_auth_key,min_quality,min_audio,auto_sync_watched,track_watchlist_watched,sync_previously_watched,onboarding_completed';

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

function buildBucketFromUserRow(u, existingBucket = null) {
  const userUuid = u.id;
  const email = normalizeKey(u.email);
  const decryptedKey = u.stremio_auth_key ? decryptText(u.stremio_auth_key) : null;
  const bucket = existingBucket || {
    id: userUuid,
    email,
    isAdmin: false,
    createdAt: null,
    settings: { ...DEFAULT_SETTINGS },
    items: [],
    customLists: [],
  };

  bucket.id = userUuid;
  bucket.email = email;
  bucket.isAdmin = isUserAdmin(u);
  bucket.createdAt = u.created_at || bucket.createdAt || null;
  bucket.settings = {
    stremioAuthKey: decryptedKey,
    minQuality: u.min_quality || '1080p',
    minAudio: u.min_audio || 'any',
    autoSyncWatched: Boolean(u.auto_sync_watched),
    trackWatchlistWatched: u.track_watchlist_watched !== false,
    syncPreviouslyWatched: Boolean(u.sync_previously_watched),
    onboardingCompleted: Boolean(u.onboarding_completed),
    ...mapRowToNotificationSettings(u, decryptText),
  };

  const cache = initMemoryCache();
  cache.usersById[userUuid] = bucket;
  if (email) cache.usersByEmail[email] = bucket;
  cache.users[userUuid] = bucket;
  if (email) cache.users[email] = bucket;
  if (decryptedKey) cache.authKeyMap[decryptedKey] = bucket;
  return bucket;
}

async function fetchUserRowByIdentifier(identifier) {
  const trimmed = String(identifier || '').trim();
  if (!trimmed) return null;

  let filter = '';
  if (UUID_REGEX.test(trimmed)) {
    filter = `id=eq.${encodeURIComponent(trimmed)}`;
  } else if (trimmed.includes('@')) {
    filter = `email=eq.${encodeURIComponent(normalizeKey(trimmed))}`;
  } else {
    return null;
  }

  let rows = await fetchAllSupabaseRows(`watchlist_users?${filter}&select=${USER_COLUMNS}`);
  if (rows === null) {
    rows = await fetchAllSupabaseRows(`watchlist_users?${filter}&select=${USER_COLUMNS_LEGACY}`);
  }
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function fetchUserItemsAndLists(bucket) {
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

  if (Array.isArray(itemRows)) {
    const items = [];
    for (const row of itemRows) {
      const item = rowToItem(row);
      if (!items.some((i) => i.id === item.id)) items.push(item);
    }
    bucket.items = items;
  }
  if (Array.isArray(listsRows)) {
    bucket.customLists = listsRows.map(rowToCustomList);
  }
  return bucket;
}

/**
 * Loads a single user's profile, items, and custom lists on demand from Supabase
 * using indexed WHERE clauses (id/email/user_id). Deduplicates concurrent calls.
 */
async function ensureUserLoaded(identifier, options = {}) {
  if (!identifier) return null;
  if (!isSupabaseConfigured()) return findUserBucket(identifier);

  const now = Date.now();
  const forceRefresh = Boolean(options.forceRefresh);
  const existing = findUserBucket(identifier);

  if (existing && existing.id && existing._loadedFull) {
    const ageMs = now - (existing._loadedAt || 0);
    if (!forceRefresh && ageMs < DB_CACHE_TTL_MS) {
      return existing;
    }
    if (
      forceRefresh &&
      now - (lastUserRefreshAt.get(existing.id) || 0) < USER_REFRESH_MIN_INTERVAL_MS
    ) {
      return existing;
    }
  }

  const inflightKey = normalizeKey(String(identifier));
  if (inFlightUserLoads.has(inflightKey)) {
    return inFlightUserLoads.get(inflightKey);
  }

  const loadPromise = (async () => {
    try {
      let bucket = existing;
      if (!bucket || !bucket.id || !bucket._loadedFull || forceRefresh) {
        const userRow = await fetchUserRowByIdentifier(bucket?.id || identifier);
        if (userRow) {
          bucket = buildBucketFromUserRow(userRow, bucket);
        }
      }
      if (!bucket || !bucket.id) return null;

      await fetchUserItemsAndLists(bucket);
      const ts = Date.now();
      bucket._loadedFull = true;
      bucket._loadedAt = ts;
      lastUserRefreshAt.set(bucket.id, ts);
      return bucket;
    } catch (err) {
      console.warn(`[Supabase] Per-user load failed for ${identifier}:`, err.message);
      return existing || null;
    } finally {
      inFlightUserLoads.delete(inflightKey);
    }
  })();

  inFlightUserLoads.set(inflightKey, loadPromise);
  return loadPromise;
}

/**
 * Loads ONLY the user row + a single imdb_id item row for Stremio /meta requests.
 */
async function ensureUserMetaItemLoaded(userId, imdbId) {
  if (!userId) return null;
  if (!isSupabaseConfigured()) return findUserBucket(userId);

  const existing = findUserBucket(userId);
  if (existing && existing._loadedFull && Date.now() - (existing._loadedAt || 0) < DB_CACHE_TTL_MS) {
    return existing;
  }

  const cleanId = cleanImdbId(imdbId);
  if (!cleanId) return ensureUserLoaded(userId);

  try {
    let bucket = existing;
    if (!bucket || !bucket.id) {
      const userRow = await fetchUserRowByIdentifier(userId);
      if (userRow) bucket = buildBucketFromUserRow(userRow, bucket);
    }
    if (!bucket || !bucket.id) return null;

    const itemFilter = `user_id=eq.${encodeURIComponent(bucket.id)}&imdb_id=eq.${encodeURIComponent(cleanId)}`;
    let itemRows = await fetchAllSupabaseRows(`watchlist_items?${itemFilter}&select=${ITEM_COLUMNS}`);
    if (itemRows === null) {
      itemRows = await fetchAllSupabaseRows(
        `watchlist_items?${itemFilter}&select=${ITEM_COLUMNS_LEGACY}`
      );
    }
    if (Array.isArray(itemRows) && itemRows[0]) {
      const item = rowToItem(itemRows[0]);
      const idx = bucket.items.findIndex((i) => i.id === item.id);
      if (idx >= 0) bucket.items[idx] = item;
      else bucket.items.push(item);
    }
    return bucket;
  } catch (err) {
    console.warn(`[Supabase] Single meta item load failed for ${userId}/${cleanId}:`, err.message);
    return existing || null;
  }
}

/**
 * Refreshes ONLY one user's items and custom lists, with a short throttle.
 */
async function refreshUserFromSupabase(userId) {
  if (!isSupabaseConfigured() || !userId) return null;

  const bucket = findUserBucket(userId);
  if (!bucket || !bucket.id) {
    return ensureUserLoaded(userId);
  }

  const now = Date.now();
  if (
    bucket._loadedFull &&
    now - (lastUserRefreshAt.get(bucket.id) || 0) < USER_REFRESH_MIN_INTERVAL_MS
  ) {
    return bucket;
  }
  lastUserRefreshAt.set(bucket.id, now);

  try {
    await fetchUserItemsAndLists(bucket);
    bucket._loadedFull = true;
    bucket._loadedAt = Date.now();
  } catch (err) {
    console.warn(`[Supabase] Per-user refresh failed for ${bucket.id}:`, err.message);
  }
  return bucket;
}

module.exports = {
  ensureUserLoaded,
  ensureUserMetaItemLoaded,
  refreshUserFromSupabase,
};
