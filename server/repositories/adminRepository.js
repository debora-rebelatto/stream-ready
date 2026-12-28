const db = require('../../lib/db');
const { buildAdminAnalyticsReport, formatPollMetrics } = require('../../lib/adminAnalytics');
const { watchlistRepository } = require('./watchlistRepository');

/**
 * Retrieves aggregated admin analytics via Postgres RPC in Supabase mode,
 * or aggregates in-memory data in local/test mode.
 */
async function getAdminAnalytics(timeRange = 'all') {
  if (typeof db.isSupabaseConfigured === 'function' && db.isSupabaseConfigured()) {
    const snapshot = await db.getAdminAnalyticsSnapshot(timeRange);
    if (!snapshot || typeof snapshot !== 'object') {
      throw new Error('Failed to load admin analytics snapshot from Supabase');
    }
    const topUnreleasedMovies = Array.isArray(snapshot.topUnreleasedMovies)
      ? snapshot.topUnreleasedMovies
      : await watchlistRepository.fetchTopUnreleasedMovies(10);
    return {
      ...snapshot,
      topUnreleasedMovies,
      pollResults: formatPollMetrics(snapshot.pollResults),
    };
  }

  await db.ensureLoaded();

  const users = db.getAllUsers() || [];
  const allUserItems = db.getAllUsersItems() || [];
  const rawEvents = (await db.getAnalyticsRawEvents(5000)) || [];
  const pollResults = (await db.getPollResults()) || {
    totalVotes: 0,
    votes: {},
    customFeedback: [],
  };
  const topMovies = watchlistRepository.getTopMovies(10);
  const topUnreleasedMovies = watchlistRepository.getTopUnreleasedMovies(10);

  return buildAdminAnalyticsReport({
    users,
    allUserItems,
    rawEvents,
    pollResults,
    topMovies,
    topUnreleasedMovies,
    timeRange,
    isItemReady: db.isItemReady ? (item, minQ) => db.isItemReady(item, minQ) : undefined,
  });
}

const adminRepository = {
  getAdminAnalytics,
};

module.exports = { adminRepository };
