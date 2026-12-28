const { isSupabaseConfigured, callSupabaseRpc } = require('./supabaseClient');
const { extractUtcDayString, extractReleaseYear } = require('./qualityEvaluator');
const { cleanImdbId } = require('./itemMapper');
const { initMemoryCache } = require('./memoryStore');
const { getAllUsersItems } = require('./watchlistStore');

const TOP_MOVIES_CACHE_TTL_MS = 5 * 60 * 1000;
const topMoviesCache = new Map();
const topUnreleasedCache = new Map();

function aggregateTrackedMovies(options = {}) {
  const excludeWatched = Boolean(options.excludeWatched);
  const allUserItems = getAllUsersItems();
  const cache = initMemoryCache();
  const movieMap = new Map();

  for (const entry of allUserItems) {
    const it = entry.item;
    if (!it || !it.id) continue;
    if (excludeWatched && Boolean(it.isWatched || it.watched)) continue;
    const movieId = cleanImdbId(it.id);
    if (!movieId) continue;

    const canonical = cache.moviesById?.[movieId] || null;
    const description = it.description || it.overview || it.synopsis || '';
    const genres = Array.isArray(it.genres) ? it.genres : [];
    const releaseDate =
      canonical?.releaseDate || it.releaseDate || it.released || it.release_date || null;

    const existing = movieMap.get(movieId) || {
      id: movieId,
      name: canonical?.name || it.name || it.title || 'Unknown Title',
      year: canonical?.year || it.year,
      releaseDate,
      description,
      genres,
      userCount: 0,
      readyCount: 0,
      streamCount: 0,
      has1080pPlus: false,
      poster: canonical?.poster || it.poster,
      bestQuality: canonical?.bestQuality || it.bestQuality || 'Pending',
      _trackedUsers: new Set(),
    };

    const userKey = entry.userId || `${movieId}_${existing.userCount}`;
    if (!existing._trackedUsers.has(userKey)) {
      existing._trackedUsers.add(userKey);
      existing.userCount++;
      const isReady = Boolean(canonical?.has1080pPlus ?? (it.has1080pPlus || it.isReady));
      if (isReady) existing.readyCount++;
    }

    if (Boolean(canonical?.has1080pPlus ?? (it.has1080pPlus || it.isReady))) {
      existing.has1080pPlus = true;
    }
    const streams = Number(canonical?.streamCount ?? it.streamCount ?? 0);
    if (streams > existing.streamCount) existing.streamCount = streams;
    if (!existing.poster && (canonical?.poster || it.poster)) {
      existing.poster = canonical?.poster || it.poster;
    }
    if (!existing.releaseDate && releaseDate) existing.releaseDate = releaseDate;
    if (!existing.year && (canonical?.year || it.year)) {
      existing.year = canonical?.year || it.year;
    }
    if (!existing.description && description) existing.description = description;
    if ((!existing.genres || existing.genres.length === 0) && genres.length > 0) {
      existing.genres = genres;
    }
    const candidateQuality = canonical?.bestQuality || it.bestQuality;
    if (
      candidateQuality &&
      (!existing.bestQuality ||
        existing.bestQuality === 'Pending' ||
        existing.bestQuality === 'Watched')
    ) {
      existing.bestQuality = candidateQuality;
    }

    movieMap.set(movieId, existing);
  }

  return Array.from(movieMap.values()).map(({ _trackedUsers, ...rest }) => rest);
}

function isAggregatedMovieUnreleased(movie, nowMs = Date.now()) {
  if (!movie) return false;
  const currentDay = new Date(nowMs).toISOString().slice(0, 10);
  const currentYear = new Date(nowMs).getUTCFullYear();
  const releaseDay = extractUtcDayString(movie.releaseDate);
  if (releaseDay) {
    return releaseDay > currentDay;
  }

  const releaseYear = extractReleaseYear(movie.year);
  if (releaseYear !== null && releaseYear > currentYear) {
    return true;
  }
  if (movie.has1080pPlus || movie.readyCount > 0) {
    return false;
  }
  const rawQuality = String(movie.bestQuality || 'Pending');
  if (
    /ainda não lançado|não lançado|indisponível|unreleased|not released|unavailable/i.test(
      rawQuality
    )
  ) {
    return true;
  }
  if (releaseYear !== null && releaseYear < currentYear) {
    return false;
  }
  return (
    (!movie.streamCount || movie.streamCount === 0) &&
    !/cam|theater|gravação de cinema|check error|erro na verificação|720p|1080p|2160p|4k/i.test(
      rawQuality
    )
  );
}

