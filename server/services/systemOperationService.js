const {
  userRepository,
  watchlistRepository,
  pollRepository,
  analyticsRepository,
  adminRepository,
} = require('../repositories');
const { createAddonToken } = require('../../lib/userData');
const { verifyAdminPassphrase, verifyTotpCode } = require('../../lib/session');
const {
  syncAddonUrlWithAccount,
  runBackgroundCheck,
} = require('../utils/requestContext');
const { getReleaseMetadata } = require('./releaseService');

function getAdminSecurityConfig() {
  const requiresPassphrase = Boolean((process.env.ADMIN_SECRET_KEY || '').trim());
  const requiresTotp = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
  return {
    requiresPassphrase,
    requiresTotp,
    configured: requiresPassphrase || requiresTotp,
  };
}

function getHealthStatus() {
  return {
    status: 'ok',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    supabase: userRepository.isSupabaseConfigured(),
    release: getReleaseMetadata(),
  };
}

function getUserSettings(userId) {
  return userRepository.getSettings(userId);
}

async function updateUserSettings({ authKey, userId, settings, baseUrl }) {
  const updated = await userRepository.updateSettings(settings, userId);

  if (authKey && baseUrl) {
    syncAddonUrlWithAccount(authKey, baseUrl, userId).catch(() => {});
  }

  return {
    settings: updated,
    items: userId ? watchlistRepository.getEnrichedItems(userId) : [],
    stats: userId
      ? watchlistRepository.getStats(userId)
      : { total: 0, ready: 0, pending: 0, unreleased: 0, watched: 0 },
  };
}

async function getSystemInfo({ host, baseUrl, userId, port }) {
  const token = userId ? createAddonToken(userId) : '';

  const manifestUrl = token
    ? `${baseUrl}/${token}/manifest.json`
    : `${baseUrl}/manifest.json`;
  const stremioInstallUrl = token
    ? `stremio://${host}/${token}/manifest.json`
    : `stremio://${host}/manifest.json`;
  const webStremioInstallUrl = `https://web.stremio.com/#/addons?addon=${encodeURIComponent(manifestUrl)}`;

  return {
    baseUrl,
    manifestUrl,
    stremioInstallUrl,
    webStremioInstallUrl,
    supabaseConfigured: userRepository.isSupabaseConfigured(),
    port,
  };
}

