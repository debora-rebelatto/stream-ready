const attemptsByKey = new Map();

/**
 * Simple bounded in-memory sliding-window rate limiter (per IP / user key).
 */
function checkRateLimit(key, maxAttempts = 10, windowMs = 15 * 60 * 1000, now = Date.now()) {
  if (!key) {
    return { allowed: true, remaining: maxAttempts, retryAfterSeconds: 0 };
  }

  if (attemptsByKey.size > 2000) {
    for (const [k, timestamps] of attemptsByKey.entries()) {
      const recent = timestamps.filter((t) => now - t < windowMs);
      if (recent.length === 0) {
        attemptsByKey.delete(k);
      } else {
        attemptsByKey.set(k, recent);
      }
    }
  }

  const existing = attemptsByKey.get(key) || [];
  const active = existing.filter((t) => now - t < windowMs);

  if (active.length >= maxAttempts) {
    const oldest = active[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    attemptsByKey.set(key, active);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  active.push(now);
  attemptsByKey.set(key, active);
  return { allowed: true, remaining: Math.max(0, maxAttempts - active.length), retryAfterSeconds: 0 };
}

function resetRateLimit(key) {
  if (key) {
    attemptsByKey.delete(key);
  }
}

function clearAllRateLimits() {
  attemptsByKey.clear();
}

module.exports = {
  checkRateLimit,
  resetRateLimit,
  clearAllRateLimits,
};
