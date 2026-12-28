const db = require('../../lib/db');

const watchlistRepository = {
  getItems: (userId) => db.getItems(userId),
  getEnrichedItems: (userId) => db.getEnrichedItems(userId),
  getAllUsersItems: () => db.getAllUsersItems(),
  getItem: (id, userId) => db.getItem(id, userId),
  addItem: (item, userId) => db.addItem(item, userId),
  updateItem: (id, patch, userId) => db.updateItem(id, patch, userId),
  removeItem: (id, userId) => db.removeItem(id, userId),
  setWatched: (id, watched, userId) => db.setWatched(id, watched, userId),
  syncWatchedWithStremio: (authKey, userId, options) =>
    db.syncWatchedWithStremio(authKey, userId, options),
  getStats: (userId) => db.getStats(userId),
  isBeforeReleaseDate: (item, nowMs) => db.isBeforeReleaseDate(item, nowMs),
  isItemReady: (item, globalMinQuality, globalMinAudio) =>
    db.isItemReady(item, globalMinQuality, globalMinAudio),
  isItemUnreleased: (item) => db.isItemUnreleased(item),
  computeMovieStatus: (item, criteria, legacyMinAudio) =>
    db.computeMovieStatus(item, criteria, legacyMinAudio),
  enrichWatchlistItem: (item, criteria, legacyMinAudio) =>
    db.enrichWatchlistItem(item, criteria, legacyMinAudio),
  cleanImdbId: (rawId) => db.cleanImdbId(rawId),
  isLegitimateMovieId: (rawId) => db.isLegitimateMovieId(rawId),
  getTopMovies: (limit = 10) => db.getTopMoviesInMemory(limit),
  getTopUnreleasedMovies: (limit = 10) => db.getTopUnreleasedMoviesInMemory(limit),
  getTopCommunityMovies: (limit = 3) => db.getTopCommunityMovies(limit),
  fetchTopUnreleasedMovies: (limit = 10) => db.getTopUnreleasedMovies(limit),
};

module.exports = { watchlistRepository };