function isTrackingExcludedUser(user) {
  const rawUserId = user?.userId || user?.id || null;
  const userId = rawUserId ? String(rawUserId).trim().toLowerCase() : null;
  const userEmail = (user?.userEmail || user?.email || '').toLowerCase().trim();

  const excludedEnvEmails =
    process.env.EXCLUDED_TRACKING_EMAILS || process.env.VITE_EXCLUDED_TRACKING_EMAILS || '';
  const excludedEnvIds =
    process.env.EXCLUDED_TRACKING_USER_IDS || process.env.VITE_EXCLUDED_TRACKING_USER_IDS || '';

  const excludedList = new Set(
    excludedEnvEmails
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const excludedUserIds = new Set(
    excludedEnvIds
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  return Boolean(
    (userEmail && excludedList.has(userEmail)) ||
      (userId && (excludedUserIds.has(userId) || excludedList.has(userId)))
  );
}

async function recordClientEvent({ event, data, optOutHeader, user }) {
  if (!event || typeof event !== 'string') {
    const err = new Error('Event name is required');
    err.statusCode = 400;
    throw err;
  }

  if (optOutHeader === 'true' || isTrackingExcludedUser(user)) {
    return { success: true, ignored: true };
  }

  const userId = user?.userId || user?.id || null;
  await analyticsRepository.recordAnalyticsEvent(event, data, userId);
  return { success: true };
}

function getAdminAuthStatus({ user, isAdminVerified = false }) {
  const cfg = getAdminSecurityConfig();
  const isAdmin = Boolean(user && user.isAdmin);
  return {
    isAdmin,
    isUnlocked: Boolean(isAdmin && isAdminVerified && cfg.configured),
    ...cfg,
  };
}

function verifyAdminStepUpCredentials({ user, secret, totpCode }) {
  if (!user || !user.isAdmin) {
    const err = new Error('Forbidden: Admin access required.');
    err.statusCode = 403;
    throw err;
  }

  const cfg = getAdminSecurityConfig();
  if (!cfg.configured) {
    const err = new Error(
      'Admin verification is not configured on the server (set ADMIN_SECRET_KEY and/or ADMIN_TOTP_SECRET).'
    );
    err.statusCode = 503;
    throw err;
  }

  if (cfg.requiresPassphrase && !verifyAdminPassphrase(secret)) {
    const err = new Error('Invalid admin security passphrase.');
    err.statusCode = 403;
    err.code = 'INVALID_ADMIN_SECRET';
    err.requiresPassphrase = cfg.requiresPassphrase;
    err.requiresTotp = cfg.requiresTotp;
    throw err;
  }

  if (
    cfg.requiresTotp &&
    !verifyTotpCode((process.env.ADMIN_TOTP_SECRET || '').trim(), totpCode)
  ) {
    const err = new Error('Invalid 6-digit authenticator TOTP code.');
    err.statusCode = 403;
    err.code = 'INVALID_ADMIN_TOTP';
    err.requiresPassphrase = cfg.requiresPassphrase;
    err.requiresTotp = cfg.requiresTotp;
    throw err;
  }

  return true;
}

function assertAdminAccess({ user, isAdminVerified = false, adminSecretHeader, totpHeader } = {}) {
  if (!user || !user.isAdmin) {
    const err = new Error('Forbidden: Admin access required.');
    err.statusCode = 403;
    throw err;
  }

  const cfg = getAdminSecurityConfig();
  if (!cfg.configured) {
    const err = new Error(
      'Forbidden: Admin access locked until ADMIN_SECRET_KEY or ADMIN_TOTP_SECRET is configured.'
    );
    err.statusCode = 403;
    throw err;
  }

  if (isAdminVerified) {
    return;
  }

  const passphraseOk = !cfg.requiresPassphrase || verifyAdminPassphrase(adminSecretHeader);
  const totpOk =
    !cfg.requiresTotp ||
    verifyTotpCode((process.env.ADMIN_TOTP_SECRET || '').trim(), totpHeader);

  if (passphraseOk && totpOk) {
    return;
  }

  const err = new Error('Admin step-up verification required.');
  err.statusCode = 403;
  err.code = 'ADMIN_STEP_UP_REQUIRED';
  err.requiresPassphrase = cfg.requiresPassphrase;
  err.requiresTotp = cfg.requiresTotp;
  throw err;
}

async function getAnalyticsSummary({
  user,
  isAdminVerified,
  adminSecretHeader,
  totpHeader,
} = {}) {
  assertAdminAccess({ user, isAdminVerified, adminSecretHeader, totpHeader });
  return analyticsRepository.getAnalyticsStats();
}

async function submitPollVote({ userId, option, customText }) {
  if (!option || typeof option !== 'string') {
    const err = new Error('Option is required');
    err.statusCode = 400;
    throw err;
  }

  const result = await pollRepository.savePollVote(userId, option, customText);
  if (result.success) {
    analyticsRepository
      .recordAnalyticsEvent(
        'poll_voted',
        { option, hasCustomText: Boolean(customText) },
        userId
      )
      .catch(() => {});
  }
  return result;
}

async function getUserPollStatus(userId) {
  if (!userId) {
    return { hasVoted: false, vote: null };
  }
  const vote = await pollRepository.getPollVote(userId);
  return { hasVoted: Boolean(vote), vote };
}

async function getPollResultsSummary() {
  return pollRepository.getPollResults();
}

async function triggerCronCheck({ authHeader, querySecret }) {
  const expectedSecret = process.env.CRON_SECRET;
  if (expectedSecret) {
    const isAuthorized =
      (authHeader && authHeader === `Bearer ${expectedSecret}`) ||
      (querySecret && querySecret === expectedSecret);

    if (!isAuthorized) {
      const err = new Error('Unauthorized: Invalid cron secret');
      err.statusCode = 401;
      throw err;
    }
  }

  const summary = await runBackgroundCheck();
  return {
    success: true,
    message: 'Automated background check triggered',
    summary,
  };
}

async function getAdminAnalyticsReport({
  user,
  isAdminVerified = false,
  adminSecretHeader,
  totpHeader,
  timeRange = 'all',
}) {
  assertAdminAccess({ user, isAdminVerified, adminSecretHeader, totpHeader });
  return adminRepository.getAdminAnalytics(timeRange);
}

const systemOperationService = {
  getHealthStatus,
  getUserSettings,
  updateUserSettings,
  getSystemInfo,
  isTrackingExcludedUser,
  recordClientEvent,
  getAdminAuthStatus,
  verifyAdminStepUpCredentials,
  getAnalyticsSummary,
  submitPollVote,
  getUserPollStatus,
  getPollResultsSummary,
  triggerCronCheck,
  getAdminAnalyticsReport,
};

module.exports = { systemOperationService };
