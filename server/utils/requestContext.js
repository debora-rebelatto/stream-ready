const db = require('../../lib/db');
const { checkMovieQuality } = require('../../lib/qualityChecker');
const { getManifest } = require('../../lib/stremioAddon');
const { getUserInfo, saveAccountWatchlist } = require('../../lib/stremioAuth');
const {
  verifyAddonToken,
  isLegacyAddonTokenAllowed,
  decodeUserData,
} = require('../../lib/userData');
const {
  SESSION_COOKIE_NAME,
  ADMIN_COOKIE_NAME,
  parseCookies,
  verifySessionToken,
  verifyAdminSessionToken,
} = require('../../lib/session');
const { buildQualityPatch } = require('./qualityPatch');
const { notificationOperationService } = require('../services/notificationOperationService');

const PORT = process.env.PORT || 7000;
const userSyncThrottle = new Map();
let backgroundCheckRunning = false;

function emptyRequestUser() {
  return {
    authKey: null,
    userId: null,
    userEmail: null,
    user: null,
    userData: { authKey: '', items: [], ids: [] },
    authSource: null,
    tokenVersion: null,
    isAdminVerified: false,
  };
}

function getBaseUrl(req) {
  const host = req.get('host') || `localhost:${PORT}`;
  const protocol =
    req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  return `${protocol}://${host}`;
}

/**
 * Resolves the authenticated caller from either:
 * 1) Stremio Addon URL parameter (:authKey -> st1.<uid>.<sig> or time-limited legacy z_...), OR
 * 2) Browser HttpOnly session cookie (sw_session + optional sw_admin step-up cookie).
 * Never trusts raw x-stremio-auth headers on web APIs.
 */
async function getRequestUser(req) {
  const rawAddonParam = req.params && req.params.authKey ? String(req.params.authKey).trim() : '';

  if (rawAddonParam) {
    if (rawAddonParam.startsWith('st1.')) {
      const verified = verifyAddonToken(rawAddonParam);
      if (!verified.valid || !verified.userId) {
        return emptyRequestUser();
      }

      const isMetaRoute = String(req.path || '').includes('/meta/');
      let bucket = db.findUserBucket ? db.findUserBucket(verified.userId) : null;
      if (!isMetaRoute && typeof db.ensureUserLoaded === 'function') {
        bucket = (await db.ensureUserLoaded(verified.userId)) || bucket;
      }

      const email = bucket?.email || null;
      const isAdmin = Boolean(bucket && (bucket.isAdmin || db.isUserAdmin(bucket)));
      const hasItems = Array.isArray(bucket?.items) && bucket.items.length > 0;
      return {
        authKey: bucket?.settings?.stremioAuthKey || null,
        userId: verified.userId,
        userEmail: email,
        user: bucket
          ? {
              id: verified.userId,
              email: bucket.email,
              isAdmin,
              onboardingCompleted: Boolean(bucket.settings?.onboardingCompleted || hasItems),
            }
          : null,
        userData: { authKey: '', items: [], ids: [] },
        authSource: 'addon_token',
        tokenVersion: 'st1',
        isAdminVerified: false,
      };
    }

    if (!isLegacyAddonTokenAllowed()) {
      return emptyRequestUser();
    }

    const userData = decodeUserData(rawAddonParam);
    const effectiveAuthKey = userData.authKey || rawAddonParam;
    const user = await db.resolveUser(effectiveAuthKey, getUserInfo);
    return {
      authKey: effectiveAuthKey,
      userId: user ? user.id : null,
      userEmail: user ? user.email : null,
      user,
      userData,
      authSource: 'legacy_addon_token',
      tokenVersion: 'legacy',
      isAdminVerified: false,
    };
  }

  const cookies = parseCookies(req.headers?.cookie);
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  const session = verifySessionToken(sessionToken);
  if (!session.valid || !session.userId) {
    return emptyRequestUser();
  }

  let bucket = db.findUserBucket ? db.findUserBucket(session.userId) : null;
  if (typeof db.ensureUserLoaded === 'function') {
    bucket = (await db.ensureUserLoaded(session.userId)) || bucket;
  }
  if (!bucket || !bucket.id) {
    return emptyRequestUser();
  }

  const adminToken = cookies[ADMIN_COOKIE_NAME];
  const adminCheck = verifyAdminSessionToken(adminToken);
  const isAdmin = Boolean(bucket.isAdmin || db.isUserAdmin(bucket));
  const isAdminVerified = Boolean(
    isAdmin && adminCheck.valid && adminCheck.userId === bucket.id
  );
  const hasItems = Array.isArray(bucket.items) && bucket.items.length > 0;

  return {
    authKey: bucket.settings?.stremioAuthKey || null,
    userId: bucket.id,
    userEmail: bucket.email,
    user: {
      id: bucket.id,
      email: bucket.email,
      isAdmin,
      onboardingCompleted: Boolean(bucket.settings?.onboardingCompleted || hasItems),
    },
    userData: { authKey: '', items: [], ids: [] },
    authSource: 'cookie',
    tokenVersion: null,
    isAdminVerified,
  };
}

