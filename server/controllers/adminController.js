const { systemOperationService } = require('../services');
const { getRequestUser } = require('../utils/requestContext');
const { checkRateLimit, resetRateLimit } = require('../utils/rateLimiter');
const {
  createAdminSessionToken,
  setAdminCookie,
  clearAdminCookie,
} = require('../../lib/session');

function getClientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

async function getAdminStatusHandler(req, res) {
  try {
    const { user, isAdminVerified } = await getRequestUser(req);
    const status = systemOperationService.getAdminAuthStatus({
      user,
      isAdminVerified,
    });
    return res.json({ success: true, ...status });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
}

async function verifyAdminHandler(req, res) {
  try {
    const { user, userId } = await getRequestUser(req);
    if (!user || !user.isAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Admin account required.',
      });
    }

    const ip = getClientIp(req);
    const rateKey = `admin_verify:${userId || user.email}:${ip}`;
    const rate = checkRateLimit(rateKey, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: `Too many failed verification attempts. Try again in ${rate.retryAfterSeconds}s.`,
      });
    }

    const { secret, totpCode } = req.body || {};
    systemOperationService.verifyAdminStepUpCredentials({
      user,
      secret,
      totpCode,
    });

    resetRateLimit(rateKey);
    const adminToken = createAdminSessionToken(user.id);
    setAdminCookie(res, req, adminToken);

    return res.json({
      success: true,
      isUnlocked: true,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || undefined,
      requiresPassphrase: err.requiresPassphrase,
      requiresTotp: err.requiresTotp,
      error: err.message || 'Admin verification failed.',
    });
  }
}

function lockAdminHandler(req, res) {
  clearAdminCookie(res, req);
  return res.json({ success: true, isUnlocked: false });
}

async function getAdminAnalyticsHandler(req, res) {
  try {
    const { user, isAdminVerified } = await getRequestUser(req);
    const analytics = await systemOperationService.getAdminAnalyticsReport({
      user,
      isAdminVerified,
      adminSecretHeader: req.headers?.['x-admin-secret'],
      totpHeader: req.headers?.['x-admin-totp'],
      timeRange: req.query.range || 'all',
    });

    return res.json({
      success: true,
      analytics,
    });
  } catch (err) {
    if (!err.statusCode) console.error('[Admin Analytics Error]', err);
    return res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || undefined,
      requiresPassphrase: err.requiresPassphrase,
      requiresTotp: err.requiresTotp,
      error: err.message || 'Failed to retrieve admin analytics.',
    });
  }
}

function registerAdminRoutes(app) {
  app.get('/api/admin/status', getAdminStatusHandler);
  app.post('/api/admin/verify', verifyAdminHandler);
  app.post('/api/admin/lock', lockAdminHandler);
  app.get('/api/admin/analytics', getAdminAnalyticsHandler);
}

module.exports = { registerAdminRoutes };
