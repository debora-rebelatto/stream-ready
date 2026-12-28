-- ============================================================================
-- STREMIO WATCHLIST (GOOD QUALITY TRACKER) — CANONICAL SUPABASE SCHEMA
-- ============================================================================

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS public.watchlist_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  stremio_auth_key TEXT,
  min_quality TEXT DEFAULT '1080p',
  min_audio TEXT DEFAULT 'any',
  auto_sync_watched BOOLEAN DEFAULT FALSE,
  track_watchlist_watched BOOLEAN DEFAULT TRUE,
  sync_previously_watched BOOLEAN DEFAULT FALSE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  discord_webhook_url TEXT,
  discord_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  telegram_chat_id TEXT,
  telegram_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  email_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  notification_email TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_watchlist_users_email ON public.watchlist_users (email);
CREATE INDEX IF NOT EXISTS idx_watchlist_users_autosync
  ON public.watchlist_users (id)
  WHERE auto_sync_watched = TRUE AND stremio_auth_key IS NOT NULL;

-- 2. WATCHLIST ITEMS TABLE
CREATE TABLE IF NOT EXISTS public.watchlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.watchlist_users(id) ON DELETE CASCADE,
  imdb_id TEXT NOT NULL,
  name TEXT NOT NULL,
  year TEXT DEFAULT '',
  poster TEXT DEFAULT '',
  has_1080p_plus BOOLEAN DEFAULT FALSE,
  best_quality TEXT DEFAULT 'Pending',
  has_atmos BOOLEAN DEFAULT FALSE,
  audio_format TEXT DEFAULT '',
  stream_count INTEGER DEFAULT 0,
  added_at TIMESTAMPTZ DEFAULT NOW(),
  last_checked TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  release_date TEXT,
  is_watched BOOLEAN NOT NULL DEFAULT FALSE,
  watched_at TIMESTAMPTZ,
  custom_lists JSONB NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT uq_watchlist_items_user_imdb UNIQUE (user_id, imdb_id)
);

