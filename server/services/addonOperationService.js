const QRCode = require('qrcode');
const { userRepository, watchlistRepository, analyticsRepository } = require('../repositories');
const { checkMovieQuality } = require('../../lib/qualityChecker');
const { getMeta } = require('../../lib/cinemeta');
const { getManifest, handleCatalog, handleMeta } = require('../../lib/stremioAddon');
const { getAccountWatchlist } = require('../../lib/stremioAuth');
const { triggerUserOnDemandSync } = require('../utils/requestContext');

function parseCatalogExtra(extraParam) {
  const extra = {};
  if (!extraParam) return extra;

  const parts = String(extraParam).replace(/\.json$/, '').split('&');
  for (const part of parts) {
    const [k, v] = part.split('=');
    if (k && v) {
      extra[k] = decodeURIComponent(v);
    }
  }
  return extra;
}

async function hydrateUserWatchlistIfEmpty({ userId, userData, authKey }) {
  if (!userId || watchlistRepository.getItems(userId).length > 0) {
    return;
  }

  if (userData && Array.isArray(userData.items) && userData.items.length > 0) {
    for (const item of userData.items) {
      if (!watchlistRepository.getItem(item.id, userId)) {
        watchlistRepository.addItem(item, userId);
      }
    }
    return;
  }

  if (userData && Array.isArray(userData.ids) && userData.ids.length > 0) {
    for (const movieId of userData.ids) {
      if (!watchlistRepository.getItem(movieId, userId)) {
        watchlistRepository.addItem(
          {
            id: movieId,
            type: 'movie',
            name: movieId,
            has1080pPlus: false,
            bestQuality: 'Pending',
            streamCount: 0,
          },
          userId
        );
        getMeta('movie', movieId)
          .then((meta) => {
            if (meta) {
              watchlistRepository.updateItem(
                movieId,
                {
                  name: meta.name,
                  poster: meta.poster,
                  year: meta.year,
                  genres: meta.genres,
                },
                userId
              );
            }
          })
          .catch(() => {});
        checkMovieQuality(movieId, 'movie')
          .then((q) => {
            if (q) {
              watchlistRepository.updateItem(
                movieId,
                {
                  has1080pPlus: q.has1080pPlus,
                  bestQuality: q.bestQuality,
                  streamCount: q.streamCount,
                },
                userId
              );
            }
          })
          .catch(() => {});
      }
    }
    return;
  }

  if (authKey) {
    const cloudItems = await getAccountWatchlist(authKey);
    if (Array.isArray(cloudItems) && cloudItems.length > 0) {
      for (const it of cloudItems) {
        if (!watchlistRepository.getItem(it.id, userId)) {
          watchlistRepository.addItem(it, userId);
        }
      }
    }
  }
}

async function getAddonManifest({ baseUrl, userId }) {
  if (userId) {
    await userRepository.ensureUserLoaded(userId);
  }
  return getManifest(baseUrl, userId);
}

// In-memory throttle for addon_catalog_accessed telemetry (max once every 6h per user/platform/tokenVersion)
const recentAddonAccessLogs = new Map();
const ADDON_ACCESS_THROTTLE_MS = 6 * 60 * 60 * 1000;

function inferAddonClientPlatform(userAgent = '', origin = '') {
  const ua = String(userAgent || '').toLowerCase();
  const orig = String(origin || '').toLowerCase();
  if (orig.includes('stremio.com')) return 'web';
  if (
    /smarttv|tizen|webos|android\s?tv|googletv|bravia|fire\s?tv|aft[a-z0-9]|shield|chromecast|mitv|kodi|exoplayer|stremio-tv|stremio\/.*android|dalvik/.test(
      ua
    )
  ) {
    return 'tv';
  }
  if (/electron|stremio.*(win|mac|linux|darwin)/.test(ua)) return 'desktop';
  if (/mozilla|chrome|safari|firefox|edg/.test(ua)) return 'web';
  return 'unknown';
}

function recordAddonCatalogUsage({ userId, catalogId, tokenVersion, userAgent, origin }) {
  if (!userId || !analyticsRepository?.recordAnalyticsEvent) return;
  const platform = inferAddonClientPlatform(userAgent, origin);
  const version = tokenVersion === 'legacy' ? 'legacy' : 'st1';
  const key = `${userId}:${version}:${platform}`;
  const now = Date.now();
  const last = recentAddonAccessLogs.get(key) || 0;
  if (now - last < ADDON_ACCESS_THROTTLE_MS) return;

  if (recentAddonAccessLogs.size > 3000) {
    for (const [k, ts] of recentAddonAccessLogs.entries()) {
      if (now - ts >= ADDON_ACCESS_THROTTLE_MS) recentAddonAccessLogs.delete(k);
    }
  }

  recentAddonAccessLogs.set(key, now);
  analyticsRepository
    .recordAnalyticsEvent(
      'addon_catalog_accessed',
      {
        tokenVersion: version,
        clientPlatform: platform,
        catalogId: String(catalogId || ''),
      },
      userId
    )
    .catch(() => {});
}

