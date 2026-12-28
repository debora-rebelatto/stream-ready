const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;
const THIRTY_DAYS_MS = 30 * ONE_DAY_MS;

export const POLL_OPTION_LABELS: Record<string, string> = {
  tv_shows: 'TV Shows and Series support',
  import_lists: '1-Click import from Letterboxd/Trakt/IMDb',
  debrid_filters: 'Real-Debrid and provider source filtering',
  share_lists: 'Public list sharing with friends',
  other: 'Other community ideas',
};

/**
 * Safely computes a rounded percentage from a numerator and denominator.
 */
export function calculatePercentage(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/**
 * Calculates unique active user counts across 24h, 7d, and 30d windows from raw events.
 */
export function calculateActiveUsers(rawEvents: any[] = [], now = Date.now()) {
  const active24hSet = new Set<string>();
  const active7dSet = new Set<string>();
  const active30dSet = new Set<string>();

  for (const ev of rawEvents) {
    if (!ev || !ev.created_at) continue;
    const evTime = new Date(ev.created_at).getTime();
    if (isNaN(evTime)) continue;

    const diff = now - evTime;
    const identifier = ev.user_id || ev.metadata?.ip || ev.metadata?.source || null;
    if (!identifier) continue;

    if (diff <= ONE_DAY_MS) active24hSet.add(identifier);
    if (diff <= SEVEN_DAYS_MS) active7dSet.add(identifier);
    if (diff <= THIRTY_DAYS_MS) active30dSet.add(identifier);
  }

  return {
    activeUsers24h: active24hSet.size,
    activeUsers7d: active7dSet.size,
    activeUsers30d: active30dSet.size,
  };
}

export interface DailySignupsPoint {
  date: string;
  newUsers: number;
  cumulativeUsers: number;
}

export type AdminTimeRange = '7d' | '30d' | 'all';

function toUtcDateKey(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/**
 * Calculates daily newly registered user accounts and cumulative total over a continuous calendar window.
 */
export function calculateDailySignups(
  users: any[] = [],
  timeRange: AdminTimeRange = '30d',
  now = Date.now()
): DailySignupsPoint[] {
  const todayUtcDate = new Date(now);
  const todayUtcMidnight = Date.UTC(
    todayUtcDate.getUTCFullYear(),
    todayUtcDate.getUTCMonth(),
    todayUtcDate.getUTCDate()
  );

  let dayCount: number;
  if (timeRange === '7d') {
    dayCount = 7;
  } else if (timeRange === '30d') {
    dayCount = 30;
  } else {
    let earliestMidnight = todayUtcMidnight;
    for (const u of users) {
      const rawDate = u?.createdAt || u?.created_at;
      if (!rawDate) continue;
      const t = new Date(rawDate).getTime();
      if (isNaN(t) || t > now) continue;
      const d = new Date(t);
      const userMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      if (userMidnight < earliestMidnight) {
        earliestMidnight = userMidnight;
      }
    }
    const spanDays = Math.floor((todayUtcMidnight - earliestMidnight) / ONE_DAY_MS) + 1;
    dayCount = Math.min(90, Math.max(14, spanDays));
  }

  const windowStartMidnight = todayUtcMidnight - (dayCount - 1) * ONE_DAY_MS;
  const countsByDay = new Map<string, number>();
  const orderedKeys: string[] = [];

  for (let i = dayCount - 1; i >= 0; i--) {
    const key = toUtcDateKey(todayUtcMidnight - i * ONE_DAY_MS);
    orderedKeys.push(key);
    countsByDay.set(key, 0);
  }

  let usersBeforeWindow = 0;

  for (const u of users) {
    const rawDate = u?.createdAt || u?.created_at;
    if (!rawDate) continue;
    const t = new Date(rawDate).getTime();
    if (isNaN(t)) continue;

    if (t < windowStartMidnight) {
      usersBeforeWindow++;
      continue;
    }

    const key = toUtcDateKey(t);
    if (countsByDay.has(key)) {
      countsByDay.set(key, (countsByDay.get(key) || 0) + 1);
    }
  }

  let runningTotal = usersBeforeWindow;
  return orderedKeys.map((date) => {
    const newUsers = countsByDay.get(date) || 0;
    runningTotal += newUsers;
    return {
      date,
      newUsers,
      cumulativeUsers: runningTotal,
    };
  });
}

export interface DailyMoviesAddedPoint {
  date: string;
  total: number;
  search: number;
  recommendations: number;
  curated_list: number;
  manual: number;
}

/**
 * Calculates daily movies added broken down by the exact EventSource values collected in analytics:
 * - search: movie_added with source="search"
 * - recommendations: movie_added with source="recommendations"
 * - curated_list: movie_added with source="curated_list" and curated_list_added events
 * - manual: movie_added with source="manual" (or unspecified)
 */
export function calculateDailyMoviesAdded(
  rawEvents: any[] = [],
  timeRange: AdminTimeRange = '30d',
  now = Date.now()
): DailyMoviesAddedPoint[] {
  const todayUtcDate = new Date(now);
  const todayUtcMidnight = Date.UTC(
    todayUtcDate.getUTCFullYear(),
    todayUtcDate.getUTCMonth(),
    todayUtcDate.getUTCDate()
  );

  let dayCount: number;
  if (timeRange === '7d') {
    dayCount = 7;
  } else if (timeRange === '30d') {
    dayCount = 30;
  } else {
    let earliestMidnight = todayUtcMidnight;
    for (const ev of rawEvents) {
      if (!ev || !ev.created_at) continue;
      if (ev.event_name !== 'movie_added' && ev.event_name !== 'curated_list_added') continue;
      const t = new Date(ev.created_at).getTime();
      if (isNaN(t) || t > now) continue;
      const d = new Date(t);
      const evMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      if (evMidnight < earliestMidnight) {
        earliestMidnight = evMidnight;
      }
    }
    const spanDays = Math.floor((todayUtcMidnight - earliestMidnight) / ONE_DAY_MS) + 1;
    dayCount = Math.min(90, Math.max(14, spanDays));
  }

  const buckets = new Map<
    string,
    { search: number; recommendations: number; curated_list: number; manual: number }
  >();
  const orderedKeys: string[] = [];

  for (let i = dayCount - 1; i >= 0; i--) {
    const key = toUtcDateKey(todayUtcMidnight - i * ONE_DAY_MS);
    orderedKeys.push(key);
    buckets.set(key, { search: 0, recommendations: 0, curated_list: 0, manual: 0 });
  }

  for (const ev of rawEvents) {
    if (!ev || !ev.created_at) continue;
    const name = ev.event_name;
    if (name !== 'movie_added' && name !== 'curated_list_added') continue;

    const t = new Date(ev.created_at).getTime();
    if (isNaN(t)) continue;

    const key = toUtcDateKey(t);
    const bucket = buckets.get(key);
    if (!bucket) continue;

    if (name === 'curated_list_added') {
      const rawCount = ev.metadata?.addedMoviesCount;
      const count = rawCount != null ? Math.max(0, Number(rawCount) || 0) : 1;
      bucket.curated_list += count;
    } else {
      const source = String(ev.metadata?.source || 'manual').toLowerCase();
      if (source === 'search') {
        bucket.search += 1;
      } else if (source === 'recommendations') {
        bucket.recommendations += 1;
      } else if (source === 'curated_list') {
        bucket.curated_list += 1;
      } else {
        bucket.manual += 1;
      }
    }
  }

  return orderedKeys.map((date) => {
    const bucket = buckets.get(date)!;
    return {
      date,
      total: bucket.search + bucket.recommendations + bucket.curated_list + bucket.manual,
      search: bucket.search,
      recommendations: bucket.recommendations,
      curated_list: bucket.curated_list,
      manual: bucket.manual,
    };
  });
}

/**
 * Aggregates user settings preferences and custom list adoption across all users.
 */
export function calculateUserPreferenceMetrics(users: any[] = []) {
  let trackWatchlistUsers = 0;
  let autoSyncUsers = 0;
  let syncPreviouslyWatchedUsers = 0;
  let quality1080pUsers = 0;
  let quality4kUsers = 0;
  let totalListsCount = 0;
  let usersWithCustomListsCount = 0;
  const userSettingsMap = new Map<string, any>();

  for (const u of users) {
    if (!u) continue;
    if (u.id) {
      userSettingsMap.set(u.id, u.settings || {});
    }

    const s = u.settings || {};
    if (s.trackWatchlistWatched !== false) trackWatchlistUsers++;
    if (s.autoSyncWatched) autoSyncUsers++;
    if (s.syncPreviouslyWatched) syncPreviouslyWatchedUsers++;

    if (s.minQuality === '4k') {
      quality4kUsers++;
    } else {
      quality1080pUsers++;
    }

    const lists = u.customLists || [];
    if (lists.length > 0) {
      usersWithCustomListsCount++;
      totalListsCount += lists.length;
    }
  }

  return {
    userSettingsMap,
    trackWatchlistUsers,
    autoSyncUsers,
    syncPreviouslyWatchedUsers,
    quality1080pUsers,
    quality4kUsers,
    totalListsCount,
    usersWithCustomListsCount,
  };
}

/**
 * Evaluates watchlist item readiness and watched status across all user items.
 */
export function calculateWatchlistItemMetrics(
  allUserItems: any[] = [],
  userSettingsMap: Map<string, any>,
  isItemReadyFn?: (_item: any, _minQuality: string) => boolean
) {
  let readyCount = 0;
  let waitingCount = 0;
  let watchedCount = 0;
  let activeWatchlistCount = 0;

  for (const entry of allUserItems) {
    const item = entry?.item;
    if (!item) continue;

    const isWatched = Boolean(item.isWatched || item.watched);
    if (isWatched) {
      watchedCount++;
      continue;
    }

    activeWatchlistCount++;
    const userSettings = userSettingsMap.get(entry.userId) || {};
    const userMinQuality = userSettings.minQuality || '1080p';
    const isReady = isItemReadyFn
      ? isItemReadyFn(item, userMinQuality)
      : Boolean(item.has1080pPlus || item.isReady);

    if (isReady) {
      readyCount++;
    } else {
      waitingCount++;
    }
  }

  return {
    readyCount,
    waitingCount,
    watchedCount,
    activeWatchlistCount,
  };
}

/**
 * Checks whether an event is a duplicate or misattributed QR scan event.
 */
function isIgnoredOrDuplicateQrEvent(
  ev: any,
  serverScanTimestamps: number[]
): boolean {
  if (ev?.event_name !== 'qr_code_scanned') return false;

  // 1. Mislabeled configure clicks from desktop/web Stremio
  if (ev?.metadata?.source === 'stremio_configure') {
    return true;
  }

  // 2. Client-side mirror event when a server event exists within 60s
  const hasIp = Boolean(ev?.metadata?.ip);
  if (!hasIp && ev?.metadata?.source === 'stremio_tv_qr' && ev?.created_at) {
    const evTime = new Date(ev.created_at).getTime();
    if (!isNaN(evTime)) {
      const isDuplicate = serverScanTimestamps.some(
        (serverTime) => Math.abs(serverTime - evTime) <= 60000
      );
      if (isDuplicate) return true;
    }
  }

  return false;
}

export function calculateAddonUsageMetrics(rawEvents: any[] = [], now = Date.now()) {
  const activeUsers = new Set<string>();
  const tvUsers = new Set<string>();
  const migratedUsers = new Set<string>();
  const legacyUsers = new Set<string>();

  for (const ev of rawEvents) {
    if (!ev || ev.event_name !== 'addon_catalog_accessed' || !ev.user_id || !ev.created_at) {
      continue;
    }
    const evTime = new Date(ev.created_at).getTime();
    if (isNaN(evTime) || now - evTime > THIRTY_DAYS_MS) continue;

    const uid = String(ev.user_id);
    activeUsers.add(uid);
    if (ev.metadata?.clientPlatform === 'tv') {
      tvUsers.add(uid);
    }
    if (ev.metadata?.tokenVersion === 'st1') {
      migratedUsers.add(uid);
    } else if (ev.metadata?.tokenVersion === 'legacy') {
      legacyUsers.add(uid);
    }
  }

  let unmigratedLegacyCount = 0;
  for (const uid of legacyUsers) {
    if (!migratedUsers.has(uid)) {
      unmigratedLegacyCount++;
    }
  }

  return {
    activeAddonUsers30d: activeUsers.size,
    tvUsers30d: tvUsers.size,
    migratedTokenUsers30d: migratedUsers.size,
    legacyTokenUsers30d: unmigratedLegacyCount,
  };
}

/**
 * Counts addon funnel actions and builds sorted event frequency breakdown.
 */
export function calculateEventFunnelMetrics(rawEvents: any[] = []) {
  let manifestCopiedCount = 0;
  let installClickedCount = 0;
  let qrScannedCount = 0;
  let curatedListAddedEvents = 0;
  const eventCounts: Record<string, number> = {};

  // Collect genuine server QR scan timestamps for client deduplication
  const serverScanTimestamps: number[] = [];
  for (const ev of rawEvents) {
    if (ev?.event_name === 'qr_code_scanned' && ev?.metadata?.ip && ev?.created_at) {
      const t = new Date(ev.created_at).getTime();
      if (!isNaN(t)) serverScanTimestamps.push(t);
    }
  }

  for (const ev of rawEvents) {
    const name = ev?.event_name;
    if (!name) continue;

    if (name === 'qr_code_scanned') {
      if (isIgnoredOrDuplicateQrEvent(ev, serverScanTimestamps)) {
        continue;
      }
      qrScannedCount++;
    } else if (name === 'addon_manifest_copied') {
      manifestCopiedCount++;
    } else if (name === 'addon_install_clicked') {
      installClickedCount++;
    } else if (name === 'curated_list_added') {
      curatedListAddedEvents++;
    }

    eventCounts[name] = (eventCounts[name] || 0) + 1;
  }

  const eventsBreakdown = Object.entries(eventCounts)
    .map(([eventName, count]) => ({ eventName, count }))
    .sort((a, b) => b.count - a.count);

  return {
    manifestCopiedCount,
    installClickedCount,
    qrScannedCount,
    curatedListAddedEvents,
    eventsBreakdown,
  };
}

/**
 * Formats feature poll vote breakdown and custom user feedback entries.
 */
export function formatPollMetrics(pollResults: any = {}) {
  const totalPollVotes = pollResults?.totalVotes || 0;
  const rawVotes = pollResults?.breakdown || pollResults?.votes || {};

  const breakdown = Object.entries(rawVotes)
    .map(([option, count]) => {
      const label = POLL_OPTION_LABELS[option] || option;
      const countNum = Number(count || 0);
      return {
        option: label,
        rawOption: option,
        count: countNum,
        percentage: calculatePercentage(countNum, totalPollVotes),
      };
    })
    .sort((a, b) => b.count - a.count);

  const rawFeedback = pollResults?.customFeedback || pollResults?.feedbackList || [];
  const customFeedback = (Array.isArray(rawFeedback) ? rawFeedback : [])
    .map((fb: any) => ({
      customText: fb.customText || fb.text || fb.custom_text || '',
      option: POLL_OPTION_LABELS[fb.option] || fb.option || '',
      createdAt: fb.createdAt || fb.created_at || '',
    }))
    .filter((fb) => Boolean(fb.customText));

  return {
    totalVotes: totalPollVotes,
    breakdown,
    customFeedback,
  };
}

/**
 * Extracts and normalizes the most recent telemetry events.
 */
export function formatRecentEvents(rawEvents: any[] = [], limit = 20) {
  return (rawEvents || []).slice(0, limit).map((ev) => ({
    eventName: ev.event_name,
    createdAt: ev.created_at,
    metadata: ev.metadata,
  }));
}

export interface AdminRawDataSnapshot {
  users: any[];
  allUserItems: any[];
  rawEvents: any[];
  pollResults: any;
  topMovies: any[];
  topUnreleasedMovies?: any[];
  timeRange?: AdminTimeRange;
  isItemReady?: (_item: any, _minQuality: string) => boolean;
}

function parseIsoDayPrefix(dateStr: any): string | null {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed).getTime();
  if (Number.isNaN(parsed)) return null;
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : new Date(parsed).toISOString().slice(0, 10);
}

function parseFourDigitYear(yearVal: any): number | null {
  if (yearVal === undefined || yearVal === null) return null;
  const match = String(yearVal).match(/\d{4}/);
  if (!match) return null;
  const parsed = parseInt(match[0], 10);
  return parsed > 0 ? parsed : null;
}

function cleanMovieId(rawId: any): string {
  if (!rawId) return '';
  const str = String(rawId).trim();
  if (str.toLowerCase().startsWith('tmdb:')) return str;
  return str.includes(':') ? str.split(':').pop() || '' : str;
}

/**
 * Ranks the most tracked movies across all active watchlists that have not been released yet.
 */
export function calculateTopUnreleasedMovies(
  allUserItems: any[] = [],
  limit = 10,
  now = Date.now()
) {
  const currentDay = new Date(now).toISOString().slice(0, 10);
  const currentYear = new Date(now).getUTCFullYear();
  const movieMap = new Map<
    string,
    {
      id: string;
      name: string;
      year?: string | number;
      releaseDate: string | null;
      poster: string;
      userCount: number;
      readyCount: number;
      has1080pPlus: boolean;
      streamCount: number;
      bestQuality: string;
      trackedUsers: Set<string>;
    }
  >();

  for (const entry of allUserItems) {
    const it = entry?.item;
    if (!it || !it.id) continue;
    if (it.isWatched || it.watched) continue;
    const movieId = cleanMovieId(it.id);
    if (!movieId) continue;

    const releaseDate = it.releaseDate || it.released || it.release_date || null;
    const existing = movieMap.get(movieId) || {
      id: movieId,
      name: it.name || it.title || movieId,
      year: it.year,
      releaseDate: releaseDate ? String(releaseDate) : null,
      poster: it.poster || '',
      userCount: 0,
      readyCount: 0,
      has1080pPlus: false,
      streamCount: 0,
      bestQuality: it.bestQuality || 'Pending',
      trackedUsers: new Set<string>(),
    };

    const userKey = entry.userId ? String(entry.userId) : `${movieId}_${existing.userCount}`;
    if (!existing.trackedUsers.has(userKey)) {
      existing.trackedUsers.add(userKey);
      existing.userCount++;
      if (it.has1080pPlus || it.isReady) {
        existing.readyCount++;
      }
    }

    if (it.has1080pPlus || it.isReady) existing.has1080pPlus = true;
    const streams = Number(it.streamCount || 0);
    if (streams > existing.streamCount) existing.streamCount = streams;
    if (!existing.poster && it.poster) existing.poster = it.poster;
    if (!existing.releaseDate && releaseDate) existing.releaseDate = String(releaseDate);
    if (!existing.year && it.year) existing.year = it.year;
    if (
      it.bestQuality &&
      (!existing.bestQuality ||
        existing.bestQuality === 'Pending' ||
        existing.bestQuality === 'Watched')
    ) {
      existing.bestQuality = it.bestQuality;
    }

    movieMap.set(movieId, existing);
  }

  return Array.from(movieMap.values())
    .filter((movie) => {
      const releaseDay = parseIsoDayPrefix(movie.releaseDate);
      if (releaseDay) {
        return releaseDay > currentDay;
      }
      const releaseYear = parseFourDigitYear(movie.year);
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
        movie.streamCount === 0 &&
        !/cam|theater|gravação de cinema|check error|erro na verificação|720p|1080p|2160p|4k/i.test(
          rawQuality
        )
      );
    })
    .sort((a, b) => {
      if (b.userCount !== a.userCount) return b.userCount - a.userCount;
      const dayA = parseIsoDayPrefix(a.releaseDate) || '9999-12-31';
      const dayB = parseIsoDayPrefix(b.releaseDate) || '9999-12-31';
      if (dayA !== dayB) return dayA.localeCompare(dayB);
      return String(a.name || '').localeCompare(String(b.name || ''));
    })
    .slice(0, limit)
    .map((movie) => ({
      id: movie.id,
      name: movie.name,
      year: movie.year,
      releaseDate: movie.releaseDate,
      poster: movie.poster,
      userCount: movie.userCount,
      readyCount: 0,
      bestQuality: 'Unreleased',
    }));
}

