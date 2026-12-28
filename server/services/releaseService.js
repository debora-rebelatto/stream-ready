const crypto = require('crypto');
const pkg = require('../../package.json');

function clampCanaryPercent(raw) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(100, Math.round(parsed)));
}

function getReleaseMetadata(env = process.env) {
  const rawSlot = String(env.RELEASE_SLOT || 'blue')
    .trim()
    .toLowerCase();
  const slot = ['blue', 'green', 'canary'].includes(rawSlot) ? rawSlot : 'blue';

  const commitSha = String(env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA || '').trim();
  const version =
    String(env.RELEASE_VERSION || '').trim() ||
    (commitSha ? commitSha.slice(0, 7) : `v${pkg.version}`);

  const canaryPercent = clampCanaryPercent(env.CANARY_PERCENT ?? 0);

  return {
    slot,
    version,
    canaryPercent,
    environment: env.VERCEL_ENV || env.NODE_ENV || 'development',
  };
}

function parseCookieValue(cookieHeader, name) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function deterministicBucket(seed) {
  const digest = crypto.createHash('sha256').update(String(seed)).digest();
  return digest.readUInt32BE(0) % 100;
}

function resolveCanaryCohort({
  cookieHeader = '',
  overrideHeader = '',
  seed = '',
  canaryPercent = 0,
}) {
  const pct = clampCanaryPercent(canaryPercent);
  const override = String(overrideHeader || '')
    .trim()
    .toLowerCase();

  if (override === 'always' || override === 'canary' || override === '1') {
    return { isCanary: true, cohort: 'canary', source: 'override', shouldSetCookie: false };
  }
  if (override === 'never' || override === 'stable' || override === '0') {
    return { isCanary: false, cohort: 'stable', source: 'override', shouldSetCookie: false };
  }

  if (pct <= 0) {
    return { isCanary: false, cohort: 'stable', source: 'disabled', shouldSetCookie: false };
  }
  if (pct >= 100) {
    return { isCanary: true, cohort: 'canary', source: 'full-rollout', shouldSetCookie: false };
  }

  const existingCookie = parseCookieValue(cookieHeader, 'sw_canary');
  if (existingCookie === '1') {
    return { isCanary: true, cohort: 'canary', source: 'cookie', shouldSetCookie: false };
  }
  if (existingCookie === '0') {
    return { isCanary: false, cohort: 'stable', source: 'cookie', shouldSetCookie: false };
  }

  const bucket = seed ? deterministicBucket(seed) : crypto.randomInt(0, 100);
  const isCanary = bucket < pct;
  return {
    isCanary,
    cohort: isCanary ? 'canary' : 'stable',
    source: seed ? 'deterministic' : 'random',
    shouldSetCookie: true,
  };
}

module.exports = {
  clampCanaryPercent,
  getReleaseMetadata,
  parseCookieValue,
  deterministicBucket,
  resolveCanaryCohort,
};
