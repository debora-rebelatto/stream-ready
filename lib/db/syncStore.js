const { encryptText } = require('../crypto');
const supabaseClient = require('./supabaseClient');
const { SUPABASE_URL, getSupabaseHeaders } = supabaseClient;
const { initMemoryCache, findUserBucket } = require('./memoryStore');
const { cleanImdbId, itemToRow } = require('./itemMapper');
const { mapNotificationSettingsToRow } = require('./notificationSettingsHelper');

async function supabaseSaveUser(bucket) {
  if (!supabaseClient.isSupabaseConfigured() || !bucket) return false;
  if (!bucket.email && bucket.id) {
    const cached = findUserBucket(bucket.id);
    if (cached && cached.email) bucket.email = cached.email;
  }
  if (!bucket.email) return false;
  try {
    const rawKey = bucket.settings?.stremioAuthKey;
    const encryptedKey = rawKey ? encryptText(rawKey) : null;

    const row = {
      email: bucket.email,
      stremio_auth_key: encryptedKey,
      min_quality: bucket.settings?.minQuality || '1080p',
      min_audio: bucket.settings?.minAudio || 'any',
      auto_sync_watched: Boolean(bucket.settings?.autoSyncWatched),
      track_watchlist_watched: bucket.settings?.trackWatchlistWatched !== false,
      sync_previously_watched: Boolean(bucket.settings?.syncPreviouslyWatched),
      onboarding_completed: Boolean(bucket.settings?.onboardingCompleted),
      ...mapNotificationSettingsToRow(bucket.settings, encryptText),
      updated_at: new Date().toISOString(),
    };
    if (bucket.id) {
      row.id = bucket.id;
    }

    let res = await fetch(`${SUPABASE_URL}/rest/v1/watchlist_users?on_conflict=email`, {
      method: 'POST',
      headers: getSupabaseHeaders({
        Prefer: 'resolution=merge-duplicates,return=representation',
      }),
      body: JSON.stringify([row]),
    });

    if (!res.ok && res.status === 400) {
      const legacyRow = { ...row };
      delete legacyRow.notifications_enabled;
      delete legacyRow.discord_webhook_url;
      delete legacyRow.discord_notifications_enabled;
      delete legacyRow.telegram_chat_id;
      delete legacyRow.telegram_notifications_enabled;
      delete legacyRow.email_notifications_enabled;
      delete legacyRow.notification_email;
      res = await fetch(`${SUPABASE_URL}/rest/v1/watchlist_users?on_conflict=email`, {
        method: 'POST',
        headers: getSupabaseHeaders({
          Prefer: 'resolution=merge-duplicates,return=representation',
        }),
        body: JSON.stringify([legacyRow]),
      });
    }

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Status ${res.status}: ${errText}`);
    }

    const savedRows = await res.json();
    if (Array.isArray(savedRows) && savedRows[0] && savedRows[0].id) {
      const assignedId = savedRows[0].id;
      bucket.id = assignedId;
      if (savedRows[0].created_at) {
        bucket.createdAt = savedRows[0].created_at;
      }
      const cache = initMemoryCache();
      cache.usersById[assignedId] = bucket;
      cache.users[assignedId] = bucket;
    }
    return true;
  } catch (err) {
    console.error('[Supabase] Error saving user to database:', err.message);
    return false;
  }
}

function stripColumnsFromRow(row, columns) {
  const clone = { ...row };
  for (const col of columns) {
    delete clone[col];
  }
  return clone;
}

const OPTIONAL_ITEM_COLUMNS = ['release_date', 'notified_at'];

async function supabaseUpsertItems(items, userIdentifier) {
  const bucket = findUserBucket(userIdentifier);
  if (
    !supabaseClient.isSupabaseConfigured() ||
    !bucket ||
    !bucket.id ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return false;
  }
  try {
    const rows = items.map((item) => itemToRow(item, bucket.id));
    const url = `${SUPABASE_URL}/rest/v1/watchlist_items?on_conflict=user_id,imdb_id`;
    const headers = getSupabaseHeaders({
      Prefer: 'resolution=merge-duplicates,return=minimal',
    });
    let res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(rows),
    });

    const stripped = [];
    for (const col of OPTIONAL_ITEM_COLUMNS) {
      if (res.ok || res.status !== 400) break;
      stripped.push(col);
      const fallbackRows = rows.map((row) => stripColumnsFromRow(row, stripped));
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(fallbackRows),
      });
    }

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Status ${res.status}: ${errText}`);
    }
    return true;
  } catch (err) {
    console.error('[Supabase] Error saving item(s):', err.message);
    return false;
  }
}

