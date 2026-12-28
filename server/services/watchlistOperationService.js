const { userRepository, watchlistRepository, customListRepository } = require('../repositories');
const qualityChecker = require('../../lib/qualityChecker');
const cinemeta = require('../../lib/cinemeta');
const { getAccountWatchlist } = require('../../lib/stremioAuth');
const tmdb = require('../../lib/tmdb');
const {
  syncAddonUrlWithAccount,
  triggerUserOnDemandSync,
} = require('../utils/requestContext');
const { buildQualityPatch } = require('../utils/qualityPatch');

async function restoreCloudWatchlistIfEmpty(authKey, userId, logPrefix = 'watchlist') {
  if (!authKey || !userId) return;
  if (watchlistRepository.getItems(userId).length > 0) return;

  try {
    const cloudItems = await getAccountWatchlist(authKey);
    if (Array.isArray(cloudItems) && cloudItems.length > 0) {
      const missing = cloudItems.filter((it) => it && it.id && !watchlistRepository.getItem(it.id, userId));
      if (missing.length > 0) {
        if (typeof watchlistRepository.addItemsBatch === 'function') {
          await watchlistRepository.addItemsBatch(missing, userId);
        } else {
          for (const it of missing) await watchlistRepository.addItem(it, userId);
        }
      }
    }
  } catch (e) {
    console.warn(`[Persistence:${logPrefix}] Cloud restore warning:`, e.message);
  }
}

function getUserCriteria(userId) {
  const userSettings = userRepository.getSettings(userId) || {};
  return {
    minQuality: userSettings.minQuality || '1080p',
    minAudio: userSettings.minAudio || 'any',
  };
}

function enrichItemForUser(item, userId) {
  if (!item) return item;
  return watchlistRepository.enrichWatchlistItem(item, getUserCriteria(userId));
}

async function listUserItems({ authKey, userId, filter, tab, listId }) {
  if (!authKey || !userId) {
    return {
      items: [],
      stats: { total: 0, ready: 0, pending: 0, unreleased: 0, watched: 0 },
      requireAuth: true,
    };
  }

  await userRepository.ensureUserLoaded(userId, {
    forceRefresh: Boolean(process.env.VERCEL),
  });

  triggerUserOnDemandSync(authKey, userId);
  await restoreCloudWatchlistIfEmpty(authKey, userId, 'api/items');
  await backfillMissingReleaseDates(userId);

  const effectiveFilter = tab || filter;
  let items = watchlistRepository.getEnrichedItems(userId);

  if (listId) {
    items = items.filter((i) => Array.isArray(i.customLists) && i.customLists.includes(listId));
  }

  if (effectiveFilter === 'watched') {
    items = items.filter((i) => Boolean(i.computed?.isWatched));
  } else if (effectiveFilter === 'ready') {
    items = items.filter((i) => !i.computed?.isWatched && Boolean(i.computed?.isReady));
  } else if (effectiveFilter === 'pending') {
    items = items.filter(
      (i) => !i.computed?.isWatched && !i.computed?.isReady && !i.computed?.isUnreleased
    );
  } else if (effectiveFilter === 'unreleased') {
    items = items.filter((i) => !i.computed?.isWatched && Boolean(i.computed?.isUnreleased));
  } else if (effectiveFilter === 'unwatched') {
    items = items.filter((i) => !i.computed?.isWatched);
  }

  return {
    items,
    stats: watchlistRepository.getStats(userId),
    requireAuth: false,
  };
}

async function searchMovieCatalog(query = '') {
  if (!String(query).trim()) return [];
  const results = await cinemeta.searchMovies(query);
  return (results || []).filter((item) => !item.type || item.type === 'movie');
}

async function getTrendingMovies(rawLimit) {
  const limit = Math.min(Math.max(parseInt(rawLimit, 10) || 9, 1), 20);
  return tmdb.getTrendingMovies(limit);
}

