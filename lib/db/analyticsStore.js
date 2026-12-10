const {
  SUPABASE_URL,
  isSupabaseConfigured,
  getSupabaseHeaders,
  callSupabaseRpc,
} = require('./supabaseClient');
const { isExcludedTrackingUserId } = require('./memoryStore');

/**
 * Records a first-party telemetry/analytics event in Supabase public.analytics_events.
 */
async function recordAnalyticsEvent(eventName, metadata = {}, userId = null) {
  if (!eventName || typeof eventName !== 'string') return false;
  if (!isSupabaseConfigured()) return false;
  if (isExcludedTrackingUserId(userId)) {
    return false;
  }
  try {
    const row = {
      event_name: eventName.trim(),
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      user_id: userId || null,
    };
    const res = await fetch(`${SUPABASE_URL}/rest/v1/analytics_events`, {
      method: 'POST',
      headers: getSupabaseHeaders({
        Prefer: 'return=minimal',
      }),
      body: JSON.stringify([row]),
    });
    return res.ok;
  } catch (err) {
    console.error('[Analytics] Error recording event to Supabase:', err.message);
    return false;
  }
}

/**
 * Returns aggregated counts of recorded analytics events via SQL RPC.
 */
async function getAnalyticsStats() {
  if (!isSupabaseConfigured()) return {};
  try {
    const summary = await callSupabaseRpc('get_analytics_summary');
    if (!summary || typeof summary !== 'object') return {};
    return {
      totalEvents: Number(summary.totalEvents || 0),
      eventsBreakdown: summary.eventsBreakdown || {},
      recentEvents: Array.isArray(summary.recentEvents) ? summary.recentEvents : [],
    };
  } catch (err) {
    console.error('[Analytics] Error fetching stats:', err.message);
    return {};
  }
}

/**
 * Returns raw telemetry events for non-Supabase / legacy fallback callers.
 */
async function getAnalyticsRawEvents(limit = 500) {
  if (!isSupabaseConfigured()) return [];
  try {
    const clamped = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/analytics_events?select=event_name,metadata,user_id,created_at&order=created_at.desc&limit=${clamped}`,
      {
        method: 'GET',
        headers: getSupabaseHeaders(),
      }
    );
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.error('[Analytics] Error fetching raw events:', err.message);
    return [];
  }
}

/**
 * Fetches pre-aggregated admin analytics from Postgres via SQL RPC.
 */
async function getAdminAnalyticsSnapshot(timeRange = 'all') {
  if (!isSupabaseConfigured()) return null;
  const safeRange = timeRange === '7d' || timeRange === '30d' ? timeRange : 'all';
  return callSupabaseRpc('get_admin_analytics_snapshot', { p_time_range: safeRange });
}

module.exports = {
  recordAnalyticsEvent,
  getAnalyticsStats,
  getAnalyticsRawEvents,
  getAdminAnalyticsSnapshot,
};