function getTopMoviesInMemory(limit = 10) {
  return aggregateTrackedMovies({ excludeWatched: false })
    .map(({ streamCount: _sc, has1080pPlus: _hp, ...movie }) => movie)
    .sort((a, b) => b.userCount - a.userCount)
    .slice(0, limit);
}

function getTopUnreleasedMoviesInMemory(limit = 10, nowMs = Date.now()) {
  return aggregateTrackedMovies({ excludeWatched: true })
    .filter((movie) => isAggregatedMovieUnreleased(movie, nowMs))
    .map(({ streamCount: _sc, has1080pPlus: _hp, ...movie }) => ({
      ...movie,
      readyCount: 0,
      bestQuality: 'Unreleased',
    }))
    .sort((a, b) => {
      if (b.userCount !== a.userCount) return b.userCount - a.userCount;
      const dayA = extractUtcDayString(a.releaseDate) || '9999-12-31';
      const dayB = extractUtcDayString(b.releaseDate) || '9999-12-31';
      if (dayA !== dayB) return dayA.localeCompare(dayB);
      return String(a.name || '').localeCompare(String(b.name || ''));
    })
    .slice(0, limit);
}

/**
 * Fetches top community movies via Postgres RPC (or in-memory store in local/test mode).
 */
async function getTopCommunityMovies(rawLimit = 3) {
  const limit = Math.min(Math.max(parseInt(rawLimit, 10) || 3, 1), 20);
  if (!isSupabaseConfigured()) {
    return getTopMoviesInMemory(limit);
  }

  const cached = topMoviesCache.get(limit);
  if (cached && Date.now() - cached.ts < TOP_MOVIES_CACHE_TTL_MS) {
    return cached.data;
  }

  const rows = await callSupabaseRpc('get_top_community_movies', { p_limit: limit });
  if (!Array.isArray(rows)) {
    return cached ? cached.data : [];
  }

  const formatted = rows.map((r) => ({
    id: r.id,
    name: r.name || r.id,
    year: r.year || '',
    releaseDate: r.releaseDate || r.release_date || null,
    description: '',
    genres: [],
    userCount: Number(r.userCount || 0),
    readyCount: Number(r.readyCount || 0),
    poster: r.poster || '',
    bestQuality: r.bestQuality || 'Pending',
  }));
  topMoviesCache.set(limit, { data: formatted, ts: Date.now() });
  return formatted;
}

/**
 * Fetches top tracked unreleased movies via Postgres RPC (or in-memory store in local/test mode).
 */
async function getTopUnreleasedMovies(rawLimit = 10) {
  const limit = Math.min(Math.max(parseInt(rawLimit, 10) || 10, 1), 20);
  if (!isSupabaseConfigured()) {
    return getTopUnreleasedMoviesInMemory(limit);
  }

  const cached = topUnreleasedCache.get(limit);
  if (cached && Date.now() - cached.ts < TOP_MOVIES_CACHE_TTL_MS) {
    return cached.data;
  }

  const rows = await callSupabaseRpc('get_top_unreleased_movies', { p_limit: limit });
  if (!Array.isArray(rows)) {
    return cached ? cached.data : [];
  }

  const formatted = rows.map((r) => ({
    id: r.id,
    name: r.name || r.id,
    year: r.year || '',
    releaseDate: r.releaseDate || r.release_date || null,
    description: '',
    genres: [],
    userCount: Number(r.userCount || 0),
    readyCount: 0,
    poster: r.poster || '',
    bestQuality: 'Unreleased',
  }));
  topUnreleasedCache.set(limit, { data: formatted, ts: Date.now() });
  return formatted;
}

module.exports = {
  isAggregatedMovieUnreleased,
  getTopMoviesInMemory,
  getTopUnreleasedMoviesInMemory,
  getTopCommunityMovies,
  getTopUnreleasedMovies,
};
