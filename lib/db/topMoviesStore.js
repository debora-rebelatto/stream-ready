const { isSupabaseConfigured, callSupabaseRpc } = require('./supabaseClient');
const { cleanImdbId } = require('./itemMapper');
const { getAllUsersItems } = require('./watchlistStore');

const TOP_MOVIES_CACHE_TTL_MS = 5 * 60 * 1000;
const topMoviesCache = new Map();

function getTopMoviesInMemory(limit = 10) {
  const allUserItems = getAllUsersItems();
  const movieMap = new Map();
  for (const entry of allUserItems) {
    const it = entry.item;
    if (!it || !it.id) continue;
    const movieId = cleanImdbId(it.id);
    if (!movieId) continue;

    const description = it.description || it.overview || it.synopsis || '';
    const genres = Array.isArray(it.genres) ? it.genres : [];

    const existing = movieMap.get(movieId) || {
      id: movieId,
      name: it.name || it.title || 'Unknown Title',
      year: it.year,
      description,
      genres,
      userCount: 0,
      readyCount: 0,
      poster: it.poster,
    };

    existing.userCount++;
    const isReady = Boolean(it.has1080pPlus || it.isReady);
    if (isReady) existing.readyCount++;
    if (!existing.poster && it.poster) existing.poster = it.poster;
    if (!existing.description && description) existing.description = description;
    if ((!existing.genres || existing.genres.length === 0) && genres.length > 0) {
      existing.genres = genres;
    }
    if (
      it.bestQuality &&
      (!existing.bestQuality || existing.bestQuality === 'Pending' || existing.bestQuality === 'Watched')
    ) {
      existing.bestQuality = it.bestQuality;
    }

    movieMap.set(movieId, existing);
  }

  return Array.from(movieMap.values())
    .sort((a, b) => b.userCount - a.userCount)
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

module.exports = {
  getTopMoviesInMemory,
  getTopCommunityMovies,
};