function sanitizeCustomListIds(userId, rawCustomLists) {
  if (!Array.isArray(rawCustomLists) || rawCustomLists.length === 0) {
    return [];
  }
  const userLists = customListRepository.getCustomLists(userId) || [];
  const validIds = new Set(userLists.map((l) => l.id));
  const unique = [];
  const seen = new Set();
  for (const id of rawCustomLists) {
    const clean = typeof id === 'string' ? id.trim() : '';
    if (clean && validIds.has(clean) && !seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  }
  return unique;
}

async function addMovieToWatchlist({ authKey, userId, id, type = 'movie', customLists, baseUrl }) {
  if (type === 'series') {
    const err = new Error('Only movies are supported. Series cannot be added.');
    err.statusCode = 400;
    throw err;
  }
  if (!id) {
    const err = new Error('Movie ID is required (e.g. tt1234567)');
    err.statusCode = 400;
    throw err;
  }

  let normalizedId = String(id);
  const imdbMatch = normalizedId.match(/tt\d{7,8}/i);
  if (imdbMatch) {
    normalizedId = imdbMatch[0];
  }

  const validListIds = sanitizeCustomListIds(userId, customLists);
  const existing = watchlistRepository.getItem(normalizedId, userId);
  if (existing) {
    if (validListIds.length > 0) {
      const mergedLists = Array.from(
        new Set([...(Array.isArray(existing.customLists) ? existing.customLists : []), ...validListIds])
      );
      const updated = await customListRepository.setItemCustomLists(userId, normalizedId, mergedLists);
      if (baseUrl) {
        syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
      }
      return {
        success: true,
        item: enrichItemForUser(updated || existing, userId),
        stats: watchlistRepository.getStats(userId),
        message: 'Item updated with selected list(s)',
      };
    }

    return {
      success: true,
      item: enrichItemForUser(existing, userId),
      stats: watchlistRepository.getStats(userId),
      message: 'Item is already in your watchlist',
    };
  }

  const cachedMap =
    typeof watchlistRepository.getCachedMovies === 'function'
      ? await watchlistRepository.getCachedMovies([normalizedId])
      : new Map();
  const cachedMovie = cachedMap.get(normalizedId) || null;

  let meta;
  let reusedCompleteMetadata = false;
  if (cachedMovie && cachedMovie.hasCompleteMetadata && cachedMovie.releaseDate) {
    meta = {
      id: normalizedId,
      type: 'movie',
      name: cachedMovie.name,
      year: cachedMovie.year,
      released: cachedMovie.releaseDate,
      poster: cachedMovie.poster,
      banner: '',
      description: '',
      imdbRating: '',
    };
    reusedCompleteMetadata = true;
  } else {
    meta = await cinemeta.getMeta('movie', normalizedId);
    if (!meta || (meta.type && meta.type !== 'movie')) {
      const err = new Error('Only movies are supported. Series cannot be added.');
      err.statusCode = 400;
      throw err;
    }
  }

  let qualityPatch;
  let skipMovieUpsert = false;
  if (cachedMovie && cachedMovie.isFresh) {
    qualityPatch = {
      has1080pPlus: Boolean(cachedMovie.has1080pPlus),
      bestQuality: cachedMovie.bestQuality || 'Pending',
      hasAtmos: Boolean(cachedMovie.hasAtmos),
      audioFormat: cachedMovie.audioFormat || '',
      streamCount: Number(cachedMovie.streamCount || 0),
      lastChecked: cachedMovie.lastChecked,
      ...(cachedMovie.readyAt ? { readyAt: cachedMovie.readyAt } : {}),
      ...(cachedMovie.releaseDate ? { releaseDate: cachedMovie.releaseDate } : {}),
    };
    skipMovieUpsert = reusedCompleteMetadata;
  } else {
    const quality = await qualityChecker.checkMovieQuality(normalizedId, 'movie', meta.name, meta.year);
    qualityPatch = buildQualityPatch(quality);
  }

  const saved = await watchlistRepository.addItem(
    {
      id: meta.id || normalizedId,
      type: 'movie',
      name: meta.name,
      year: meta.year,
      releaseDate: meta.released || cachedMovie?.releaseDate || null,
      poster: meta.poster,
      banner: meta.banner || '',
      description: meta.description || '',
      imdbRating: meta.imdbRating ? String(meta.imdbRating) : '',
      customLists: validListIds,
      ...qualityPatch,
    },
    userId,
    { skipMovieUpsert }
  );

  if (baseUrl) {
    syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
  }

  return {
    success: true,
    item: enrichItemForUser(saved, userId),
    stats: watchlistRepository.getStats(userId),
  };
}

const LIST_BACKFILL_LIMIT = 15;
const LIST_BACKFILL_BUDGET_MS = 2500;

async function backfillMissingReleaseDates(userId) {
  const candidates = watchlistRepository
    .getItems(userId)
    .filter((i) => !i.isWatched && !i.releaseDate && !i.released)
    .sort((a, b) => Number(Boolean(a.has1080pPlus)) - Number(Boolean(b.has1080pPlus)))
    .slice(0, LIST_BACKFILL_LIMIT);

  if (candidates.length === 0) return;

  let budgetTimer;
  try {
    const work = (async () => {
      const resolvedMovies = [];

      await Promise.all(
        candidates.map(async (item) => {
          try {
            const meta = await cinemeta.getMeta(item.type || 'movie', item.id);
            const releaseDate = meta?.released || meta?.releaseDate || null;
            if (releaseDate) {
              item.releaseDate = releaseDate;
              resolvedMovies.push({ ...item, releaseDate });
            }
          } catch (err) {
            console.warn(`[Watchlist] Release date lookup skipped for ${item.id}:`, err?.message || err);
          }
        })
      );

      if (resolvedMovies.length > 0 && typeof watchlistRepository.bulkUpsertMovies === 'function') {
        await watchlistRepository.bulkUpsertMovies(resolvedMovies);
      }
    })();

    const budget = new Promise((resolve) => {
      budgetTimer = setTimeout(resolve, LIST_BACKFILL_BUDGET_MS);
      if (budgetTimer && typeof budgetTimer.unref === 'function') {
        budgetTimer.unref();
      }
    });
    await Promise.race([work, budget]);
  } finally {
    if (budgetTimer) clearTimeout(budgetTimer);
  }
}

async function resolveMissingReleaseDate(item, userId) {
  if (!item || item.releaseDate || item.released) return item;
  try {
    const meta = await cinemeta.getMeta(item.type || 'movie', item.id);
    const releaseDate = meta?.released || meta?.releaseDate || null;
    if (releaseDate) {
      return (
        (await watchlistRepository.updateItem(item.id, { releaseDate }, userId)) || {
          ...item,
          releaseDate,
        }
      );
    }
  } catch (err) {
    console.warn(`[Watchlist] Release date lookup skipped for ${item.id}:`, err?.message || err);
  }
  return item;
}

async function fetchMissingMetaSafe(item) {
  if (!item || item.releaseDate || item.released) return null;
  try {
    return await cinemeta.getMeta(item.type || 'movie', item.id);
  } catch {
    return null;
  }
}

async function recheckSingleMovie({ userId, id }) {
  const item = watchlistRepository.getItem(id, userId);
  if (!item) {
    const err = new Error('Item not found in watchlist');
    err.statusCode = 404;
    throw err;
  }

  const criteria = getUserCriteria(userId);
  const wasReady = watchlistRepository.isItemReady(item, criteria);
  const [quality, meta] = await Promise.all([
    qualityChecker.checkMovieQuality(id, item.type || 'movie', item.name, item.year),
    fetchMissingMetaSafe(item),
  ]);
  const patch = buildQualityPatch(quality);
  if (!patch.releaseDate && meta?.released) {
    patch.releaseDate = meta.released;
  }

  const updated = await watchlistRepository.updateItem(id, patch, userId);
  const enriched = enrichItemForUser(updated, userId);

  return {
    success: true,
    item: enriched,
    becameReady: !wasReady && Boolean(enriched?.computed?.isReady),
    stats: watchlistRepository.getStats(userId),
  };
}

async function removeMovie({ authKey, userId, id, baseUrl }) {
  const removed = await watchlistRepository.removeItem(id, userId);
  if (baseUrl) {
    syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
  }
  return {
    success: removed,
    stats: watchlistRepository.getStats(userId),
  };
}

async function toggleMovieWatched({ authKey, userId, id, watched, baseUrl }) {
  const existing = watchlistRepository.getItem(id, userId);
  if (!existing) {
    const err = new Error('Item not found in watchlist');
    err.statusCode = 404;
    throw err;
  }

  const shouldMarkWatched = watched !== false;
  if (shouldMarkWatched) {
    const targetItem = await resolveMissingReleaseDate(existing, userId);
    if (watchlistRepository.isBeforeReleaseDate(targetItem)) {
      const err = new Error(
        'Cannot mark an unreleased movie as watched before its release date.'
      );
      err.statusCode = 400;
      err.code = 'UNRELEASED_MOVIE';
      err.item = enrichItemForUser(targetItem, userId);
      err.stats = watchlistRepository.getStats(userId);
      throw err;
    }
  }

  const updated = await watchlistRepository.setWatched(id, shouldMarkWatched, userId);
  if (!updated) {
    const err = new Error('Item not found in watchlist');
    err.statusCode = 404;
    throw err;
  }

  if (baseUrl) {
    syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
  }

  return {
    success: true,
    item: enrichItemForUser(updated, userId),
    stats: watchlistRepository.getStats(userId),
  };
}

async function syncWatchedHistory({ authKey, userId, baseUrl }) {
  const result = await watchlistRepository.syncWatchedWithStremio(authKey, userId);

  if (baseUrl) {
    syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
  }

  return {
    success: true,
    result,
    items: watchlistRepository.getEnrichedItems(userId),
    stats: watchlistRepository.getStats(userId),
  };
}

async function syncClientBatch({ authKey, userId, clientItems, baseUrl }) {
  if (!Array.isArray(clientItems) || clientItems.length === 0) {
    return {
      success: true,
      count: 0,
      items: watchlistRepository.getEnrichedItems(userId),
      stats: watchlistRepository.getStats(userId),
    };
  }

  const pendingQualityLookups = [];
  const rawNewItems = [];
  const seenIds = new Set();

  for (const item of clientItems) {
    if (!item || !item.id || seenIds.has(item.id)) continue;
    if (!watchlistRepository.getItem(item.id, userId)) {
      seenIds.add(item.id);
      const sanitizedItem =
        item.isWatched && watchlistRepository.isBeforeReleaseDate(item)
          ? { ...item, isWatched: false, watchedAt: null }
          : { ...item };
      rawNewItems.push(sanitizedItem);
    }
  }

  const cachedMap =
    rawNewItems.length > 0 && typeof watchlistRepository.getCachedMovies === 'function'
      ? await watchlistRepository.getCachedMovies(rawNewItems.map((i) => i.id))
      : new Map();

  for (const sanitizedItem of rawNewItems) {
    const needsCheck =
      !sanitizedItem.bestQuality ||
      sanitizedItem.bestQuality === 'Pending' ||
      sanitizedItem.bestQuality === 'Pendente' ||
      sanitizedItem.bestQuality === 'Checking...' ||
      sanitizedItem.bestQuality === 'Verificando...';

    if (needsCheck) {
      const cached = cachedMap.get(sanitizedItem.id);
      if (cached && cached.isFresh) {
        Object.assign(sanitizedItem, {
          has1080pPlus: cached.has1080pPlus,
          bestQuality: cached.bestQuality,
          hasAtmos: cached.hasAtmos,
          audioFormat: cached.audioFormat,
          streamCount: cached.streamCount,
          lastChecked: cached.lastChecked,
          ...(cached.readyAt ? { readyAt: cached.readyAt } : {}),
        });
      } else {
        pendingQualityLookups.push(sanitizedItem);
      }
    }
  }

  const added = rawNewItems.length;
  if (added > 0) {
    if (typeof watchlistRepository.addItemsBatch === 'function') {
      await watchlistRepository.addItemsBatch(rawNewItems, userId);
    } else {
      for (const it of rawNewItems) await watchlistRepository.addItem(it, userId);
    }
  }

  if (pendingQualityLookups.length > 0) {
    Promise.all(
      pendingQualityLookups.map((it) =>
        qualityChecker
          .checkMovieQuality(it.id, it.type || 'movie', it.name, it.year)
          .then((q) => (q && !q.error ? { ...it, ...buildQualityPatch(q, { includeLastChecked: false }) } : null))
          .catch(() => null)
      )
    )
      .then((checked) => {
        const valid = checked.filter(Boolean);
        if (valid.length === 0) return;
        if (typeof watchlistRepository.bulkUpsertMovies === 'function') {
          return watchlistRepository.bulkUpsertMovies(valid);
        }
        return Promise.all(valid.map((v) => watchlistRepository.updateItem(v.id, v, userId)));
      })
      .catch(() => {});
  }

  if (added > 0 && baseUrl) {
    syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
  }

  return {
    success: true,
    added,
    items: watchlistRepository.getEnrichedItems(userId),
    stats: watchlistRepository.getStats(userId),
  };
}

async function exportWatchlist({ authKey, userId }) {
  if (userId) await userRepository.ensureUserLoaded(userId);
  await restoreCloudWatchlistIfEmpty(authKey, userId, 'api/export');
  return watchlistRepository.getItems(userId);
}

async function importWatchlist({ authKey, userId, items, baseUrl }) {
  if (userId) await userRepository.ensureUserLoaded(userId);
  if (!Array.isArray(items)) {
    const err = new Error('Invalid items array');
    err.statusCode = 400;
    throw err;
  }

  const sanitizedBatch = [];
  for (const item of items) {
    if (item && item.id && item.name) {
      const sanitizedItem =
        item.isWatched && watchlistRepository.isBeforeReleaseDate(item)
          ? { ...item, isWatched: false, watchedAt: null }
          : item;
      sanitizedBatch.push(sanitizedItem);
    }
  }

  const addedCount = sanitizedBatch.length;
  if (addedCount > 0) {
    if (typeof watchlistRepository.addItemsBatch === 'function') {
      await watchlistRepository.addItemsBatch(sanitizedBatch, userId);
    } else {
      for (const it of sanitizedBatch) await watchlistRepository.addItem(it, userId);
    }
  }

  if (addedCount > 0 && authKey && baseUrl) {
    syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
  }

  return {
    success: true,
    addedCount,
    stats: watchlistRepository.getStats(userId),
  };
}

const watchlistOperationService = {
  restoreCloudWatchlistIfEmpty,
  listUserItems,
  searchMovieCatalog,
  getTrendingMovies,
  addMovieToWatchlist,
  recheckSingleMovie,
  removeMovie,
  toggleMovieWatched,
  syncWatchedHistory,
  syncClientBatch,
  exportWatchlist,
  importWatchlist,
};

module.exports = { watchlistOperationService };