function isLocalBaseUrl(baseUrl) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(
    String(baseUrl || '').trim()
  );
}

async function syncAddonUrlWithAccount(authKey, baseUrl, userId) {
  if (!authKey || !userId || !baseUrl) return;
  // Never overwrite Stremio cloud addon URL/backup from a localhost dev server
  if (isLocalBaseUrl(baseUrl)) {
    return;
  }
  // Never sync empty/fallback local memory when SUPABASE_URL is set without a working service_role connection
  if (
    process.env.SUPABASE_URL &&
    typeof db.isSupabaseConfigured === 'function' &&
    !db.isSupabaseConfigured()
  ) {
    return;
  }
  try {
    const items = db.getItems(userId);
    const manifest = getManifest(baseUrl, userId);
    await saveAccountWatchlist(authKey, baseUrl, items, manifest, userId);
  } catch (err) {
    console.warn('[AddonSync] Warning syncing addon URL:', err.message);
  }
}

const ON_DEMAND_BATCH_LIMIT = 5;
const CRON_CONCURRENCY = 5;

function getLastCheckedMs(item) {
  if (!item || !item.lastChecked) return 0;
  const parsed = new Date(item.lastChecked).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function sleep(ms) {
  let timeout;
  return new Promise((resolve) => {
    timeout = setTimeout(resolve, ms);
    if (timeout && typeof timeout.unref === 'function') {
      timeout.unref();
    }
  }).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
}

function triggerUserOnDemandSync(authKey, userId) {
  if (!authKey || !userId) return;
  const now = Date.now();
  const lastSync = userSyncThrottle.get(userId) || 0;
  if (now - lastSync < 10 * 60 * 1000) return;
  userSyncThrottle.set(userId, now);

  (async () => {
    try {
      const userSettings = db.getSettings(userId);
      if (userSettings && (userSettings.autoSyncWatched || userSettings.trackWatchlistWatched)) {
        await db.syncWatchedWithStremio(authKey, userId);
      }

      const criteria = db.getUserQualityCriteria(userId);
      const pendingItems = db
        .getItems(userId)
        .filter((i) => !db.isItemReady(i, criteria) && !i.isWatched)
        .sort((a, b) => getLastCheckedMs(a) - getLastCheckedMs(b))
        .slice(0, ON_DEMAND_BATCH_LIMIT);

      await Promise.all(
        pendingItems.map(async (item) => {
          const wasReady = db.isItemReady(item, criteria);
          const q = await checkMovieQuality(item.id, item.type || 'movie', item.name, item.year);
          if (!q || q.error) return;

          const updated = await db.updateItem(item.id, buildQualityPatch(q), userId);
          if (!wasReady && updated && db.isItemReady(updated, criteria) && !item.notifiedAt) {
            await notificationOperationService
              .notifyMovieReady({ userId, movie: updated })
              .catch((e) => console.warn(`[OnDemandSync:${userId}] Notify error:`, e.message));
          }
        })
      );
    } catch (err) {
      console.warn(`[OnDemandSync:${userId}] Check error:`, err.message);
    }
  })();
}

async function runBackgroundCheck() {
  if (backgroundCheckRunning) {
    return { skipped: true, reason: 'already_running' };
  }
  backgroundCheckRunning = true;

  const summary = {
    syncedUsersCount: 0,
    totalPendingItems: 0,
    uniqueCheckedCount: 0,
    newlyReadyCount: 0,
    notificationsSentCount: 0,
  };

  try {
    const batchLimit = process.env.VERCEL ? 30 : 50;
    const useTargetedCron =
      typeof db.isSupabaseConfigured === 'function' &&
      db.isSupabaseConfigured() &&
      typeof db.loadCronPendingBatch === 'function' &&
      typeof db.loadCronAutoSyncUsers === 'function';

    let allPending;
    if (useTargetedCron) {
      allPending = (await db.loadCronPendingBatch(batchLimit)) || [];
    } else {
      if (typeof db.ensureLoaded === 'function') {
        await db.ensureLoaded(true);
      }
      // 1. Prioritize pending movie quality checks & notifications FIRST so slow watched syncs
      // can never starve or time out release detection and alert delivery.
      allPending = db.getAllUsersItems().filter((entry) => {
        if (entry.item.isWatched) return false;
        const criteria = db.getUserQualityCriteria(entry.userId);
        return !db.isItemReady(entry.item, criteria);
      });
    }
    summary.totalPendingItems = allPending.length;

    if (allPending.length > 0) {
      // Group pending items by movie ID so each unique movie is checked once per run
      const groupedByMovieId = new Map();
      for (const entry of allPending) {
        const movieId = entry.item.id;
        if (!movieId) continue;
        const entryCheckMs = getLastCheckedMs(entry.item);
        if (!groupedByMovieId.has(movieId)) {
          groupedByMovieId.set(movieId, {
            sampleItem: entry.item,
            entries: [],
            oldestCheckMs: entryCheckMs,
          });
        }
        const group = groupedByMovieId.get(movieId);
        if (entryCheckMs < group.oldestCheckMs) {
          group.oldestCheckMs = entryCheckMs;
        }
        group.entries.push(entry);
      }

      // Prioritize movies that were least recently checked (or never checked)
      const uniqueMoviesBatch = Array.from(groupedByMovieId.values())
        .sort((a, b) => a.oldestCheckMs - b.oldestCheckMs)
        .slice(0, batchLimit);

      console.log(
        `[AutoChecker] Checking ${uniqueMoviesBatch.length} unique pending movie(s) (across ${allPending.length} total watchlist entries)...`
      );

      for (let i = 0; i < uniqueMoviesBatch.length; i += CRON_CONCURRENCY) {
        const chunk = uniqueMoviesBatch.slice(i, i + CRON_CONCURRENCY);

        await Promise.all(
          chunk.map(async (group) => {
            const { sampleItem, entries } = group;
            const quality = await checkMovieQuality(
              sampleItem.id,
              sampleItem.type || 'movie',
              sampleItem.name,
              sampleItem.year
            );
            summary.uniqueCheckedCount++;

            if (!quality || quality.error) {
              console.warn(
                `[AutoChecker] Skipping update for ${sampleItem.id} (${sampleItem.name}) due to check error:`,
                quality?.error || 'empty result'
              );
              return;
            }

            if (quality.has1080pPlus) {
              summary.newlyReadyCount++;
            }

            for (const { userId, item } of entries) {
              const criteria = db.getUserQualityCriteria(userId);
              const wasReady = db.isItemReady(item, criteria);
              const updated = await db.updateItem(
                item.id,
                buildQualityPatch(quality, { includeExtended: true }),
                userId
              );
              if (!wasReady && updated && db.isItemReady(updated, criteria) && !item.notifiedAt) {
                try {
                  const notifyRes = await notificationOperationService.notifyMovieReady({
                    userId,
                    movie: updated,
                  });
                  if (notifyRes?.sent) {
                    summary.notificationsSentCount++;
                  }
                } catch (notifyErr) {
                  console.warn(`[AutoChecker:${userId}] Notification error:`, notifyErr.message);
                }
              }
            }
          })
        );

        if (i + CRON_CONCURRENCY < uniqueMoviesBatch.length) {
          await sleep(100);
        }
      }
    }

    // 2. Sync watched history in bounded parallel chunks after quality checks complete
    const users = useTargetedCron
      ? await db.loadCronAutoSyncUsers()
      : db
          .getAllUsers()
          .filter((u) => Boolean(u.authKey) && Boolean(u.settings?.autoSyncWatched));
    if (users.length > 0) {
      console.log(
        `[AutoChecker] Syncing watched history from Stremio for ${users.length} user(s) with autoSync enabled...`
      );
      const syncStartMs = Date.now();
      const MAX_WATCHED_SYNC_BUDGET_MS = 15000;

      for (let i = 0; i < users.length; i += CRON_CONCURRENCY) {
        if (Date.now() - syncStartMs >= MAX_WATCHED_SYNC_BUDGET_MS) {
          console.warn(
            `[AutoChecker] Watched sync budget (${MAX_WATCHED_SYNC_BUDGET_MS}ms) reached; remaining users deferred to next run.`
          );
          break;
        }
        const chunk = users.slice(i, i + CRON_CONCURRENCY);
        await Promise.all(
          chunk.map(async (u) => {
            try {
              if (
                !useTargetedCron &&
                u.settings?.syncPreviouslyWatched &&
                typeof db.ensureUserLoaded === 'function'
              ) {
                await db.ensureUserLoaded(u.id);
              }
              const syncRes = await db.syncWatchedWithStremio(u.authKey, u.id);
              summary.syncedUsersCount++;
              if (syncRes.count > 0) {
                console.log(`[AutoChecker:${u.email}] Synced ${syncRes.count} watched movie(s).`);
              }
            } catch (syncErr) {
              console.warn(`[AutoChecker] Error syncing watched for ${u.email}:`, syncErr.message);
            }
          })
        );
      }
    }

    return summary;
  } catch (err) {
    console.error('[AutoChecker Error]', err.message);
    return summary;
  } finally {
    backgroundCheckRunning = false;
  }
}

module.exports = {
  getBaseUrl,
  getRequestUser,
  syncAddonUrlWithAccount,
  userSyncThrottle,
  triggerUserOnDemandSync,
  runBackgroundCheck,
};
