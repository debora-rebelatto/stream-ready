const {
  popularReleasesRepository,
  userRepository,
  watchlistRepository,
} = require('../repositories');
const { syncPopularNewReleases, isWithinPopularWindow } = require('../../lib/popularReleases');

let inFlightInitialDiscovery = null;

function getUserCriteria(userId) {
  const userSettings = (userId && userRepository.getSettings(userId)) || {};
  return {
    minQuality: userSettings.minQuality || '1080p',
    minAudio: userSettings.minAudio || 'any',
  };
}

async function listPopularReleasesForUser({ userId } = {}) {
  if (userId && !userRepository.findUserBucket?.(userId)) {
    await userRepository.ensureUserLoaded(userId);
  }

  let rawReleases = await popularReleasesRepository.getPopularReleases();
  const now = Date.now();

  if (rawReleases.length === 0) {
    if (!inFlightInitialDiscovery) {
      inFlightInitialDiscovery = syncPopularNewReleases({
        forceDiscovery: true,
        checkBatchLimit: 0,
        maxDurationMs: process.env.VERCEL ? 4500 : 10000,
        repository: popularReleasesRepository,
        nowMs: now,
      }).finally(() => {
        inFlightInitialDiscovery = null;
      });
    }
    await inFlightInitialDiscovery;
    rawReleases = await popularReleasesRepository.getPopularReleases();
  }

  const activeReleases = rawReleases.filter((item) => isWithinPopularWindow(item, now));
  const criteria = getUserCriteria(userId);
  const userItems = userId ? watchlistRepository.getItems(userId) : [];
  const userItemsById = new Map(userItems.map((item) => [item.id, item]));

  const enrichedItems = activeReleases.map((release) => {
    const personalItem = userItemsById.get(release.id) || null;
    const merged = {
      ...release,
      isPopularRelease: true,
      isInWatchlist: Boolean(personalItem),
      customLists: personalItem && Array.isArray(personalItem.customLists) ? personalItem.customLists : [],
      isWatched: Boolean(personalItem?.isWatched),
      watchedAt: personalItem?.watchedAt || null,
    };
    return popularReleasesRepository.enrichWatchlistItem(merged, criteria);
  });

  const stats = popularReleasesRepository.computeWatchlistStats(enrichedItems, criteria);
  const meta = popularReleasesRepository.getPopularReleasesMeta();

  return {
    success: true,
    items: enrichedItems,
    stats,
    lastSyncedAt: meta.lastCheckedAt || (meta.lastDiscoveryAt ? new Date(meta.lastDiscoveryAt).toISOString() : null),
  };
}

async function runCronPopularReleasesSync({ sharedQualityCache } = {}) {
  const checkBatchLimit = process.env.VERCEL ? 12 : 20;
  return syncPopularNewReleases({
    forceDiscovery: false,
    checkBatchLimit,
    repository: popularReleasesRepository,
    sharedQualityCache,
  });
}

const popularReleasesOperationService = {
  listPopularReleasesForUser,
  runCronPopularReleasesSync,
};

module.exports = { popularReleasesOperationService };
