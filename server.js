const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { userRepository } = require('./server/repositories');
const { registerControllers } = require('./server/controllers');
const { runBackgroundCheck } = require('./server/utils/requestContext');
const { canaryMiddleware } = require('./server/middleware/canaryMiddleware');

const app = express();
const PORT = process.env.PORT || 7000;

app.set('trust proxy', 1);
app.use(canaryMiddleware);

function isAddonOrPublicRoute(reqPath) {
  return (
    reqPath === '/health' ||
    reqPath.endsWith('/manifest.json') ||
    reqPath.includes('/catalog/') ||
    reqPath.includes('/meta/') ||
    reqPath.startsWith('/api/qr') ||
    reqPath.startsWith('/r/qr')
  );
}

function isAllowedApiOrigin(origin, req) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = req.get('host');
    if (host && parsed.host === host) return true;

    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl) {
      const appParsed = new URL(appUrl);
      if (parsed.origin === appParsed.origin) return true;
    }

    if (
      process.env.NODE_ENV !== 'production' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

app.use((req, res, next) => {
  if (isAddonOrPublicRoute(req.path)) {
    return cors({
      origin: '*',
      methods: ['GET', 'HEAD', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    })(req, res, next);
  }

  return cors({
    origin: (origin, callback) => {
      if (isAllowedApiOrigin(origin, req)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'OPTIONS', 'DELETE'],
    allowedHeaders: ['Content-Type', 'x-opt-out-tracking', 'x-admin-secret', 'x-admin-totp'],
  })(req, res, next);
});

// Defense-in-depth CSRF check alongside SameSite=Lax cookies for state-changing /api/* mutations
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path.startsWith('/webhooks/')) return next();

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');
  let sourceOrigin = originHeader || null;
  if (!sourceOrigin && refererHeader) {
    try {
      sourceOrigin = new URL(refererHeader).origin;
    } catch {
      sourceOrigin = 'invalid';
    }
  }
  if (sourceOrigin && !isAllowedApiOrigin(sourceOrigin, req)) {
    return res.status(403).json({ success: false, error: 'Forbidden: Invalid request origin' });
  }
  return next();
});
app.use(express.json());

app.use((req, res, next) => {
  console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.url} from ${req.ip}`);
  next();
});

const distPath = path.join(__dirname, 'dist');
const publicPath = path.join(__dirname, 'public');
const clientPath = fs.existsSync(distPath) ? distPath : publicPath;

app.use(
  express.static(clientPath, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (
        filePath.includes(path.sep + 'assets' + path.sep) ||
        filePath.includes('/assets/')
      ) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  })
);

registerControllers(app, PORT);

app.get('*', (req, res) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/assets') || req.path.includes('.')) {
    return res.status(404).send('Not found');
  }
  const indexPath = path.join(clientPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.sendFile(indexPath);
  }
  res.status(404).send('Not found');
});

// Global Express error-handling middleware
app.use((err, req, res, next) => {
  console.error('[Unhandled Server Error]', err);
  if (res.headersSent) {
    return next(err);
  }
  res.status(err.statusCode || err.status || 500).json({
    error: err.message || 'Internal Server Error',
  });
});

module.exports = app;

if (!process.env.VERCEL && require.main === module) {
  const timer = setInterval(runBackgroundCheck, 30 * 60 * 1000);
  if (timer && typeof timer.unref === 'function') {
    timer.unref();
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`=======================================================`);
    console.log(`🚀 STREMIO WATCHLIST (GOOD QUALITY TRACKER) RUNNING`);
    console.log(`👉 Port: ${PORT}`);
    console.log(`👉 Web Dashboard: http://localhost:${PORT}`);
    console.log(`👉 Addon Manifest: http://localhost:${PORT}/manifest.json`);
    console.log(
      `👉 Client Source: ${fs.existsSync(distPath) ? '⚛️ REACT BUILD (dist)' : '📁 STATIC (public)'}`
    );
    console.log(
      `👉 Database: ${userRepository.isSupabaseConfigured() ? '🟢 SUPABASE CLOUD ACTIVE (MULTI-USER)' : '🟡 LOCAL JSON'}`
    );
    console.log(`=======================================================`);
  });
}