CREATE INDEX IF NOT EXISTS idx_watchlist_items_user_id ON public.watchlist_items (user_id, added_at DESC);
CREATE INDEX IF NOT EXISTS idx_watchlist_items_ready ON public.watchlist_items (has_1080p_plus);
CREATE INDEX IF NOT EXISTS idx_watchlist_items_imdb_id ON public.watchlist_items (imdb_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_items_cron_pending
  ON public.watchlist_items (last_checked ASC NULLS FIRST, imdb_id)
  WHERE is_watched = FALSE;

-- 3. CUSTOM LISTS TABLE
CREATE TABLE IF NOT EXISTS public.watchlist_custom_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.watchlist_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  emoji TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_watchlist_custom_lists_user_id ON public.watchlist_custom_lists (user_id, created_at ASC);

-- 4. FIRST-PARTY ANALYTICS EVENTS TABLE
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.watchlist_users(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_name_created ON public.analytics_events (event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_user_id ON public.analytics_events (user_id);

-- 5. ROADMAP FEATURE POLL VOTES TABLE
CREATE TABLE IF NOT EXISTS public.poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.watchlist_users(id) ON DELETE CASCADE,
  selected_option TEXT NOT NULL,
  custom_text TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_poll_user UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_poll_votes_option ON public.poll_votes (selected_option);
CREATE INDEX IF NOT EXISTS idx_poll_votes_user ON public.poll_votes (user_id);

-- 5B. POPULAR NEW RELEASES TABLE (SHARED 90-DAY TRACKED FEED — WEB DASHBOARD ONLY)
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

-- 5C. CANONICAL MOVIES TABLE (1 ROW PER IMDB_ID) & CRON SYNC STATE
CREATE TABLE IF NOT EXISTS public.movies (
  imdb_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  year TEXT DEFAULT '',
  poster TEXT DEFAULT '',
  release_date TEXT,
  has_1080p_plus BOOLEAN NOT NULL DEFAULT FALSE,
  best_quality TEXT DEFAULT 'Pending',
  has_atmos BOOLEAN NOT NULL DEFAULT FALSE,
  audio_format TEXT DEFAULT '',
  stream_count INTEGER NOT NULL DEFAULT 0,
  count_1080p_plus INTEGER NOT NULL DEFAULT 0,
  last_checked TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_movies_cron_check
  ON public.movies (last_checked ASC NULLS FIRST);

CREATE TABLE IF NOT EXISTS public.cron_sync_state (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. IDEMPOTENT COLUMN MIGRATIONS FOR EXISTING DATABASES
ALTER TABLE public.watchlist_users
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS discord_webhook_url TEXT,
  ADD COLUMN IF NOT EXISTS discord_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT,
  ADD COLUMN IF NOT EXISTS telegram_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS email_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS notification_email TEXT;

ALTER TABLE public.watchlist_items
  ADD COLUMN IF NOT EXISTS ready_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS release_date TEXT,
  ADD COLUMN IF NOT EXISTS is_watched BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS watched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS custom_lists JSONB NOT NULL DEFAULT '[]'::jsonb;

INSERT INTO public.movies (
  imdb_id,
  name,
  year,
  poster,
  release_date,
  has_1080p_plus,
  best_quality,
  has_atmos,
  audio_format,
  stream_count,
  count_1080p_plus,
  last_checked,
  ready_at,
  updated_at
)
SELECT DISTINCT ON (src.imdb_id)
  src.imdb_id,
  COALESCE(NULLIF(src.name, ''), src.imdb_id),
  COALESCE(src.year, ''),
  COALESCE(src.poster, ''),
  src.release_date,
  COALESCE(src.has_1080p_plus, FALSE),
  COALESCE(NULLIF(src.best_quality, ''), 'Pending'),
  COALESCE(src.has_atmos, FALSE),
  COALESCE(src.audio_format, ''),
  COALESCE(src.stream_count, 0),
  COALESCE(src.count_1080p_plus, 0),
  src.last_checked,
  src.ready_at,
  NOW()
FROM (
  SELECT
    pr.imdb_id,
    pr.name,
    pr.year,
    pr.poster,
    pr.release_date::TEXT AS release_date,
    pr.has_1080p_plus,
    pr.best_quality,
    pr.has_atmos,
    pr.audio_format,
    pr.stream_count,
    pr.count_1080p_plus,
    pr.last_checked,
    pr.ready_at
  FROM public.popular_releases pr
  WHERE pr.imdb_id IS NOT NULL AND pr.imdb_id <> ''
  UNION ALL
  SELECT
    wi.imdb_id,
    wi.name,
    wi.year,
    wi.poster,
    wi.release_date,
    wi.has_1080p_plus,
    wi.best_quality,
    wi.has_atmos,
    wi.audio_format,
    wi.stream_count,
    0 AS count_1080p_plus,
    wi.last_checked,
    wi.ready_at
  FROM public.watchlist_items wi
  WHERE wi.imdb_id IS NOT NULL AND wi.imdb_id <> ''
) src
ORDER BY
  src.imdb_id,
  src.last_checked DESC NULLS LAST,
  src.has_1080p_plus DESC NULLS LAST
ON CONFLICT (imdb_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.ensure_movie_row_exists()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.imdb_id IS NOT NULL AND NEW.imdb_id <> '' THEN
    INSERT INTO public.movies (
      imdb_id,
      name,
      year,
      poster,
      release_date,
      has_1080p_plus,
      best_quality,
      has_atmos,
      audio_format,
      stream_count,
      last_checked,
      ready_at,
      updated_at
    ) VALUES (
      NEW.imdb_id,
      COALESCE(NULLIF(NEW.name, ''), NEW.imdb_id),
      COALESCE(NEW.year, ''),
      COALESCE(NEW.poster, ''),
      NEW.release_date::TEXT,
      COALESCE(NEW.has_1080p_plus, FALSE),
      COALESCE(NULLIF(NEW.best_quality, ''), 'Pending'),
      COALESCE(NEW.has_atmos, FALSE),
      COALESCE(NEW.audio_format, ''),
      COALESCE(NEW.stream_count, 0),
      NEW.last_checked,
      NEW.ready_at,
      NOW()
    )
    ON CONFLICT (imdb_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_watchlist_items_ensure_movie ON public.watchlist_items;
CREATE TRIGGER trg_watchlist_items_ensure_movie
  BEFORE INSERT OR UPDATE OF imdb_id ON public.watchlist_items
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_movie_row_exists();

DROP TRIGGER IF EXISTS trg_popular_releases_ensure_movie ON public.popular_releases;
CREATE TRIGGER trg_popular_releases_ensure_movie
  BEFORE INSERT OR UPDATE OF imdb_id ON public.popular_releases
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_movie_row_exists();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_watchlist_items_movie'
  ) THEN
    ALTER TABLE public.watchlist_items
      ADD CONSTRAINT fk_watchlist_items_movie
      FOREIGN KEY (imdb_id) REFERENCES public.movies(imdb_id) ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_popular_releases_movie'
  ) THEN
    ALTER TABLE public.popular_releases
      ADD CONSTRAINT fk_popular_releases_movie
      FOREIGN KEY (imdb_id) REFERENCES public.movies(imdb_id) ON UPDATE CASCADE;
  END IF;
END;
$$;

-- 7. SERVER-SIDE SQL FUNCTIONS (RPCs) — RESTRICTED TO service_role
CREATE OR REPLACE FUNCTION public.is_watchlist_item_ready(
  p_has_1080p_plus BOOLEAN,
  p_best_quality TEXT,
  p_has_atmos BOOLEAN,
  p_audio_format TEXT,
  p_min_quality TEXT DEFAULT '1080p',
  p_min_audio TEXT DEFAULT 'any'
) RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    CASE
      WHEN COALESCE(p_min_quality, '1080p') = '4k' THEN
        COALESCE(p_best_quality, '') ~* '(4k|2160p|uhd)'
      ELSE
        COALESCE(p_has_1080p_plus, FALSE)
    END
    AND
    CASE COALESCE(p_min_audio, 'any')
      WHEN 'atmos' THEN COALESCE(p_has_atmos, FALSE)
      WHEN 'surround' THEN
        COALESCE(p_has_atmos, FALSE)
        OR COALESCE(p_audio_format, '') ~* '\y(atmos|truehd|dts|ddp|5\.1|7\.1|surround|flac)\y'
      ELSE TRUE
    END;
$$;

CREATE OR REPLACE FUNCTION public.get_cached_movies(p_imdb_ids TEXT[])
RETURNS TABLE (
  imdb_id TEXT,
  name TEXT,
  year TEXT,
  poster TEXT,
  release_date TEXT,
  has_1080p_plus BOOLEAN,
  best_quality TEXT,
  has_atmos BOOLEAN,
  audio_format TEXT,
  stream_count INTEGER,
  count_1080p_plus INTEGER,
  last_checked TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.imdb_id,
    m.name,
    m.year,
    m.poster,
    m.release_date,
    m.has_1080p_plus,
    m.best_quality,
    m.has_atmos,
    m.audio_format,
    m.stream_count,
    m.count_1080p_plus,
    m.last_checked,
    m.ready_at,
    m.updated_at
  FROM public.movies m
  WHERE m.imdb_id = ANY(COALESCE(p_imdb_ids, ARRAY[]::TEXT[]));
$$;

CREATE OR REPLACE FUNCTION public.bulk_upsert_movies(p_movies JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  IF p_movies IS NULL OR jsonb_typeof(p_movies) <> 'array' OR jsonb_array_length(p_movies) = 0 THEN
    RETURN jsonb_build_object('upsertedCount', 0);
  END IF;

  WITH incoming AS (
    SELECT DISTINCT ON (u.imdb_id)
      u.imdb_id,
      u.name,
      u.year,
      u.poster,
      u.release_date,
      u.has_1080p_plus,
      u.best_quality,
      u.has_atmos,
      u.audio_format,
      u.stream_count,
      u.count_1080p_plus,
      u.last_checked,
      u.ready_at
    FROM jsonb_to_recordset(p_movies) AS u(
      imdb_id TEXT,
      name TEXT,
      year TEXT,
      poster TEXT,
      release_date TEXT,
      has_1080p_plus BOOLEAN,
      best_quality TEXT,
      has_atmos BOOLEAN,
      audio_format TEXT,
      stream_count INTEGER,
      count_1080p_plus INTEGER,
      last_checked TIMESTAMPTZ,
      ready_at TIMESTAMPTZ
    )
    WHERE u.imdb_id IS NOT NULL AND u.imdb_id <> ''
    ORDER BY u.imdb_id, u.last_checked DESC NULLS LAST
  ),
  upserted AS (
    INSERT INTO public.movies (
      imdb_id,
      name,
      year,
      poster,
      release_date,
      has_1080p_plus,
      best_quality,
      has_atmos,
      audio_format,
      stream_count,
      count_1080p_plus,
      last_checked,
      ready_at,
      updated_at
    )
    SELECT
      i.imdb_id,
      COALESCE(NULLIF(i.name, ''), i.imdb_id),
      COALESCE(i.year, ''),
      COALESCE(i.poster, ''),
      NULLIF(i.release_date, ''),
      COALESCE(i.has_1080p_plus, FALSE),
      COALESCE(NULLIF(i.best_quality, ''), 'Pending'),
      COALESCE(i.has_atmos, FALSE),
      COALESCE(i.audio_format, ''),
      COALESCE(i.stream_count, 0),
      COALESCE(i.count_1080p_plus, 0),
      i.last_checked,
      CASE
        WHEN COALESCE(i.has_1080p_plus, FALSE) THEN COALESCE(i.ready_at, NOW())
        ELSE NULL
      END,
      NOW()
    FROM incoming i
    ON CONFLICT (imdb_id) DO UPDATE SET
      name = COALESCE(NULLIF(NULLIF(EXCLUDED.name, ''), EXCLUDED.imdb_id), public.movies.name),
      year = COALESCE(NULLIF(EXCLUDED.year, ''), public.movies.year),
      poster = COALESCE(NULLIF(EXCLUDED.poster, ''), public.movies.poster),
      release_date = COALESCE(NULLIF(EXCLUDED.release_date, ''), public.movies.release_date),
      has_1080p_plus = EXCLUDED.has_1080p_plus,
      best_quality = COALESCE(NULLIF(EXCLUDED.best_quality, ''), public.movies.best_quality),
      has_atmos = EXCLUDED.has_atmos,
      audio_format = COALESCE(EXCLUDED.audio_format, ''),
      stream_count = COALESCE(EXCLUDED.stream_count, 0),
      count_1080p_plus = COALESCE(EXCLUDED.count_1080p_plus, 0),
      last_checked = COALESCE(EXCLUDED.last_checked, public.movies.last_checked),
      ready_at = CASE
        WHEN EXCLUDED.has_1080p_plus THEN COALESCE(public.movies.ready_at, EXCLUDED.ready_at, NOW())
        ELSE NULL
      END,
      updated_at = NOW()
    RETURNING 1
  )
  SELECT COUNT(*)::INTEGER INTO v_count FROM upserted;

  RETURN jsonb_build_object('upsertedCount', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.bulk_mark_items_notified(p_entries JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' OR jsonb_array_length(p_entries) = 0 THEN
    RETURN jsonb_build_object('updatedCount', 0);
  END IF;

  WITH updated AS (
    UPDATE public.watchlist_items wi
    SET notified_at = COALESCE(e.notified_at, NOW())
    FROM jsonb_to_recordset(p_entries) AS e(
      user_id UUID,
      imdb_id TEXT,
      notified_at TIMESTAMPTZ
    )
    WHERE wi.user_id = e.user_id
      AND wi.imdb_id = e.imdb_id
    RETURNING 1
  )
  SELECT COUNT(*)::INTEGER INTO v_count FROM updated;

  RETURN jsonb_build_object('updatedCount', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_top_community_movies(p_limit INTEGER DEFAULT 3)
RETURNS TABLE (
  id TEXT,
  name TEXT,
  year TEXT,
  poster TEXT,
  "userCount" BIGINT,
  "readyCount" BIGINT,
  "bestQuality" TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH aggregated AS (
    SELECT
      wi.imdb_id AS id,
      COUNT(DISTINCT wi.user_id)::BIGINT AS user_count,
      COUNT(DISTINCT wi.user_id) FILTER (WHERE COALESCE(m.has_1080p_plus, wi.has_1080p_plus, FALSE))::BIGINT AS ready_count,
      MAX(COALESCE(NULLIF(m.name, ''), NULLIF(wi.name, ''))) AS fallback_name,
      MAX(COALESCE(NULLIF(m.year, ''), NULLIF(wi.year, ''))) AS year,
      MAX(COALESCE(NULLIF(m.poster, ''), NULLIF(wi.poster, ''))) AS poster,
      MAX(
        COALESCE(
          NULLIF(NULLIF(m.best_quality, 'Pending'), 'Watched'),
          NULLIF(NULLIF(wi.best_quality, 'Pending'), 'Watched')
        )
      ) AS best_quality
    FROM public.watchlist_items wi
    LEFT JOIN public.movies m ON m.imdb_id = wi.imdb_id
    WHERE wi.imdb_id IS NOT NULL AND wi.imdb_id <> ''
    GROUP BY wi.imdb_id
  )
  SELECT
    a.id,
    COALESCE(a.fallback_name, a.id) AS name,
    COALESCE(a.year, '') AS year,
    COALESCE(a.poster, '') AS poster,
    a.user_count AS "userCount",
    a.ready_count AS "readyCount",
    COALESCE(a.best_quality, 'Pending') AS "bestQuality"
  FROM aggregated a
  ORDER BY a.user_count DESC, a.ready_count DESC, a.id ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 3), 1), 20);
$$;

CREATE OR REPLACE FUNCTION public.get_top_unreleased_movies(p_limit INTEGER DEFAULT 10)
RETURNS TABLE (
  id TEXT,
  name TEXT,
  year TEXT,
  "releaseDate" TEXT,
  poster TEXT,
  "userCount" BIGINT,
  "readyCount" BIGINT,
  "bestQuality" TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH aggregated AS (
    SELECT
      wi.imdb_id AS id,
      COUNT(DISTINCT wi.user_id)::BIGINT AS user_count,
      BOOL_OR(COALESCE(m.has_1080p_plus, wi.has_1080p_plus, FALSE)) AS has_ready,
      MAX(COALESCE(m.stream_count, wi.stream_count, 0)) AS max_streams,
      MAX(COALESCE(NULLIF(m.name, ''), NULLIF(wi.name, ''))) AS fallback_name,
      MAX(COALESCE(NULLIF(m.year, ''), NULLIF(wi.year, ''))) AS year,
      MAX(COALESCE(NULLIF(m.release_date, ''), NULLIF(wi.release_date, ''))) AS release_date,
      MAX(COALESCE(NULLIF(m.poster, ''), NULLIF(wi.poster, ''))) AS poster,
      COALESCE(
        MAX(
          COALESCE(
            NULLIF(NULLIF(m.best_quality, 'Pending'), 'Watched'),
            NULLIF(NULLIF(wi.best_quality, 'Pending'), 'Watched')
          )
        ),
        'Pending'
      ) AS best_quality
    FROM public.watchlist_items wi
    LEFT JOIN public.movies m ON m.imdb_id = wi.imdb_id
    WHERE COALESCE(wi.is_watched, FALSE) = FALSE
      AND wi.imdb_id IS NOT NULL
      AND wi.imdb_id <> ''
    GROUP BY wi.imdb_id
  ),
  unreleased AS (
    SELECT a.*
    FROM aggregated a
    WHERE CASE
      WHEN a.release_date IS NOT NULL
        AND a.release_date ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])'
      THEN SUBSTRING(a.release_date FROM 1 FOR 10)::DATE > (NOW() AT TIME ZONE 'UTC')::DATE
      WHEN a.year IS NOT NULL
        AND a.year ~ '\d{4}'
        AND SUBSTRING(a.year FROM '\d{4}')::INTEGER > EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'UTC'))::INTEGER
      THEN TRUE
      WHEN a.has_ready THEN FALSE
      WHEN a.best_quality ~* '(ainda não lançado|não lançado|indisponível|unreleased|not released|unavailable)'
      THEN TRUE
      WHEN a.year IS NOT NULL
        AND a.year ~ '\d{4}'
        AND SUBSTRING(a.year FROM '\d{4}')::INTEGER < EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'UTC'))::INTEGER
      THEN FALSE
      ELSE
        COALESCE(a.max_streams, 0) = 0
        AND a.best_quality !~* '(cam|theater|gravação de cinema|check error|erro na verificação|720p|1080p|2160p|4k)'
    END
  )
  SELECT
    u.id,
    COALESCE(u.fallback_name, u.id) AS name,
    COALESCE(u.year, '') AS year,
    u.release_date AS "releaseDate",
    COALESCE(u.poster, '') AS poster,
    u.user_count AS "userCount",
    0::BIGINT AS "readyCount",
    'Unreleased'::TEXT AS "bestQuality"
  FROM unreleased u
  ORDER BY
    u.user_count DESC,
    COALESCE(SUBSTRING(u.release_date FROM '^\d{4}-\d{2}-\d{2}'), '9999-12-31') ASC,
    COALESCE(u.fallback_name, u.id) ASC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 20);
$$;

DROP FUNCTION IF EXISTS public.get_cron_pending_batch(INTEGER);
CREATE OR REPLACE FUNCTION public.get_cron_pending_batch(p_batch_limit INTEGER DEFAULT 30)
RETURNS TABLE (
  user_id UUID,
  user_email TEXT,
  min_quality TEXT,
  min_audio TEXT,
  notifications_enabled BOOLEAN,
  discord_webhook_url TEXT,
  discord_notifications_enabled BOOLEAN,
  telegram_chat_id TEXT,
  telegram_notifications_enabled BOOLEAN,
  email_notifications_enabled BOOLEAN,
  notification_email TEXT,
  item_row_id UUID,
  imdb_id TEXT,
  name TEXT,
  year TEXT,
  poster TEXT,
  release_date TEXT,
  added_at TIMESTAMPTZ,
  has_1080p_plus BOOLEAN,
  best_quality TEXT,
  has_atmos BOOLEAN,
  audio_format TEXT,
  stream_count INTEGER,
  last_checked TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  is_watched BOOLEAN,
  watched_at TIMESTAMPTZ,
  custom_lists JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH joined_items AS (
    SELECT
      wi.id AS item_row_id,
      wi.user_id,
      wi.imdb_id,
      COALESCE(NULLIF(m.name, ''), wi.name) AS name,
      COALESCE(NULLIF(m.year, ''), wi.year) AS year,
      COALESCE(NULLIF(m.poster, ''), wi.poster) AS poster,
      COALESCE(NULLIF(m.release_date, ''), NULLIF(wi.release_date, '')) AS release_date,
      wi.added_at,
      COALESCE(m.has_1080p_plus, wi.has_1080p_plus, FALSE) AS has_1080p_plus,
      COALESCE(NULLIF(m.best_quality, ''), wi.best_quality, 'Pending') AS best_quality,
      COALESCE(m.has_atmos, wi.has_atmos, FALSE) AS has_atmos,
      COALESCE(m.audio_format, wi.audio_format, '') AS audio_format,
      COALESCE(m.stream_count, wi.stream_count, 0) AS stream_count,
      COALESCE(m.last_checked, wi.last_checked) AS last_checked,
      COALESCE(m.ready_at, wi.ready_at) AS ready_at,
      wi.notified_at,
      wi.is_watched,
      wi.watched_at,
      COALESCE(to_jsonb(wi.custom_lists), '[]'::jsonb) AS custom_lists,
      wu.email AS user_email,
      COALESCE(wu.min_quality, '1080p') AS min_quality,
      COALESCE(wu.min_audio, 'any') AS min_audio,
      COALESCE(wu.notifications_enabled, FALSE) AS notifications_enabled,
      wu.discord_webhook_url,
      COALESCE(wu.discord_notifications_enabled, FALSE) AS discord_notifications_enabled,
      wu.telegram_chat_id,
      COALESCE(wu.telegram_notifications_enabled, FALSE) AS telegram_notifications_enabled,
      COALESCE(wu.email_notifications_enabled, FALSE) AS email_notifications_enabled,
      wu.notification_email
    FROM public.watchlist_items wi
    INNER JOIN public.watchlist_users wu ON wu.id = wi.user_id
    LEFT JOIN public.movies m ON m.imdb_id = wi.imdb_id
    WHERE COALESCE(wi.is_watched, FALSE) = FALSE
      AND wi.imdb_id IS NOT NULL
      AND wi.imdb_id <> ''
  ),
  pending_items AS (
    SELECT ji.*
    FROM joined_items ji
    WHERE NOT public.is_watchlist_item_ready(
      ji.has_1080p_plus,
      ji.best_quality,
      ji.has_atmos,
      ji.audio_format,
      ji.min_quality,
      ji.min_audio
    )
    AND NOT (
      ji.release_date IS NOT NULL
      AND ji.release_date ~ '^\d{4}-\d{2}-\d{2}'
      AND SUBSTRING(ji.release_date FROM 1 FOR 10)::DATE > ((NOW() AT TIME ZONE 'UTC')::DATE + 14)
      AND ji.last_checked IS NOT NULL
      AND ji.last_checked > NOW() - INTERVAL '72 hours'
    )
    AND NOT (
      ji.has_1080p_plus = TRUE
      AND ji.year IS NOT NULL
      AND ji.year ~ '^\d{4}'
      AND SUBSTRING(ji.year FROM 1 FOR 4)::INTEGER < (EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'UTC'))::INTEGER - 1)
      AND ji.last_checked IS NOT NULL
      AND ji.last_checked > NOW() - INTERVAL '24 hours'
    )
  ),
  target_movies AS (
    SELECT
      pi.imdb_id,
      MIN(COALESCE(pi.last_checked, '1970-01-01T00:00:00Z'::timestamptz)) AS oldest_checked
    FROM pending_items pi
    GROUP BY pi.imdb_id
    ORDER BY oldest_checked ASC, pi.imdb_id ASC
    LIMIT LEAST(GREATEST(COALESCE(p_batch_limit, 30), 1), 100)
  )
  SELECT
    pi.user_id,
    pi.user_email,
    pi.min_quality,
    pi.min_audio,
    pi.notifications_enabled,
    pi.discord_webhook_url,
    pi.discord_notifications_enabled,
    pi.telegram_chat_id,
    pi.telegram_notifications_enabled,
    pi.email_notifications_enabled,
    pi.notification_email,
    pi.item_row_id,
    pi.imdb_id,
    pi.name,
    pi.year,
    pi.poster,
    pi.release_date,
    pi.added_at,
    pi.has_1080p_plus,
    pi.best_quality,
    pi.has_atmos,
    pi.audio_format,
    pi.stream_count,
    pi.last_checked,
    pi.ready_at,
    pi.notified_at,
    pi.is_watched,
    pi.watched_at,
    pi.custom_lists
  FROM pending_items pi
  INNER JOIN target_movies tm ON tm.imdb_id = pi.imdb_id
  ORDER BY tm.oldest_checked ASC, pi.imdb_id ASC;
$$;

CREATE OR REPLACE FUNCTION public.get_poll_results_summary()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH option_counts AS (
    SELECT
      TRIM(selected_option) AS opt,
      COUNT(*)::BIGINT AS cnt
    FROM public.poll_votes
    WHERE selected_option IS NOT NULL AND TRIM(selected_option) <> ''
    GROUP BY TRIM(selected_option)
  ),
  total_count AS (
    SELECT COUNT(*)::BIGINT AS total FROM public.poll_votes
  ),
  feedback AS (
    SELECT
      TRIM(selected_option) AS option,
      TRIM(custom_text) AS text,
      TRIM(custom_text) AS "customText",
      created_at AS "createdAt"
    FROM public.poll_votes
    WHERE custom_text IS NOT NULL AND TRIM(custom_text) <> ''
    ORDER BY created_at DESC
    LIMIT 100
  )
  SELECT jsonb_build_object(
    'totalVotes', COALESCE((SELECT total FROM total_count), 0),
    'breakdown', COALESCE((SELECT jsonb_object_agg(opt, cnt) FROM option_counts), '{}'::jsonb),
    'votes', COALESCE((SELECT jsonb_object_agg(opt, cnt) FROM option_counts), '{}'::jsonb),
    'feedbackList', COALESCE((SELECT jsonb_agg(to_jsonb(f)) FROM feedback f), '[]'::jsonb),
    'customFeedback', COALESCE((SELECT jsonb_agg(to_jsonb(f)) FROM feedback f), '[]'::jsonb)
  );
$$;

CREATE OR REPLACE FUNCTION public.get_analytics_summary()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH counts AS (
    SELECT event_name, COUNT(*)::BIGINT AS cnt
    FROM public.analytics_events
    GROUP BY event_name
  ),
  recent AS (
    SELECT event_name, created_at
    FROM public.analytics_events
    ORDER BY created_at DESC
    LIMIT 10
  ),
  total_count AS (
    SELECT COUNT(*)::BIGINT AS total FROM public.analytics_events
  )
  SELECT jsonb_build_object(
    'totalEvents', COALESCE((SELECT total FROM total_count), 0),
    'eventsBreakdown', COALESCE((SELECT jsonb_object_agg(event_name, cnt) FROM counts), '{}'::jsonb),
    'recentEvents', COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM recent r), '[]'::jsonb)
  );
