const supabaseClient = require('./supabaseClient');
const { initMemoryCache, findUserBucket } = require('./memoryStore');
const {
  cleanImdbId,
  isLegitimateMovieId,
  isSurroundAudioFormat,
  isLosslessAudioFormat,
} = require('./itemMapper');
const { supabasePatchItem, buildItemPatchPayload } = require('./syncStore');

const PENDING_MOVIE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const READY_MOVIE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function clearMoviesCache() {
  const cache = initMemoryCache();
  cache.moviesById = {};
  cache.cronSyncState = {};
}

function parseCheckedMs(value) {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function isMovieCacheFresh(movie, nowMs = Date.now(), options = {}) {
  const checkedMs = parseCheckedMs(movie?.lastChecked || movie?.last_checked);
  if (!checkedMs) return false;
  const isReady = Boolean(movie?.has1080pPlus ?? movie?.has_1080p_plus);
  const ttl = isReady
    ? (options.readyTtlMs ?? READY_MOVIE_CACHE_TTL_MS)
    : (options.pendingTtlMs ?? PENDING_MOVIE_CACHE_TTL_MS);
  return nowMs - checkedMs < ttl;
}

function pickDefined(a, b, fallback) {
  if (a !== undefined) return a;
  if (b !== undefined) return b;
  return fallback;
}

function normalizeMovieRecord(raw = {}, existing = null) {
  const imdbId = cleanImdbId(raw.id || raw.imdbId || raw.imdb_id || existing?.id);
  if (!isLegitimateMovieId(imdbId)) return null;

  const has1080pPlus = Boolean(
    pickDefined(raw.has1080pPlus, raw.has_1080p_plus, existing?.has1080pPlus)
  );
  const hasAtmos = Boolean(pickDefined(raw.hasAtmos, raw.has_atmos, existing?.hasAtmos));
  const rawAudio = pickDefined(raw.audioFormat, raw.audio_format, existing?.audioFormat);
  const audioFormat = String(rawAudio || (hasAtmos ? 'Dolby Atmos' : ''));
  const incomingName = raw.name && raw.name !== imdbId ? String(raw.name) : '';
  const name = incomingName || existing?.name || String(raw.name || imdbId);
  const year = raw.year ? String(raw.year) : existing?.year || '';
  const poster = raw.poster || existing?.poster || '';
  const releaseDate =
    raw.releaseDate || raw.released || raw.release_date || existing?.releaseDate || null;
  const bestQuality = raw.bestQuality || raw.best_quality || existing?.bestQuality || 'Pending';
  const streamCount = Number(raw.streamCount ?? raw.stream_count ?? existing?.streamCount ?? 0);
  const count1080pPlus = Number(
    raw.count1080pPlus ?? raw.count_1080p_plus ?? existing?.count1080pPlus ?? 0
  );
  const lastChecked = pickDefined(raw.lastChecked, raw.last_checked, existing?.lastChecked || null);
  const incomingReadyAt = pickDefined(raw.readyAt, raw.ready_at, undefined);
  const readyAt = has1080pPlus
    ? existing?.readyAt || incomingReadyAt || new Date().toISOString()
    : null;

  return {
    id: imdbId,
    name,
    year,
    poster,
    releaseDate: releaseDate ? String(releaseDate) : null,
    has1080pPlus,
    bestQuality,
    hasAtmos,
    hasSurround: isSurroundAudioFormat(audioFormat, hasAtmos),
    isLosslessAudio: isLosslessAudioFormat(audioFormat),
    audioFormat,
    streamCount,
    count1080pPlus,
    lastChecked,
    readyAt,
  };
}

function applyMovieToTarget(target, movie) {
  if (!target || !movie) return;
  if (movie.name && (!target.name || target.name === movie.id)) target.name = movie.name;
  if (movie.year && !target.year) target.year = movie.year;
  if (movie.poster && !target.poster) target.poster = movie.poster;
  if (movie.releaseDate && !target.releaseDate) target.releaseDate = movie.releaseDate;
  target.has1080pPlus = movie.has1080pPlus;
  target.bestQuality = movie.bestQuality;
  target.hasAtmos = movie.hasAtmos;
  target.hasSurround = movie.hasSurround;
  target.isLosslessAudio = movie.isLosslessAudio;
  target.audioFormat = movie.audioFormat;
  target.streamCount = movie.streamCount;
  if (movie.count1080pPlus || target.count1080pPlus !== undefined) {
    target.count1080pPlus = movie.count1080pPlus;
  }
  if (movie.lastChecked) target.lastChecked = movie.lastChecked;
  target.readyAt = movie.readyAt;
}

function upsertMovieInMemory(rawMovie, { propagate = true } = {}) {
  const cache = initMemoryCache();
  const imdbId = cleanImdbId(rawMovie?.id || rawMovie?.imdbId || rawMovie?.imdb_id);
  if (!isLegitimateMovieId(imdbId)) return null;

  const movie = normalizeMovieRecord({ ...rawMovie, id: imdbId }, cache.moviesById[imdbId] || null);
  if (!movie) return null;
  cache.moviesById[imdbId] = movie;

  if (propagate) {
    const seenBuckets = new Set();
    for (const bucket of Object.values(cache.usersById)) {
      if (!bucket || seenBuckets.has(bucket)) continue;
      seenBuckets.add(bucket);
      for (const item of bucket.items || []) {
        if (item && item.id === imdbId) applyMovieToTarget(item, movie);
      }
    }
    for (const rel of cache.popularReleases || []) {
      if (rel && rel.id === imdbId) applyMovieToTarget(rel, movie);
    }
  }
  return movie;
}

function movieToRpcPayload(movie) {
  return {
    imdb_id: movie.id,
    name: movie.name || movie.id,
    year: movie.year ? String(movie.year) : '',
    poster: movie.poster || '',
    release_date: movie.releaseDate || null,
    has_1080p_plus: Boolean(movie.has1080pPlus),
    best_quality: movie.bestQuality || 'Pending',
    has_atmos: Boolean(movie.hasAtmos),
    audio_format: movie.audioFormat || '',
    stream_count: Number(movie.streamCount || 0),
    count_1080p_plus: Number(movie.count1080pPlus || 0),
    last_checked: movie.lastChecked || null,
    ready_at: movie.readyAt || null,
  };
}

function collectMemorySnapshot(imdbId) {
  const cache = initMemoryCache();
  let best = cache.moviesById[imdbId] || null;
  const consider = (candidate) => {
    if (!candidate) return;
    if (!best || parseCheckedMs(candidate.lastChecked) > parseCheckedMs(best.lastChecked)) {
      best = normalizeMovieRecord(candidate, best);
    } else if (best && (!best.poster || !best.releaseDate)) {
      best = normalizeMovieRecord(best, candidate);
    }
  };
  for (const rel of cache.popularReleases || []) {
    if (rel && rel.id === imdbId) consider(rel);
  }
  for (const bucket of Object.values(cache.usersById)) {
    for (const item of bucket?.items || []) {
      if (item && item.id === imdbId) consider(item);
    }
  }
  return best;
}

async function getCachedMovies(imdbIds = [], options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const uniqueIds = Array.from(
    new Set((imdbIds || []).map(cleanImdbId).filter(isLegitimateMovieId))
  );
  const result = new Map();
  if (uniqueIds.length === 0) return result;

  if (supabaseClient.isSupabaseConfigured()) {
    let rows = await supabaseClient.callSupabaseRpc('get_cached_movies', { p_imdb_ids: uniqueIds });
    if (!Array.isArray(rows)) {
      const inList = uniqueIds.map(encodeURIComponent).join(',');
      rows = await supabaseClient.fetchAllSupabaseRows(`movies?imdb_id=in.(${inList})&select=*`);
    }
    if (Array.isArray(rows)) {
      for (const row of rows) upsertMovieInMemory(row, { propagate: false });
    }
  }

  for (const id of uniqueIds) {
    const snap = collectMemorySnapshot(id);
    if (!snap) continue;
    result.set(id, {
      ...snap,
      isFresh: isMovieCacheFresh(snap, nowMs, options),
      hasCompleteMetadata: Boolean(snap.name && snap.name !== id && snap.poster && snap.year),
    });
  }
  return result;
}

async function bulkUpsertMovies(rawMovies = [], { propagate = true } = {}) {
  if (!Array.isArray(rawMovies) || rawMovies.length === 0) return { upsertedCount: 0 };

  const deduped = new Map();
  for (const raw of rawMovies) {
    const normalized = upsertMovieInMemory(raw, { propagate });
    if (normalized) deduped.set(normalized.id, normalized);
  }

  const movies = Array.from(deduped.values());
  if (movies.length === 0 || !supabaseClient.isSupabaseConfigured()) {
    return { upsertedCount: movies.length };
  }

  const payload = movies.map(movieToRpcPayload);
  const rpcRes = await supabaseClient.callSupabaseRpc('bulk_upsert_movies', { p_movies: payload });
  if (rpcRes && typeof rpcRes.upsertedCount === 'number') return rpcRes;

  try {
    const res = await fetch(`${supabaseClient.SUPABASE_URL}/rest/v1/movies?on_conflict=imdb_id`, {
      method: 'POST',
      headers: supabaseClient.getSupabaseHeaders({
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify(payload),
    });
    if (res.ok) return { upsertedCount: movies.length };
  } catch (err) {
    console.warn('[MovieStore] Direct movies upsert fallback warning:', err.message);
  }

  for (const m of movies) {
    const itemPatch = buildItemPatchPayload(m, m);
    await fetch(
      `${supabaseClient.SUPABASE_URL}/rest/v1/watchlist_items?imdb_id=eq.${encodeURIComponent(m.id)}`,
      {
        method: 'PATCH',
        headers: supabaseClient.getSupabaseHeaders({ Prefer: 'return=minimal' }),
        body: JSON.stringify(itemPatch),
      }
    ).catch(() => {});
  }
  return { upsertedCount: movies.length, legacyFallback: true };
}

async function bulkMarkItemsNotified(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return { updatedCount: 0 };

  const valid = [];
  for (const e of entries) {
    const userId = e?.userId || e?.user_id;
    const imdbId = cleanImdbId(e?.imdbId || e?.imdb_id || e?.id);
    const notifiedAt = e?.notifiedAt || e?.notified_at || new Date().toISOString();
    if (!userId || !imdbId) continue;
    const bucket = findUserBucket(userId);
    const target = bucket?.items?.find((i) => i.id === imdbId);
    if (target) target.notifiedAt = notifiedAt;
    valid.push({ user_id: userId, imdb_id: imdbId, notified_at: notifiedAt });
  }

  if (valid.length === 0 || !supabaseClient.isSupabaseConfigured()) {
    return { updatedCount: valid.length };
  }

  const rpcRes = await supabaseClient.callSupabaseRpc('bulk_mark_items_notified', {
    p_entries: valid,
  });
  if (rpcRes && typeof rpcRes.updatedCount === 'number') return rpcRes;

  await Promise.all(
    valid.map((v) => supabasePatchItem(v.imdb_id, { notifiedAt: v.notified_at }, v.user_id))
  );
  return { updatedCount: valid.length };
}

async function getCronSyncState(key) {
  if (!key) return null;
  const cache = initMemoryCache();
  if (!supabaseClient.isSupabaseConfigured()) return cache.cronSyncState[key] || null;
  const rows = await supabaseClient.fetchAllSupabaseRows(
    `cron_sync_state?key=eq.${encodeURIComponent(key)}&select=key,value,updated_at`
  );
  if (Array.isArray(rows) && rows[0]) {
    cache.cronSyncState[key] = rows[0].value || null;
  }
  return cache.cronSyncState[key] || null;
}

async function setCronSyncState(key, value) {
  if (!key) return false;
  const cache = initMemoryCache();
  cache.cronSyncState[key] = value;
  if (!supabaseClient.isSupabaseConfigured()) return true;
  try {
    const res = await fetch(`${supabaseClient.SUPABASE_URL}/rest/v1/cron_sync_state?on_conflict=key`, {
      method: 'POST',
      headers: supabaseClient.getSupabaseHeaders({
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify([{ key, value: value || {}, updated_at: new Date().toISOString() }]),
    });
    return res.ok;
  } catch {
    return false;
  }
}

module.exports = {
  PENDING_MOVIE_CACHE_TTL_MS,
  READY_MOVIE_CACHE_TTL_MS,
  clearMoviesCache,
  isMovieCacheFresh,
  upsertMovieInMemory,
  getCachedMovies,
  bulkUpsertMovies,
  bulkMarkItemsNotified,
  getCronSyncState,
  setCronSyncState,
};
