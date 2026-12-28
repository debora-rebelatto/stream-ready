const { SUPABASE_URL, isSupabaseConfigured, getSupabaseHeaders } = require('../lib/db/supabaseClient');
const { popularReleasesRepository } = require('../server/repositories');
const { syncPopularNewReleases } = require('../lib/popularReleases');

async function verifyPopularTableReady() {
  if (!isSupabaseConfigured()) {
    console.warn('[PopulatePopular] Supabase not configured — running in memory-only mode.');
    return true;
  }

  const res = await fetch(`${SUPABASE_URL}/rest/v1/popular_releases?select=imdb_id&limit=1`, {
    headers: getSupabaseHeaders(),
  });

  if (res.status === 404) {
    const body = await res.text().catch(() => '');
    console.error(
      '[PopulatePopular] Table public.popular_releases does not exist yet in Supabase (HTTP 404).\n' +
        'Run supabase/migrations/20261217_popular_releases.sql in the Supabase SQL Editor first, then re-run: npm run populate:popular\n' +
        `Details: ${body}`
    );
    return false;
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(`[PopulatePopular] Unexpected Supabase response (${res.status}): ${body}`);
    return false;
  }

  return true;
}

async function main() {
  const ready = await verifyPopularTableReady();
  if (!ready) {
    process.exitCode = 1;
    return;
  }

  console.log('[PopulatePopular] Discovering 90-day popular new releases and checking quality...');
  const syncSummary = await syncPopularNewReleases({
    forceDiscovery: true,
    checkBatchLimit: 60,
    repository: popularReleasesRepository,
  });

  const items = await popularReleasesRepository.getPopularReleases();
  const stats = popularReleasesRepository.computeWatchlistStats(items, {
    minQuality: '1080p',
    minAudio: 'any',
  });

  console.log('[PopulatePopular] Completed:', {
    ...syncSummary,
    stats,
  });
}

main().catch((err) => {
  console.error('[PopulatePopular] Fatal error:', err);
  process.exitCode = 1;
});