$$;

CREATE OR REPLACE FUNCTION public.get_admin_analytics_snapshot(p_time_range TEXT DEFAULT 'all')
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today_utc DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_day_count INTEGER;
  v_earliest_user_date DATE;
  v_earliest_movie_date DATE;
  v_signup_start DATE;
  v_movies_start DATE;
  v_users_before BIGINT := 0;
  v_total_users BIGINT := 0;
  v_track_users BIGINT := 0;
  v_auto_sync_users BIGINT := 0;
  v_sync_prev_users BIGINT := 0;
  v_q1080p_users BIGINT := 0;
  v_q4k_users BIGINT := 0;
  v_notif_enabled BIGINT := 0;
  v_notif_email BIGINT := 0;
  v_notif_tg BIGINT := 0;
  v_notif_discord BIGINT := 0;
  v_total_lists BIGINT := 0;
  v_users_with_lists BIGINT := 0;
  v_ready_items BIGINT := 0;
  v_waiting_items BIGINT := 0;
  v_watched_items BIGINT := 0;
  v_active_items BIGINT := 0;
  v_tracked_items BIGINT := 0;
  v_active_24h BIGINT := 0;
  v_active_7d BIGINT := 0;
  v_active_30d BIGINT := 0;
  v_manifest_copied BIGINT := 0;
  v_install_clicked BIGINT := 0;
  v_qr_scanned BIGINT := 0;
  v_active_addon_30d BIGINT := 0;
  v_tv_users_30d BIGINT := 0;
  v_migrated_token_30d BIGINT := 0;
  v_legacy_token_30d BIGINT := 0;
  v_curated_added BIGINT := 0;
  v_sent_total BIGINT := 0;
  v_sent_email BIGINT := 0;
  v_sent_tg BIGINT := 0;
  v_sent_discord BIGINT := 0;
  v_clicked_total BIGINT := 0;
  v_clicked_email BIGINT := 0;
  v_clicked_tg BIGINT := 0;
  v_clicked_discord BIGINT := 0;
  v_events_breakdown JSONB := '[]'::jsonb;
  v_recent_events JSONB := '[]'::jsonb;
  v_daily_signups JSONB := '[]'::jsonb;
  v_daily_movies JSONB := '[]'::jsonb;
  v_top_movies JSONB := '[]'::jsonb;
  v_top_unreleased_movies JSONB := '[]'::jsonb;
  v_poll_results JSONB := '{}'::jsonb;