async function getCatalog({
  type,
  id,
  extraParam,
  authKey,
  userId,
  userData,
  tokenVersion,
  userAgent,
  origin,
}) {
  const cleanId = String(id || '').replace(/\.json$/, '');
  const extra = parseCatalogExtra(extraParam);

  if (!userId) {
    return handleCatalog(type, cleanId, extra, '');
  }

  await userRepository.ensureUserLoaded(userId);
  recordAddonCatalogUsage({
    userId,
    catalogId: cleanId,
    tokenVersion,
    userAgent,
    origin,
  });

  triggerUserOnDemandSync(authKey, userId);
  await hydrateUserWatchlistIfEmpty({ userId, userData, authKey });

  return handleCatalog(type, cleanId, extra, userId);
}

async function getMetaItem({ type, id, userId }) {
  const cleanId = String(id || '').replace(/\.json$/, '');
  return handleMeta(type, cleanId, userId);
}

async function generateQrCode({ text, format = 'png', size = 320 }) {
  const clampedSize = Math.min(Math.max(parseInt(size, 10) || 320, 100), 1000);

  if (format === 'svg') {
    const svg = await QRCode.toString(text, {
      type: 'svg',
      margin: 2,
      color: { dark: '#ffffff', light: '#0c0d14' },
    });
    return {
      contentType: 'image/svg+xml',
      payload: svg,
    };
  }

  const buffer = await QRCode.toBuffer(text, {
    type: 'png',
    width: clampedSize,
    margin: 2,
    color: { dark: '#000000', light: '#ffffff' },
  });
  return {
    contentType: 'image/png',
    payload: buffer,
  };
}

// In-memory cache to debounce camera pre-fetch vs actual user navigation
const recentQrScans = new Map();
const QR_SCAN_DEBOUNCE_MS = 10000; // 10 seconds

function recordQrScanAndGetRedirectUrl({ baseUrl, context = 'stremio_tv', userAgent = 'unknown', ip = 'unknown' }) {
  const scanKey = `${ip}_${userAgent}_${context}`;
  const now = Date.now();
  const lastScanTime = recentQrScans.get(scanKey) || 0;

  // Prune old entries to prevent memory growth
  if (recentQrScans.size > 200) {
    for (const [key, timestamp] of recentQrScans.entries()) {
      if (now - timestamp > 60000) {
        recentQrScans.delete(key);
      }
    }
  }

  const isDuplicatePreFetch = now - lastScanTime < QR_SCAN_DEBOUNCE_MS;
  recentQrScans.set(scanKey, now);

  if (!isDuplicatePreFetch) {
    console.log(
      `[QR Code Scan] User scanned QR code from Stremio TV - Context: ${context}, IP: ${ip}, User-Agent: ${userAgent}`
    );

    analyticsRepository
      .recordAnalyticsEvent('qr_code_scanned', {
        source: 'stremio_tv_qr',
        context,
        ip,
        userAgent,
      })
      .catch((err) => {
        console.warn('[QR Analytics Warning] Failed to log QR event:', err.message);
      });
  } else {
    console.log(
      `[QR Code Scan] Debounced duplicate/prefetch scan for Context: ${context}, IP: ${ip}`
    );
  }

  return `${baseUrl}/?source=stremio_tv_qr&context=${encodeURIComponent(context)}`;
}

async function generateQrPosterSvg({ baseUrl, context = 'stremio_tv', customUrl }) {
  const targetUrl = customUrl || `${baseUrl}/r/qr?context=${encodeURIComponent(context)}`;

  const qrDataUrl = await QRCode.toDataURL(targetUrl, {
    width: 500,
    margin: 1,
    color: { dark: '#000000', light: '#ffffff' },
  });

  return `<svg width="500" height="750" viewBox="0 0 500 750" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1e1338"/>
      <stop offset="50%" stop-color="#0e1122"/>
      <stop offset="100%" stop-color="#070913"/>
    </linearGradient>
    <linearGradient id="btnGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#7c3aed"/>
      <stop offset="100%" stop-color="#6366f1"/>
    </linearGradient>
    <clipPath id="cardClip">
      <rect width="500" height="750" rx="24"/>
    </clipPath>
  </defs>

  <!-- Background Card -->
  <rect width="500" height="750" fill="url(#bgGrad)" rx="24"/>
  <rect x="10" y="10" width="480" height="730" fill="none" stroke="#7c3aed" stroke-width="2.5" stroke-opacity="0.4" rx="20"/>

  <g clip-path="url(#cardClip)">
    <!-- Primary Action: Direct Scan Notice in Maximum Size -->
    <rect x="20" y="35" width="460" height="145" rx="22" fill="url(#btnGrad)"/>
    <text x="250" y="125" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="52" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="2">SCAN QR CODE</text>

    <!-- Edge-to-edge Scannable QR Code without lateral spacing -->
    <rect x="0" y="215" width="500" height="500" fill="#ffffff"/>
    <image href="${qrDataUrl}" x="0" y="215" width="500" height="500"/>
  </g>
</svg>`;
}

const addonOperationService = {
  parseCatalogExtra,
  inferAddonClientPlatform,
  hydrateUserWatchlistIfEmpty,
  getAddonManifest,
  getCatalog,
  getMetaItem,
  generateQrCode,
  recordQrScanAndGetRedirectUrl,
  generateQrPosterSvg,
};

module.exports = { addonOperationService };
