const supabaseClient = require('./supabaseClient');
const { initMemoryCache } = require('./memoryStore');
const { MOVIE_JOIN_COLUMNS, cleanImdbId, isLegitimateMovieId } = require('./itemMapper');
const { isSurroundAudioFormat, isLosslessAudioFormat } = require('./qualityEvaluator');
const { upsertMovieInMemory, bulkUpsertMovies, getCronSyncState, setCronSyncState } = require('./movieStore');

const POPULAR_CACHE_TTL_MS = 5 * 60 * 1000;
const POPULAR_DISCOVERY_STATE_KEY = 'popular_releases_discovery';
let popularReadCache = { items: null, loadedAt: 0 };
let popularJoinSupported = true;
let popularTableUnavailableUntil = 0;

function clearPopularReleasesCache() {
  popularReadCache = { items: null, loadedAt: 0 };
  popularJoinSupported = true;
  popularTableUnavailableUntil = 0;
  const cache = initMemoryCache();
  cache.popularReleases = [];
  cache.popularReleasesLastDiscoveryAt = 0;
  if (cache.cronSyncState) {
    delete cache.cronSyncState[POPULAR_DISCOVERY_STATE_KEY];
  }
}

function rowToPopularRelease(row) {
  if (!row || !row.imdb_id) return null;
  const m = row.movies && !Array.isArray(row.movies) ? row.movies : null;
  const pick = (k, def) => (m && m[k] !== undefined ? m[k] : row[k] !== undefined ? row[k] : def);
  const has1080pPlus = Boolean(pick('has_1080p_plus', false));
  const hasAtmos = Boolean(pick('has_atmos', false));
  const audioFormat = pick('audio_format', '') || (hasAtmos ? 'Dolby Atmos' : '');
  const rawRelease = (m && m.release_date) || row.release_date;
  const releaseDate = rawRelease ? String(rawRelease).slice(0, 10) : null;

  return {
    id: row.imdb_id,
    tmdbId: row.tmdb_id ? Number(row.tmdb_id) : undefined,
    type: 'movie',
    name: (m && m.name) || row.name || row.imdb_id,
    year: (m && m.year) || row.year || (releaseDate ? releaseDate.slice(0, 4) : ''),
    releaseDate,
    poster: (m && m.poster) || row.poster || '',
    banner: row.banner || '',
    genres: Array.isArray(row.genres) ? row.genres : [],
    description: row.description || '',
    imdbRating: row.imdb_rating ? String(row.imdb_rating) : '',
    popularityScore: Number(row.popularity_score || 0),
    has1080pPlus,
    bestQuality: (m && m.best_quality) || row.best_quality || 'Pending',
    hasAtmos,
    hasSurround: isSurroundAudioFormat(audioFormat, hasAtmos),
    isLosslessAudio: isLosslessAudioFormat(audioFormat),
    audioFormat,
    streamCount: Number(pick('stream_count', 0) || 0),
    count1080pPlus: Number(pick('count_1080p_plus', 0) || 0),
    firstSeenAt: row.first_seen_at || null,
    lastChecked: (m && m.last_checked) || row.last_checked || null,
    readyAt: pick('ready_at', null) || null,
    updatedAt: row.updated_at || null,
    isPopularRelease: true,
  };
}