BEGIN
  SELECT
    COUNT(*)::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(track_watchlist_watched, TRUE))::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(auto_sync_watched, FALSE))::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(sync_previously_watched, FALSE))::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(min_quality, '1080p') <> '4k')::BIGINT,
    COUNT(*) FILTER (WHERE min_quality = '4k')::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(notifications_enabled, FALSE))::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(notifications_enabled, FALSE) AND COALESCE(email_notifications_enabled, FALSE))::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(notifications_enabled, FALSE) AND COALESCE(telegram_notifications_enabled, FALSE) AND COALESCE(telegram_chat_id, '') <> '')::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(notifications_enabled, FALSE) AND COALESCE(discord_notifications_enabled, FALSE) AND COALESCE(discord_webhook_url, '') <> '')::BIGINT
  INTO
    v_total_users,
    v_track_users,
    v_auto_sync_users,
    v_sync_prev_users,
    v_q1080p_users,
    v_q4k_users,
    v_notif_enabled,
    v_notif_email,
    v_notif_tg,
    v_notif_discord
  FROM public.watchlist_users;

  SELECT
    COUNT(*)::BIGINT,
    COUNT(DISTINCT user_id)::BIGINT
  INTO v_total_lists, v_users_with_lists
  FROM public.watchlist_custom_lists;

  SELECT
    COUNT(*)::BIGINT,
    COUNT(*) FILTER (WHERE COALESCE(wi.is_watched, FALSE))::BIGINT,
    COUNT(*) FILTER (WHERE NOT COALESCE(wi.is_watched, FALSE))::BIGINT,
    COUNT(*) FILTER (
      WHERE NOT COALESCE(wi.is_watched, FALSE)
        AND public.is_watchlist_item_ready(
          COALESCE(m.has_1080p_plus, wi.has_1080p_plus),
          COALESCE(NULLIF(m.best_quality, ''), wi.best_quality),
          COALESCE(m.has_atmos, wi.has_atmos),
          COALESCE(m.audio_format, wi.audio_format),
          wu.min_quality,
          wu.min_audio
        )
    )::BIGINT,
    COUNT(*) FILTER (
      WHERE NOT COALESCE(wi.is_watched, FALSE)
        AND NOT public.is_watchlist_item_ready(
          COALESCE(m.has_1080p_plus, wi.has_1080p_plus),
          COALESCE(NULLIF(m.best_quality, ''), wi.best_quality),
          COALESCE(m.has_atmos, wi.has_atmos),
          COALESCE(m.audio_format, wi.audio_format),
          wu.min_quality,
          wu.min_audio
        )
    )::BIGINT
  INTO v_tracked_items, v_watched_items, v_active_items, v_ready_items, v_waiting_items
  FROM public.watchlist_items wi
  LEFT JOIN public.watchlist_users wu ON wu.id = wi.user_id
  LEFT JOIN public.movies m ON m.imdb_id = wi.imdb_id;

  SELECT
    COUNT(DISTINCT COALESCE(user_id::text, NULLIF(metadata->>'ip', ''), NULLIF(metadata->>'source', ''))) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::BIGINT,
    COUNT(DISTINCT COALESCE(user_id::text, NULLIF(metadata->>'ip', ''), NULLIF(metadata->>'source', ''))) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::BIGINT,
    COUNT(DISTINCT COALESCE(user_id::text, NULLIF(metadata->>'ip', ''), NULLIF(metadata->>'source', ''))) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::BIGINT
  INTO v_active_24h, v_active_7d, v_active_30d
  FROM public.analytics_events
  WHERE created_at >= NOW() - INTERVAL '30 days'
    AND (user_id IS NOT NULL OR COALESCE(metadata->>'ip', '') <> '' OR COALESCE(metadata->>'source', '') <> '');

  WITH valid_qr AS (
    SELECT ae.id, ae.created_at
    FROM public.analytics_events ae
    WHERE ae.event_name = 'qr_code_scanned'
      AND COALESCE(ae.metadata->>'source', '') <> 'stremio_configure'
      AND NOT (
        COALESCE(ae.metadata->>'ip', '') = ''
        AND ae.metadata->>'source' = 'stremio_tv_qr'
        AND EXISTS (
          SELECT 1
          FROM public.analytics_events srv
          WHERE srv.event_name = 'qr_code_scanned'
            AND COALESCE(srv.metadata->>'ip', '') <> ''
            AND ABS(EXTRACT(EPOCH FROM (srv.created_at - ae.created_at))) <= 60
        )
      )
  )
  SELECT
    COUNT(*) FILTER (WHERE event_name = 'addon_manifest_copied')::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'addon_install_clicked')::BIGINT,
    (SELECT COUNT(*)::BIGINT FROM valid_qr),
    COUNT(*) FILTER (WHERE event_name = 'curated_list_added')::BIGINT,
    COALESCE(SUM(
      CASE
        WHEN event_name = 'notification_sent' THEN
          CASE
            WHEN jsonb_typeof(metadata->'channels') = 'array' AND jsonb_array_length(metadata->'channels') > 0
              THEN jsonb_array_length(metadata->'channels')
            ELSE 1
          END
        ELSE 0
      END
    ), 0)::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'notification_sent' AND metadata->'channels' @> '["email"]'::jsonb)::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'notification_sent' AND metadata->'channels' @> '["telegram"]'::jsonb)::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'notification_sent' AND metadata->'channels' @> '["discord"]'::jsonb)::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'notification_link_clicked')::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'notification_link_clicked' AND metadata->>'channel' = 'email')::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'notification_link_clicked' AND metadata->>'channel' = 'telegram')::BIGINT,
    COUNT(*) FILTER (WHERE event_name = 'notification_link_clicked' AND metadata->>'channel' = 'discord')::BIGINT
  INTO
    v_manifest_copied,
    v_install_clicked,
    v_qr_scanned,
    v_curated_added,
    v_sent_total,
    v_sent_email,
    v_sent_tg,
    v_sent_discord,
    v_clicked_total,
    v_clicked_email,
    v_clicked_tg,
    v_clicked_discord
  FROM public.analytics_events;

  SELECT
    COUNT(DISTINCT user_id)::BIGINT,
    COUNT(DISTINCT user_id) FILTER (WHERE metadata->>'clientPlatform' = 'tv')::BIGINT,
    COUNT(DISTINCT user_id) FILTER (WHERE metadata->>'tokenVersion' = 'st1')::BIGINT
  INTO v_active_addon_30d, v_tv_users_30d, v_migrated_token_30d
  FROM public.analytics_events
  WHERE event_name = 'addon_catalog_accessed'
    AND created_at >= NOW() - INTERVAL '30 days'
    AND user_id IS NOT NULL;

  SELECT COUNT(DISTINCT leg.user_id)::BIGINT
  INTO v_legacy_token_30d
  FROM public.analytics_events leg
  WHERE leg.event_name = 'addon_catalog_accessed'
    AND leg.metadata->>'tokenVersion' = 'legacy'
    AND leg.created_at >= NOW() - INTERVAL '30 days'
    AND leg.user_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.analytics_events mig
      WHERE mig.event_name = 'addon_catalog_accessed'
        AND mig.user_id = leg.user_id
        AND mig.metadata->>'tokenVersion' = 'st1'
        AND mig.created_at >= NOW() - INTERVAL '30 days'
    );

  SELECT COALESCE(jsonb_agg(jsonb_build_object('eventName', s.event_name, 'count', s.cnt) ORDER BY s.cnt DESC), '[]'::jsonb)
  INTO v_events_breakdown
  FROM (
    SELECT
      ae.event_name,
      CASE
        WHEN ae.event_name = 'qr_code_scanned' THEN v_qr_scanned
        ELSE COUNT(*)::BIGINT
      END AS cnt
    FROM public.analytics_events ae
    WHERE ae.event_name IS NOT NULL AND ae.event_name <> ''
    GROUP BY ae.event_name
  ) s
  WHERE s.cnt > 0;

  SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
  INTO v_recent_events
  FROM (
    SELECT
      event_name AS "eventName",
      created_at AS "createdAt",
      metadata
    FROM public.analytics_events
    ORDER BY created_at DESC
    LIMIT 20
  ) r;

  IF p_time_range = '7d' THEN
    v_day_count := 7;
    v_signup_start := v_today_utc - (v_day_count - 1);
    v_movies_start := v_today_utc - (v_day_count - 1);
  ELSIF p_time_range = '30d' THEN
    v_day_count := 30;
    v_signup_start := v_today_utc - (v_day_count - 1);
    v_movies_start := v_today_utc - (v_day_count - 1);
  ELSE
    SELECT MIN((created_at AT TIME ZONE 'UTC')::DATE)
    INTO v_earliest_user_date
    FROM public.watchlist_users
    WHERE created_at IS NOT NULL AND created_at <= NOW();
    v_day_count := LEAST(90, GREATEST(14, COALESCE(v_today_utc - COALESCE(v_earliest_user_date, v_today_utc) + 1, 14)));
    v_signup_start := v_today_utc - (v_day_count - 1);

    SELECT MIN((created_at AT TIME ZONE 'UTC')::DATE)
    INTO v_earliest_movie_date
    FROM public.analytics_events
    WHERE event_name IN ('movie_added', 'curated_list_added') AND created_at <= NOW();
    v_movies_start := v_today_utc - (LEAST(90, GREATEST(14, COALESCE(v_today_utc - COALESCE(v_earliest_movie_date, v_today_utc) + 1, 14))) - 1);
  END IF;

  SELECT COUNT(*)::BIGINT
  INTO v_users_before
  FROM public.watchlist_users
  WHERE created_at IS NOT NULL AND (created_at AT TIME ZONE 'UTC')::DATE < v_signup_start;

  WITH days AS (
    SELECT generate_series(v_signup_start, v_today_utc, INTERVAL '1 day')::DATE AS d
  ),
  daily AS (
    SELECT
      (created_at AT TIME ZONE 'UTC')::DATE AS d,
      COUNT(*)::BIGINT AS cnt
    FROM public.watchlist_users
    WHERE created_at IS NOT NULL
      AND (created_at AT TIME ZONE 'UTC')::DATE >= v_signup_start
      AND (created_at AT TIME ZONE 'UTC')::DATE <= v_today_utc
    GROUP BY 1
  ),
  series AS (
    SELECT
      TO_CHAR(days.d, 'YYYY-MM-DD') AS date,
      COALESCE(daily.cnt, 0) AS "newUsers",
      (v_users_before + SUM(COALESCE(daily.cnt, 0)) OVER (ORDER BY days.d))::BIGINT AS "cumulativeUsers"
    FROM days
    LEFT JOIN daily ON daily.d = days.d
    ORDER BY days.d
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(series)), '[]'::jsonb)
  INTO v_daily_signups
  FROM series;

  WITH days AS (
    SELECT generate_series(v_movies_start, v_today_utc, INTERVAL '1 day')::DATE AS d
  ),
  ev AS (
    SELECT
      (created_at AT TIME ZONE 'UTC')::DATE AS d,
      SUM(CASE WHEN event_name = 'movie_added' AND LOWER(COALESCE(metadata->>'source', 'manual')) = 'search' THEN 1 ELSE 0 END)::BIGINT AS search,
      SUM(CASE WHEN event_name = 'movie_added' AND LOWER(COALESCE(metadata->>'source', 'manual')) = 'recommendations' THEN 1 ELSE 0 END)::BIGINT AS recommendations,
      SUM(
        CASE
          WHEN event_name = 'curated_list_added' THEN
            CASE
              WHEN metadata ? 'addedMoviesCount' AND (metadata->>'addedMoviesCount') ~ '^-?\d+(\.\d+)?$'
                THEN GREATEST(0, FLOOR((metadata->>'addedMoviesCount')::numeric)::BIGINT)
              WHEN metadata ? 'addedMoviesCount' AND (metadata->>'addedMoviesCount') IS NOT NULL
                THEN 0
              ELSE 1
            END
          WHEN event_name = 'movie_added' AND LOWER(COALESCE(metadata->>'source', 'manual')) = 'curated_list' THEN 1
          ELSE 0
        END
      )::BIGINT AS curated_list,
      SUM(
        CASE
          WHEN event_name = 'movie_added' AND LOWER(COALESCE(metadata->>'source', 'manual')) NOT IN ('search', 'recommendations', 'curated_list') THEN 1
          ELSE 0
        END
      )::BIGINT AS manual
    FROM public.analytics_events
    WHERE event_name IN ('movie_added', 'curated_list_added')
      AND (created_at AT TIME ZONE 'UTC')::DATE >= v_movies_start
      AND (created_at AT TIME ZONE 'UTC')::DATE <= v_today_utc
    GROUP BY 1
  ),
  series AS (
    SELECT
      TO_CHAR(days.d, 'YYYY-MM-DD') AS date,
      (COALESCE(ev.search, 0) + COALESCE(ev.recommendations, 0) + COALESCE(ev.curated_list, 0) + COALESCE(ev.manual, 0))::BIGINT AS total,
      COALESCE(ev.search, 0) AS search,
      COALESCE(ev.recommendations, 0) AS recommendations,
      COALESCE(ev.curated_list, 0) AS curated_list,
      COALESCE(ev.manual, 0) AS manual
    FROM days
    LEFT JOIN ev ON ev.d = days.d
    ORDER BY days.d
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(series)), '[]'::jsonb)
  INTO v_daily_movies
  FROM series;

  SELECT COALESCE(jsonb_agg(to_jsonb(tm)), '[]'::jsonb)
  INTO v_top_movies
  FROM public.get_top_community_movies(10) tm;

  SELECT COALESCE(jsonb_agg(to_jsonb(tum)), '[]'::jsonb)
  INTO v_top_unreleased_movies
  FROM public.get_top_unreleased_movies(10) tum;

  v_poll_results := public.get_poll_results_summary();

  RETURN jsonb_build_object(
    'kpis', jsonb_build_object(
      'totalUsers', v_total_users,
      'activeUsers24h', v_active_24h,
      'activeUsers7d', v_active_7d,
      'activeUsers30d', v_active_30d,
      'totalWatchlistItems', v_active_items,
      'totalTrackedItems', v_tracked_items,
      'readyWatchlistItems', v_ready_items,
      'waitingWatchlistItems', v_waiting_items,
      'watchedWatchlistItems', v_watched_items,
      'avgMoviesPerUser', CASE WHEN v_total_users > 0 THEN ROUND((v_active_items::numeric / v_total_users::numeric), 1) ELSE 0 END,
      'totalCustomLists', v_total_lists
    ),
    'serviceAdoption', jsonb_build_object(
      'addon', jsonb_build_object(
        'manifestCopiedCount', v_manifest_copied,
        'installClickedCount', v_install_clicked,
        'qrScannedCount', v_qr_scanned,
        'activeAddonUsers30d', v_active_addon_30d,
        'tvUsers30d', v_tv_users_30d,
        'migratedTokenUsers30d', v_migrated_token_30d,
        'legacyTokenUsers30d', v_legacy_token_30d
      ),
      'watchedSync', jsonb_build_object(
        'trackWatchlistUsers', v_track_users,
        'trackWatchlistPercent', CASE WHEN v_total_users > 0 THEN ROUND((v_track_users::numeric * 100.0) / v_total_users) ELSE 0 END,
        'autoSyncUsers', v_auto_sync_users,
        'autoSyncPercent', CASE WHEN v_total_users > 0 THEN ROUND((v_auto_sync_users::numeric * 100.0) / v_total_users) ELSE 0 END,
        'syncPreviouslyWatchedUsers', v_sync_prev_users,
        'syncPreviouslyWatchedPercent', CASE WHEN v_total_users > 0 THEN ROUND((v_sync_prev_users::numeric * 100.0) / v_total_users) ELSE 0 END
      ),
      'quality', jsonb_build_object(
        'quality1080pUsers', v_q1080p_users,
        'quality4kUsers', v_q4k_users,
        'quality1080pPercent', CASE WHEN v_total_users > 0 THEN ROUND((v_q1080p_users::numeric * 100.0) / v_total_users) ELSE 0 END,
        'quality4kPercent', CASE WHEN v_total_users > 0 THEN ROUND((v_q4k_users::numeric * 100.0) / v_total_users) ELSE 0 END
      ),
      'customLists', jsonb_build_object(
        'usersWithCustomLists', v_users_with_lists,
        'curatedListAddedEvents', v_curated_added
      ),
      'notifications', jsonb_build_object(
        'enabledUsers', v_notif_enabled,
        'enabledPercent', CASE WHEN v_total_users > 0 THEN ROUND((v_notif_enabled::numeric * 100.0) / v_total_users) ELSE 0 END,
        'emailUsers', v_notif_email,
        'telegramUsers', v_notif_tg,
        'discordUsers', v_notif_discord,
        'sentTotal', v_sent_total,
        'sentEmail', v_sent_email,
        'sentTelegram', v_sent_tg,
        'sentDiscord', v_sent_discord,
        'clickedTotal', v_clicked_total,
        'clickedEmail', v_clicked_email,
        'clickedTelegram', v_clicked_tg,
        'clickedDiscord', v_clicked_discord
      )
    ),
    'topMovies', v_top_movies,
    'topUnreleasedMovies', v_top_unreleased_movies,
    'pollResults', v_poll_results,
    'eventsBreakdown', v_events_breakdown,
    'recentEvents', v_recent_events,
    'dailySignups', v_daily_signups,
    'dailyMoviesAdded', v_daily_movies,
    'generatedAt', NOW()
  );
