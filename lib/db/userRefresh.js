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
const { rowToItem } = require('./itemMapper');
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
 * Loads a single user's profile, items, and custom lists on demand from Supabase (~5 KB)
 * instead of downloading the entire database (~2.5 MB). Deduplicates concurrent calls.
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
    if (forceRefresh && now - (lastUserRefreshAt.get(existing.id) || 0) < USER_REFRESH_MIN_INTERVAL_MS) {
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
 * Refreshes ONLY one user's items and custom lists (a few KB), with a short throttle.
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

/**
 * Lightweight loader for the background cron job: fetches users + ONLY unwatched items
 * (is_watched=eq.false), skipping ~74% of rows (already-watched history) and custom lists.
 */
async function ensureCronLoaded() {
  const cache = initMemoryCache();
  if (!isSupabaseConfigured()) return cache;

  try {
    let [uRows, iRows] = await Promise.all([
      fetchAllSupabaseRows(`watchlist_users?select=${USER_COLUMNS}`),
      fetchAllSupabaseRows(
        `watchlist_items?is_watched=eq.false&select=${ITEM_COLUMNS}&order=added_at.desc`
      ),
    ]);

    if (uRows === null) {
      uRows = await fetchAllSupabaseRows(`watchlist_users?select=${USER_COLUMNS_LEGACY}`);
    }
    if (iRows === null) {
      iRows = await fetchAllSupabaseRows(
        `watchlist_items?is_watched=eq.false&select=${ITEM_COLUMNS_LEGACY}&order=added_at.desc`
      );
    }

    const newUsersById = {};
    const newUsersByEmail = {};
    const newUsers = {};
    const newAuthKeyMap = {};

    if (Array.isArray(uRows)) {
      for (const u of uRows) {
        if (!u.id || !u.email) continue;
        const email = normalizeKey(u.email);
        const decryptedKey = u.stremio_auth_key ? decryptText(u.stremio_auth_key) : null;
        const bucket = {
          id: u.id,
          email,
          isAdmin: isUserAdmin(u),
          createdAt: u.created_at || null,
          settings: {
            stremioAuthKey: decryptedKey,
            minQuality: u.min_quality || '1080p',
            minAudio: u.min_audio || 'any',
            autoSyncWatched: Boolean(u.auto_sync_watched),
            trackWatchlistWatched: u.track_watchlist_watched !== false,
            syncPreviouslyWatched: Boolean(u.sync_previously_watched),
            onboardingCompleted: Boolean(u.onboarding_completed),
            ...mapRowToNotificationSettings(u, decryptText),
          },
          items: [],
          customLists: [],
          _loadedFull: false,
        };
        newUsersById[u.id] = bucket;
        newUsersByEmail[email] = bucket;
        newUsers[u.id] = bucket;
        newUsers[email] = bucket;
        if (decryptedKey) newAuthKeyMap[decryptedKey] = bucket;
      }
    }

    if (Array.isArray(iRows)) {
      for (const row of iRows) {
        const item = rowToItem(row);
        const uid = row.user_id;
        const bucket = newUsersById[uid] || newUsersByEmail[normalizeKey(uid)] || newUsers[uid];
        if (bucket && !bucket.items.some((i) => i.id === item.id)) {
          bucket.items.push(item);
        }
      }
    }

    cache.usersById = newUsersById;
    cache.usersByEmail = newUsersByEmail;
    cache.users = newUsers;
    cache.authKeyMap = newAuthKeyMap;
    return cache;
  } catch (err) {
    console.error('[Supabase] Cron snapshot load failed:', err.message);
    return cache;
  }
}

module.exports = {
  ensureUserLoaded,
  refreshUserFromSupabase,
  ensureCronLoaded,
};
