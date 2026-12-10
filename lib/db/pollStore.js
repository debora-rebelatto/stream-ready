const {
  SUPABASE_URL,
  isSupabaseConfigured,
  getSupabaseHeaders,
  callSupabaseRpc,
} = require('./supabaseClient');

/**
 * Saves the user's vote in the roadmap feature poll.
 */
async function savePollVote(userId, option, customText = '') {
  if (!userId || !option) {
    return { success: false, error: 'User ID and selected option are required' };
  }
  if (!isSupabaseConfigured()) return { success: false, error: 'Database not configured' };
  try {
    const row = {
      user_id: userId,
      selected_option: String(option).trim(),
      custom_text: String(customText || '')
        .trim()
        .slice(0, 500),
    };
    const res = await fetch(`${SUPABASE_URL}/rest/v1/poll_votes?on_conflict=user_id`, {
      method: 'POST',
      headers: getSupabaseHeaders({
        Prefer: 'resolution=merge-duplicates,return=representation',
      }),
      body: JSON.stringify([row]),
    });
    if (!res.ok) {
      const errText = await res.text();
      return { success: false, error: errText };
    }
    const saved = await res.json();
    return { success: true, vote: saved[0] };
  } catch (err) {
    console.error('[Poll] Error saving vote:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Returns the user's existing poll vote if present.
 */
async function getPollVote(userId) {
  if (!userId || !isSupabaseConfigured()) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/poll_votes?select=id,user_id,selected_option,custom_text,created_at&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
      {
        method: 'GET',
        headers: getSupabaseHeaders(),
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  } catch (err) {
    console.error('[Poll] Error getting vote:', err.message);
    return null;
  }
}

/**
 * Returns aggregated roadmap poll results via SQL RPC (zero full-table download).
 */
async function getPollResults() {
  const emptyRes = {
    totalVotes: 0,
    breakdown: {},
    votes: {},
    feedbackList: [],
    customFeedback: [],
  };
  if (!isSupabaseConfigured()) return emptyRes;
  try {
    const summary = await callSupabaseRpc('get_poll_results_summary');
    if (!summary || typeof summary !== 'object') return emptyRes;
    const breakdown = summary.breakdown || summary.votes || {};
    const feedbackList = Array.isArray(summary.feedbackList) ? summary.feedbackList : [];
    return {
      totalVotes: Number(summary.totalVotes || 0),
      breakdown,
      votes: breakdown,
      feedbackList: feedbackList.slice(0, 100),
      customFeedback: feedbackList.slice(0, 100),
    };
  } catch (err) {
    console.error('[Poll] Error getting poll results:', err.message);
    return emptyRes;
  }
}

module.exports = {
  savePollVote,
  getPollVote,
  getPollResults,
};