function normalizePopularRelease(item, existing = null) {
  const imdbId = cleanImdbId(item.id || item.imdbId || item.imdb_id);
  if (!isLegitimateMovieId(imdbId)) return null;

  const has1080pPlus = item.has1080pPlus !== undefined ? Boolean(item.has1080pPlus) : Boolean(existing?.has1080pPlus);
  const hasAtmos = item.hasAtmos !== undefined ? Boolean(item.hasAtmos) : Boolean(existing?.hasAtmos);
  const audioFormat = item.audioFormat !== undefined
    ? String(item.audioFormat || (hasAtmos ? 'Dolby Atmos' : ''))
    : existing?.audioFormat || (hasAtmos ? 'Dolby Atmos' : '');
  const releaseDateRaw = item.releaseDate || item.released || existing?.releaseDate || null;
  const releaseDate = releaseDateRaw ? String(releaseDateRaw).slice(0, 10) : null;
  const nowIso = new Date().toISOString();

  return {
    id: imdbId,
    tmdbId: item.tmdbId ?? existing?.tmdbId,
    type: 'movie',
    name: item.name || existing?.name || imdbId,
    year: item.year ? String(item.year) : existing?.year || (releaseDate ? releaseDate.slice(0, 4) : ''),
    releaseDate,
    poster: item.poster || existing?.poster || '',
    banner: item.banner || existing?.banner || '',
    genres: Array.isArray(item.genres) && item.genres.length > 0 ? item.genres : existing?.genres || [],
    description: item.description || existing?.description || '',
    imdbRating: item.imdbRating !== undefined && item.imdbRating !== '' ? String(item.imdbRating) : existing?.imdbRating || '',
    popularityScore: Number(item.popularityScore ?? existing?.popularityScore ?? 0),
    has1080pPlus,
    bestQuality: item.bestQuality || existing?.bestQuality || 'Pending',
    hasAtmos,
    hasSurround: isSurroundAudioFormat(audioFormat, hasAtmos),
    isLosslessAudio: isLosslessAudioFormat(audioFormat),
    audioFormat,
    streamCount: Number(item.streamCount ?? existing?.streamCount ?? 0),
    count1080pPlus: Number(item.count1080pPlus ?? existing?.count1080pPlus ?? 0),
    firstSeenAt: existing?.firstSeenAt || item.firstSeenAt || nowIso,
    lastChecked: item.lastChecked !== undefined ? item.lastChecked : existing?.lastChecked || null,
    readyAt: has1080pPlus ? item.readyAt || existing?.readyAt || nowIso : null,
    updatedAt: nowIso,
    isPopularRelease: true,
  };
}

function popularReleaseToRow(item) {
  return {
    imdb_id: item.id,
    tmdb_id: item.tmdbId ?? null,
    name: item.name || item.id,
    year: item.year ? String(item.year) : '',
    release_date: item.releaseDate || null,
    poster: item.poster || '',
    banner: item.banner || '',
    genres: Array.isArray(item.genres) ? item.genres : [],
    description: item.description || '',
    imdb_rating: item.imdbRating ? String(item.imdbRating) : '',
    popularity_score: Number(item.popularityScore || 0),
    has_1080p_plus: Boolean(item.has1080pPlus),
    best_quality: item.bestQuality || 'Pending',
    has_atmos: Boolean(item.hasAtmos),
    audio_format: item.audioFormat || '',
    stream_count: Number(item.streamCount || 0),
    count_1080p_plus: Number(item.count1080pPlus || 0),
    first_seen_at: item.firstSeenAt || new Date().toISOString(),
    last_checked: item.lastChecked || null,
    ready_at: item.readyAt || null,
    updated_at: item.updatedAt || new Date().toISOString(),
  };
}

