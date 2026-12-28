-- ============================================================================
-- MIGRATION: POPULAR NEW RELEASES (90-DAY TRACKED FEED — SERVICE ROLE ONLY)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.popular_releases (
  imdb_id TEXT PRIMARY KEY,
  tmdb_id INTEGER,
  name TEXT NOT NULL,
  year TEXT DEFAULT '',
  release_date DATE,
  poster TEXT DEFAULT '',
  banner TEXT DEFAULT '',
  genres JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT DEFAULT '',
  imdb_rating TEXT DEFAULT '',
  popularity_score NUMERIC DEFAULT 0,
  has_1080p_plus BOOLEAN NOT NULL DEFAULT FALSE,
  best_quality TEXT DEFAULT 'Pending',
  has_atmos BOOLEAN NOT NULL DEFAULT FALSE,
  audio_format TEXT DEFAULT '',
  stream_count INTEGER NOT NULL DEFAULT 0,
  count_1080p_plus INTEGER NOT NULL DEFAULT 0,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_checked TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_popular_releases_release_date
  ON public.popular_releases (release_date DESC);

CREATE INDEX IF NOT EXISTS idx_popular_releases_popularity
  ON public.popular_releases (popularity_score DESC, release_date DESC);

CREATE INDEX IF NOT EXISTS idx_popular_releases_cron_pending
  ON public.popular_releases (last_checked ASC NULLS FIRST)
  WHERE has_1080p_plus = FALSE;

REVOKE ALL ON TABLE public.popular_releases FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.popular_releases TO service_role;
ALTER TABLE public.popular_releases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "popular_releases_all" ON public.popular_releases;
