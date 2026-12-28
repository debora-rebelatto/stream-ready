const db = require('../../lib/db');

const popularReleasesRepository = {
  getPopularReleases: () => db.getPopularReleases(),
  upsertPopularReleases: (entries) => db.upsertPopularReleases(entries),
  bulkUpdatePopularReleaseQualities: (patches) => db.bulkUpdatePopularReleaseQualities(patches),
  updatePopularReleaseQuality: (imdbId, patch) => db.updatePopularReleaseQuality(imdbId, patch),
  pruneExpiredPopularReleases: (cutoffDateStr, fallbackCutoffIso) =>
    db.pruneExpiredPopularReleases(cutoffDateStr, fallbackCutoffIso),
  getPopularReleasesMeta: () =>
    typeof db.getPopularReleasesMeta === 'function'
      ? db.getPopularReleasesMeta()
      : { lastDiscoveryAt: 0, lastCheckedAt: null },
  loadPopularReleasesMeta: () =>
    typeof db.loadPopularReleasesMeta === 'function'
      ? db.loadPopularReleasesMeta()
      : Promise.resolve(
          typeof db.getPopularReleasesMeta === 'function'
            ? db.getPopularReleasesMeta()
            : { lastDiscoveryAt: 0, lastCheckedAt: null }
        ),
  setPopularReleasesLastDiscoveryAt: (ts) => db.setPopularReleasesLastDiscoveryAt(ts),
  clearPopularReleasesCache: () => db.clearPopularReleasesCache(),
  enrichWatchlistItem: (item, criteria, legacyMinAudio) =>
    db.enrichWatchlistItem(item, criteria, legacyMinAudio),
  computeWatchlistStats: (items, criteria, legacyMinAudio) =>
    db.computeWatchlistStats(items, criteria, legacyMinAudio),
};

module.exports = { popularReleasesRepository };