async function postPopularReleasesRows(rows) {
  const res = await fetch(`${supabaseClient.SUPABASE_URL}/rest/v1/popular_releases?on_conflict=imdb_id`, {
    method: 'POST',
    headers: supabaseClient.getSupabaseHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.warn(`[PopularReleasesStore] Upsert warning (${res.status}): ${errText}`);
    const now = Date.now();
    if (res.status === 404) popularTableUnavailableUntil = now + POPULAR_CACHE_TTL_MS;
    popularReadCache = { items: initMemoryCache().popularReleases || [], loadedAt: now };
    return false;
  }
  popularTableUnavailableUntil = 0;
  popularReadCache = { items: null, loadedAt: 0 };
  return true;
}

async function getPopularReleases() {
  const cache = initMemoryCache();
  if (!supabaseClient.isSupabaseConfigured()) {
    return [...(cache.popularReleases || [])].sort((a, b) => Number(b.popularityScore || 0) - Number(a.popularityScore || 0));
  }
  const now = Date.now();
  if (popularReadCache.items && now - popularReadCache.loadedAt < POPULAR_CACHE_TTL_MS) return popularReadCache.items;
  if (popularTableUnavailableUntil > now) return cache.popularReleases || [];

  let rows = popularJoinSupported
    ? await supabaseClient.fetchAllSupabaseRows(`popular_releases?select=*,${MOVIE_JOIN_COLUMNS}&order=popularity_score.desc,release_date.desc`)
    : null;
  if (rows === null) {
    rows = await supabaseClient.fetchAllSupabaseRows('popular_releases?select=*&order=popularity_score.desc,release_date.desc');
    if (Array.isArray(rows)) popularJoinSupported = false;
  }
  if (!Array.isArray(rows)) {
    popularTableUnavailableUntil = now + POPULAR_CACHE_TTL_MS;
    const fallback = popularReadCache.items || cache.popularReleases || [];
    popularReadCache = { items: fallback, loadedAt: now };
    return fallback;
  }
  const mapped = rows.map(rowToPopularRelease).filter(Boolean);
  for (const item of mapped) upsertMovieInMemory(item, { propagate: false });
  popularReadCache = { items: mapped, loadedAt: now };
  cache.popularReleases = mapped;
  return mapped;
}

async function upsertPopularReleases(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const existingList = await getPopularReleases();
  const existingById = new Map(existingList.map((item) => [item.id, item]));

  const merged = [];
  for (const entry of entries) {
    const cleanId = cleanImdbId(entry?.id || entry?.imdbId || entry?.imdb_id);
    if (!isLegitimateMovieId(cleanId)) continue;
    const normalized = normalizePopularRelease(entry, existingById.get(cleanId) || null);
    if (normalized) {
      existingById.set(cleanId, normalized);
      merged.push(normalized);
    }
  }
  if (merged.length === 0) return [];

  const cache = initMemoryCache();
  cache.popularReleases = Array.from(existingById.values());
  await bulkUpsertMovies(merged);

  if (supabaseClient.isSupabaseConfigured()) {
    try {
      await postPopularReleasesRows(merged.map(popularReleaseToRow));
    } catch (err) {
      console.warn('[PopularReleasesStore] Upsert error:', err.message);
    }
  } else {
    popularReadCache = { items: cache.popularReleases, loadedAt: Date.now() };
  }
  return merged;
}

async function bulkUpdatePopularReleaseQualities(patches = []) {
  if (!Array.isArray(patches) || patches.length === 0) return [];
  const cache = initMemoryCache();
  const list = Array.isArray(cache.popularReleases) ? cache.popularReleases : [];
  const updatedList = [];

  for (const rawPatch of patches) {
    const cleanId = cleanImdbId(rawPatch?.id || rawPatch?.imdbId || rawPatch?.imdb_id);
    if (!cleanId) continue;
    const idx = list.findIndex((item) => item.id === cleanId);
    const updated = normalizePopularRelease({ ...rawPatch, id: cleanId }, idx >= 0 ? list[idx] : null);
    if (!updated) continue;
    if (idx >= 0) list[idx] = updated;
    else list.push(updated);
    updatedList.push(updated);
  }
  cache.popularReleases = list;
  if (updatedList.length === 0) return [];

  const movieRes = await bulkUpsertMovies(updatedList);
  if (supabaseClient.isSupabaseConfigured()) {
    popularReadCache = { items: null, loadedAt: 0 };
    if (movieRes && movieRes.legacyFallback) {
      await postPopularReleasesRows(updatedList.map(popularReleaseToRow)).catch(() => {});
    }
  } else {
    popularReadCache = { items: cache.popularReleases, loadedAt: Date.now() };
  }
  return updatedList;
}

async function updatePopularReleaseQuality(imdbId, patch = {}) {
  const res = await bulkUpdatePopularReleaseQualities([{ id: imdbId, ...patch }]);
  return res[0] || null;
}

async function pruneExpiredPopularReleases(cutoffDateStr, fallbackCutoffIso) {
  const cache = initMemoryCache();
  const current = await getPopularReleases();
  let expiredByDateCount = 0;
  let expiredByFallbackCount = 0;

  const retained = current.filter((item) => {
    if (item.releaseDate && cutoffDateStr && item.releaseDate < cutoffDateStr) {
      expiredByDateCount++;
      return false;
    }
    if (
      !item.releaseDate &&
      fallbackCutoffIso &&
      item.firstSeenAt &&
      new Date(item.firstSeenAt).toISOString() < fallbackCutoffIso
    ) {
      expiredByFallbackCount++;
      return false;
    }
    return true;
  });

  const prunedCount = expiredByDateCount + expiredByFallbackCount;
  cache.popularReleases = retained;

  if (supabaseClient.isSupabaseConfigured() && prunedCount > 0) {
    try {
      const headers = supabaseClient.getSupabaseHeaders({ Prefer: 'return=minimal' });
      if (expiredByDateCount > 0 && cutoffDateStr) {
        await fetch(
          `${supabaseClient.SUPABASE_URL}/rest/v1/popular_releases?release_date=lt.${encodeURIComponent(cutoffDateStr)}`,
          { method: 'DELETE', headers }
        );
      }
      if (expiredByFallbackCount > 0 && fallbackCutoffIso) {
        await fetch(
          `${supabaseClient.SUPABASE_URL}/rest/v1/popular_releases?release_date=is.null&first_seen_at=lt.${encodeURIComponent(fallbackCutoffIso)}`,
          { method: 'DELETE', headers }
        );
      }
      popularReadCache = { items: null, loadedAt: 0 };
    } catch (err) {
      console.warn('[PopularReleasesStore] Prune error:', err.message);
    }
  } else if (!supabaseClient.isSupabaseConfigured()) {
    popularReadCache = { items: retained, loadedAt: Date.now() };
  }
  return prunedCount;
}

function getPopularReleasesMeta() {
  const cache = initMemoryCache();
  const items = Array.isArray(cache.popularReleases) ? cache.popularReleases : [];
  let lastCheckedAt = null;
  for (const item of items) {
    if (item.lastChecked && (!lastCheckedAt || item.lastChecked > lastCheckedAt)) {
      lastCheckedAt = item.lastChecked;
    }
  }
  return { lastDiscoveryAt: Number(cache.popularReleasesLastDiscoveryAt || 0), lastCheckedAt };
}

async function loadPopularReleasesMeta() {
  const cache = initMemoryCache();
  if (!cache.popularReleasesLastDiscoveryAt && supabaseClient.isSupabaseConfigured()) {
    const persisted = await getCronSyncState(POPULAR_DISCOVERY_STATE_KEY);
    if (persisted && Number(persisted.lastDiscoveryAt) > 0) {
      cache.popularReleasesLastDiscoveryAt = Number(persisted.lastDiscoveryAt);
    }
  }
  return getPopularReleasesMeta();
}

async function setPopularReleasesLastDiscoveryAt(ts) {
  const cache = initMemoryCache();
  const normalizedTs = Number(ts || Date.now());
  cache.popularReleasesLastDiscoveryAt = normalizedTs;
  await setCronSyncState(POPULAR_DISCOVERY_STATE_KEY, { lastDiscoveryAt: normalizedTs });
}

module.exports = {
  getPopularReleases,
  upsertPopularReleases,
  bulkUpdatePopularReleaseQualities,
  updatePopularReleaseQuality,
  pruneExpiredPopularReleases,
  getPopularReleasesMeta,
  loadPopularReleasesMeta,
  setPopularReleasesLastDiscoveryAt,
  clearPopularReleasesCache,
};