/**
 * Calculates notification channel adoption, delivery volume, and link click-throughs.
 */
export function calculateNotificationMetrics(users: any[] = [], rawEvents: any[] = []) {
  let enabledUsers = 0;
  let emailUsers = 0;
  let telegramUsers = 0;
  let discordUsers = 0;

  for (const u of users) {
    const s = u?.settings || {};
    if (!s.notificationsEnabled) continue;
    enabledUsers++;
    if (s.emailNotificationsEnabled) emailUsers++;
    if (s.telegramNotificationsEnabled && s.telegramChatId) telegramUsers++;
    if (s.discordNotificationsEnabled && (s.discordWebhookUrl || s.hasDiscordWebhook)) {
      discordUsers++;
    }
  }

  let sentTotal = 0;
  let sentEmail = 0;
  let sentTelegram = 0;
  let sentDiscord = 0;
  let clickedTotal = 0;
  let clickedEmail = 0;
  let clickedTelegram = 0;
  let clickedDiscord = 0;

  for (const ev of rawEvents) {
    if (!ev) continue;
    if (ev.event_name === 'notification_sent') {
      const channels = Array.isArray(ev.metadata?.channels) ? ev.metadata.channels : [];
      sentTotal += channels.length || 1;
      if (channels.includes('email')) sentEmail++;
      if (channels.includes('telegram')) sentTelegram++;
      if (channels.includes('discord')) sentDiscord++;
    } else if (ev.event_name === 'notification_link_clicked') {
      clickedTotal++;
      const ch = ev.metadata?.channel;
      if (ch === 'email') clickedEmail++;
      else if (ch === 'telegram') clickedTelegram++;
      else if (ch === 'discord') clickedDiscord++;
    }
  }

  return {
    enabledUsers,
    enabledPercent: calculatePercentage(enabledUsers, users.length),
    emailUsers,
    telegramUsers,
    discordUsers,
    sentTotal,
    sentEmail,
    sentTelegram,
    sentDiscord,
    clickedTotal,
    clickedEmail,
    clickedTelegram,
    clickedDiscord,
  };
}