function buildItemPatchPayload(updates, normalizedItem = null) {
  const payload = {};
  if (updates.name !== undefined) payload.name = updates.name;
  if (updates.year !== undefined) payload.year = updates.year ? String(updates.year) : '';
  if (updates.poster !== undefined) payload.poster = updates.poster || '';
  if (updates.addedAt !== undefined) payload.added_at = updates.addedAt;
  if (updates.has1080pPlus !== undefined) {
    payload.has_1080p_plus = Boolean(updates.has1080pPlus);
    if (normalizedItem && updates.readyAt === undefined) {
      payload.ready_at = normalizedItem.readyAt || null;
    }
  }
  if (updates.bestQuality !== undefined) payload.best_quality = updates.bestQuality || 'Pending';
  if (updates.hasAtmos !== undefined) payload.has_atmos = Boolean(updates.hasAtmos);
  if (updates.audioFormat !== undefined) payload.audio_format = updates.audioFormat || '';
  if (updates.streamCount !== undefined) payload.stream_count = Number(updates.streamCount || 0);
  if (updates.lastChecked !== undefined) payload.last_checked = updates.lastChecked || null;
  if (updates.readyAt !== undefined) payload.ready_at = updates.readyAt || null;
  if (updates.notifiedAt !== undefined) payload.notified_at = updates.notifiedAt || null;
  if (updates.releaseDate !== undefined) payload.release_date = updates.releaseDate || null;
  else if (updates.released !== undefined) payload.release_date = updates.released || null;
  if (updates.isWatched !== undefined) payload.is_watched = Boolean(updates.isWatched);
  if (updates.watchedAt !== undefined) payload.watched_at = updates.watchedAt || null;
  if (updates.customLists !== undefined) {
    payload.custom_lists = Array.isArray(updates.customLists) ? updates.customLists : [];
  }
  return payload;
}

/**
 * Updates only the specified columns of a single watchlist_items row via PostgREST PATCH.
 */
async function supabasePatchItem(imdbId, updates, userIdentifier, normalizedItem = null) {
  const bucket = findUserBucket(userIdentifier);
  const cleanId = cleanImdbId(imdbId);
  if (!supabaseClient.isSupabaseConfigured() || !bucket || !bucket.id || !cleanId || !updates) return false;

  const payload = buildItemPatchPayload(updates, normalizedItem);
  if (Object.keys(payload).length === 0) return true;

  const url = `${SUPABASE_URL}/rest/v1/watchlist_items?user_id=eq.${encodeURIComponent(bucket.id)}&imdb_id=eq.${encodeURIComponent(cleanId)}`;
  try {
    const headers = getSupabaseHeaders({ Prefer: 'return=minimal' });
    let res = await fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    const stripped = [];
    for (const col of OPTIONAL_ITEM_COLUMNS) {
      if (res.ok || res.status !== 400) break;
      if (!Object.prototype.hasOwnProperty.call(payload, col)) continue;
      stripped.push(col);
      const fallbackPayload = stripColumnsFromRow(payload, stripped);
      if (Object.keys(fallbackPayload).length === 0) return true;
      res = await fetch(url, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(fallbackPayload),
      });
    }
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Status ${res.status}: ${errText}`);
    }
    return true;
  } catch (err) {
    console.error('[Supabase] Error patching item:', err.message);
    return false;
  }
}

async function supabaseDeleteItem(imdbId, userIdentifier) {
  const bucket = findUserBucket(userIdentifier);
  const cleanId = cleanImdbId(imdbId);
  if (!supabaseClient.isSupabaseConfigured() || !bucket || !bucket.id || !cleanId) return false;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/watchlist_items?user_id=eq.${encodeURIComponent(bucket.id)}&imdb_id=eq.${encodeURIComponent(cleanId)}`,
      {
        method: 'DELETE',
        headers: getSupabaseHeaders({
          Prefer: 'return=minimal',
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Status ${res.status}: ${errText}`);
    }
    return true;
  } catch (err) {
    console.error('[Supabase] Error deleting item:', err.message);
    return false;
  }
}

/**
 * Initializes the in-memory store for local/test runs.
 * Full-table unfiltered sync from Supabase is disabled in production.
 */
async function ensureLoaded() {
  if (supabaseClient.isSupabaseConfigured()) {
    throw new Error(
      'Unfiltered full-table sync (ensureLoaded) is disabled when Supabase is configured. Use ensureUserLoaded or SQL RPCs.'
    );
  }
  return initMemoryCache();
}

module.exports = {
  buildItemPatchPayload,
  supabaseSaveUser,
  supabaseUpsertItems,
  supabasePatchItem,
  supabaseDeleteItem,
  ensureLoaded,
};
