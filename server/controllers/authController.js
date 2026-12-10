const { authOperationService } = require('../services');
const { getBaseUrl, getRequestUser } = require('../utils/requestContext');
const { checkRateLimit, resetRateLimit } = require('../utils/rateLimiter');
const {
  createSessionToken,
  setSessionCookie,
  clearSessionCookie,
  clearAdminCookie,
} = require('../../lib/session');

function getClientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

async function loginHandler(req, res) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`auth_login:${ip}`, 15, 15 * 60 * 1000);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: `Too many login attempts. Please wait ${rate.retryAfterSeconds}s and try again.`,
      });
    }

    const { email, password, authKey } = req.body || {};
    const result = await authOperationService.authenticateUser({
      email,
      password,
      authKey,
      baseUrl: getBaseUrl(req),
    });

    if (result?.user?.id) {
      resetRateLimit(`auth_login:${ip}`);
      const sessionToken = createSessionToken(result.user.id);
      setSessionCookie(res, req, sessionToken);
      clearAdminCookie(res, req);
    }

    return res.json(result);
  } catch (err) {
    if (!err.statusCode) console.error('[Auth Error]', err);
    return res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
}

async function getMeHandler(req, res) {
  try {
    const sessionUser = await getRequestUser(req);
    const { statusCode, body } = await authOperationService.getSessionStatus(sessionUser);
    return res.status(statusCode).json(body);
  } catch (err) {
    return res.status(500).json({ loggedIn: false, error: err.message });
  }
}

function logoutHandler(req, res) {
  clearSessionCookie(res, req);
  clearAdminCookie(res, req);
  res.json({ success: true });
}

async function deleteAccountHandler(req, res) {
  try {
    const { authKey, userId, userEmail } = await getRequestUser(req);
    const result = await authOperationService.deleteUserAccount({ authKey, userId, userEmail });
    clearSessionCookie(res, req);
    clearAdminCookie(res, req);
    return res.json(result);
  } catch (err) {
    if (!err.statusCode) console.error('[DeleteAccount Error]', err);
    return res
      .status(err.statusCode || 500)
      .json({ success: false, error: err.message || 'Failed to delete account' });
  }
}

async function installAccountHandler(req, res) {
  try {
    const { authKey, userId } = await getRequestUser(req);
    if (!authKey || !userId) {
      return res.status(401).json({ error: 'You must be signed in with your Stremio account' });
    }

    const result = await authOperationService.installAddonToAccount({
      authKey,
      userId,
      baseUrl: getBaseUrl(req),
    });
    return res.json(result);
  } catch (err) {
    if (!err.statusCode) console.error('[Install to Account Error]', err);
    return res.status(err.statusCode || 500).json({ error: err.message });
  }
}

function registerAuthRoutes(app) {
  app.post('/api/auth/login', loginHandler);
  app.get('/api/auth/me', getMeHandler);
  app.post('/api/auth/logout', logoutHandler);
  app.delete(['/api/auth/account', '/api/account'], deleteAccountHandler);
  app.post('/api/auth/install-account', installAccountHandler);
}

module.exports = { registerAuthRoutes };