END;
$$;

-- 8. STRICT ROW LEVEL SECURITY (RLS) & PRIVILEGES — SERVER-ONLY (service_role)
REVOKE ALL ON TABLE public.watchlist_users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.watchlist_items FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.watchlist_custom_lists FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.analytics_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.poll_votes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.popular_releases FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.movies FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.cron_sync_state FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.watchlist_users TO service_role;
GRANT ALL ON TABLE public.watchlist_items TO service_role;
GRANT ALL ON TABLE public.watchlist_custom_lists TO service_role;
GRANT ALL ON TABLE public.analytics_events TO service_role;
GRANT ALL ON TABLE public.poll_votes TO service_role;
GRANT ALL ON TABLE public.popular_releases TO service_role;
GRANT ALL ON TABLE public.movies TO service_role;
GRANT ALL ON TABLE public.cron_sync_state TO service_role;

ALTER TABLE public.watchlist_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist_custom_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.popular_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cron_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "watchlist_users_all" ON public.watchlist_users;
DROP POLICY IF EXISTS "watchlist_items_all" ON public.watchlist_items;
DROP POLICY IF EXISTS "poll_votes_all" ON public.poll_votes;
DROP POLICY IF EXISTS "watchlist_custom_lists_all" ON public.watchlist_custom_lists;
DROP POLICY IF EXISTS "analytics_events_all" ON public.analytics_events;
DROP POLICY IF EXISTS "popular_releases_all" ON public.popular_releases;
DROP POLICY IF EXISTS "movies_all" ON public.movies;
DROP POLICY IF EXISTS "cron_sync_state_all" ON public.cron_sync_state;

REVOKE ALL ON FUNCTION public.is_watchlist_item_ready(BOOLEAN, TEXT, BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_movie_row_exists() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_cached_movies(TEXT[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bulk_upsert_movies(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bulk_mark_items_notified(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_top_community_movies(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_top_unreleased_movies(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_cron_pending_batch(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_poll_results_summary() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_analytics_summary() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_admin_analytics_snapshot(TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_watchlist_item_ready(BOOLEAN, TEXT, BOOLEAN, TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.ensure_movie_row_exists() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_cached_movies(TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.bulk_upsert_movies(JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.bulk_mark_items_notified(JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_top_community_movies(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_top_unreleased_movies(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_cron_pending_batch(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_poll_results_summary() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_analytics_summary() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_analytics_snapshot(TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
