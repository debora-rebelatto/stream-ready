const { isSupabaseConfigured } = require('./db/supabaseClient');
const { isUserAdmin, findUserBucket, ensureUserBucket } = require('./db/memoryStore');
const {
  isBeforeReleaseDate,
  isItemReady,
  isItemUnreleased,
  computeMovieStatus,
  enrichWatchlistItem,
  computeWatchlistStats,
  cleanImdbId,
  isLegitimateMovieId,
} = require('./db/itemMapper');
const { ensureLoaded, supabaseUpsertItems, supabasePatchItem } = require('./db/syncStore');
const {
  ensureUserLoaded,
  ensureUserMetaItemLoaded,
  refreshUserFromSupabase,
} = require('./db/userRefresh');
const { loadCronPendingBatch, loadCronAutoSyncUsers } = require('./db/cronLoader');

module.exports = {
  isSupabaseConfigured,
  ensureLoaded,
  ensureUserLoaded,
  ensureUserMetaItemLoaded,
  refreshUserFromSupabase,
  loadCronPendingBatch,
  loadCronAutoSyncUsers,
  supabaseUpsertItems,
  supabasePatchItem,
  isUserAdmin,
  findUser: findUserBucket,
  findUserBucket,
  ensureUserBucket,
  isBeforeReleaseDate,
  isItemReady,
  isItemUnreleased,
  computeMovieStatus,
  enrichWatchlistItem,
  computeWatchlistStats,
  cleanImdbId,
  isLegitimateMovieId,
  ...require('./db/userStore'),
  ...require('./db/movieStore'),
  ...require('./db/watchlistStore'),
  ...require('./db/topMoviesStore'),
  ...require('./db/popularReleasesStore'),
  ...require('./db/customListStore'),
  ...require('./db/analyticsStore'),
  ...require('./db/pollStore'),
};