/**
 * Orchestrates all domain calculators to assemble the complete Admin Analytics report.
 */
export function buildAdminAnalyticsReport(snapshot: AdminRawDataSnapshot) {
  const users = snapshot.users || [];
  const allUserItems = snapshot.allUserItems || [];
  const rawEvents = snapshot.rawEvents || [];
  const totalUsers = users.length;

  const activeUsers = calculateActiveUsers(rawEvents);
  const dailySignups = calculateDailySignups(users, snapshot.timeRange || 'all');
  const dailyMoviesAdded = calculateDailyMoviesAdded(rawEvents, snapshot.timeRange || 'all');
  const prefs = calculateUserPreferenceMetrics(users);
  const itemMetrics = calculateWatchlistItemMetrics(
    allUserItems,
    prefs.userSettingsMap,
    snapshot.isItemReady
  );
  const funnel = calculateEventFunnelMetrics(rawEvents);
  const addonUsage = calculateAddonUsageMetrics(rawEvents);
  const notifications = calculateNotificationMetrics(users, rawEvents);
  const pollResults = formatPollMetrics(snapshot.pollResults);
  const recentEvents = formatRecentEvents(rawEvents, 20);

  const totalWatchlistItems = itemMetrics.activeWatchlistCount;
  const totalTrackedItems = allUserItems.length;
  const avgMoviesPerUser =
    totalUsers > 0 ? Number((totalWatchlistItems / totalUsers).toFixed(1)) : 0;

  return {
    kpis: {
      totalUsers,
      activeUsers24h: activeUsers.activeUsers24h,
      activeUsers7d: activeUsers.activeUsers7d,
      activeUsers30d: activeUsers.activeUsers30d,
      totalWatchlistItems,
      totalTrackedItems,
      readyWatchlistItems: itemMetrics.readyCount,
      waitingWatchlistItems: itemMetrics.waitingCount,
      watchedWatchlistItems: itemMetrics.watchedCount,
      avgMoviesPerUser,
      totalCustomLists: prefs.totalListsCount,
    },
    serviceAdoption: {
      addon: {
        manifestCopiedCount: funnel.manifestCopiedCount,
        installClickedCount: funnel.installClickedCount,
        qrScannedCount: funnel.qrScannedCount,
        ...addonUsage,
      },
      watchedSync: {
        trackWatchlistUsers: prefs.trackWatchlistUsers,
        trackWatchlistPercent: calculatePercentage(prefs.trackWatchlistUsers, totalUsers),
        autoSyncUsers: prefs.autoSyncUsers,
        autoSyncPercent: calculatePercentage(prefs.autoSyncUsers, totalUsers),
        syncPreviouslyWatchedUsers: prefs.syncPreviouslyWatchedUsers,
        syncPreviouslyWatchedPercent: calculatePercentage(
          prefs.syncPreviouslyWatchedUsers,
          totalUsers
        ),
      },
      quality: {
        quality1080pUsers: prefs.quality1080pUsers,
        quality4kUsers: prefs.quality4kUsers,
        quality1080pPercent: calculatePercentage(prefs.quality1080pUsers, totalUsers),
        quality4kPercent: calculatePercentage(prefs.quality4kUsers, totalUsers),
      },
      customLists: {
        usersWithCustomLists: prefs.usersWithCustomListsCount,
        curatedListAddedEvents: funnel.curatedListAddedEvents,
      },
      notifications,
    },
    topMovies: snapshot.topMovies || [],
    topUnreleasedMovies: Array.isArray(snapshot.topUnreleasedMovies)
      ? snapshot.topUnreleasedMovies
      : calculateTopUnreleasedMovies(allUserItems, 10),
    pollResults,
    eventsBreakdown: funnel.eventsBreakdown,
    recentEvents,
    dailySignups,
    dailyMoviesAdded,
    generatedAt: new Date().toISOString(),
  };
}

export const adminAnalyticsService = {
  calculatePercentage,
  calculateActiveUsers,
  calculateDailySignups,
  calculateDailyMoviesAdded,
  calculateUserPreferenceMetrics,
  calculateWatchlistItemMetrics,
  calculateEventFunnelMetrics,
  calculateAddonUsageMetrics,
  calculateNotificationMetrics,
  calculateTopUnreleasedMovies,
  formatPollMetrics,
  formatRecentEvents,
  buildAdminAnalyticsReport,
};
