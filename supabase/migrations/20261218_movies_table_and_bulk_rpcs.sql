-- ============================================================================
-- MIGRATION: CANONICAL MOVIES TABLE, BULK QUALITY RPCS & SMART CRON COOLDOWNS
-- ============================================================================

-- 1. CANONICAL MOVIES TABLE (1 ROW PER IMDB_ID)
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

-- 2. LIGHTWEIGHT SERVERLESS CRON SYNC STATE TABLE
CREATE TABLE IF NOT EXISTS public.cron_sync_state (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. IDEMPOTENT BACKFILL FROM EXISTING WATCHLIST_ITEMS & POPULAR_RELEASES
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

-- 4. ZERO-DOWNTIME TRIGGER & FOREIGN KEYS FOR POSTGREST EMBEDDED JOINS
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

-- 5. BULK & SHARED CACHE RPC FUNCTIONS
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

-- 6. UPDATED RPCS READING CANONICAL QUALITY FROM PUBLIC.MOVIES + SMART COOLDOWNS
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
  item_row_id TEXT,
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
    -- Smart Cooldown 1: Movies releasing > 14 days in the future only recheck every 72h
    AND NOT (
      ji.release_date IS NOT NULL
      AND ji.release_date ~ '^\d{4}-\d{2}-\d{2}'
      AND SUBSTRING(ji.release_date FROM 1 FOR 10)::DATE > ((NOW() AT TIME ZONE 'UTC')::DATE + 14)
      AND ji.last_checked IS NOT NULL
      AND ji.last_checked > NOW() - INTERVAL '72 hours'
    )
    -- Smart Cooldown 2: Older catalog titles (> 1 year) already at 1080p+ waiting for 4K/Atmos recheck every 24h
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

-- 7. STRICT RLS & SERVICE_ROLE LOCKDOWN
REVOKE ALL ON TABLE public.movies FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.cron_sync_state FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.movies TO service_role;
GRANT ALL ON TABLE public.cron_sync_state TO service_role;

ALTER TABLE public.movies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cron_sync_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "movies_all" ON public.movies;
DROP POLICY IF EXISTS "cron_sync_state_all" ON public.cron_sync_state;

REVOKE ALL ON FUNCTION public.ensure_movie_row_exists() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_cached_movies(TEXT[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bulk_upsert_movies(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bulk_mark_items_notified(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_top_community_movies(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_cron_pending_batch(INTEGER) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.ensure_movie_row_exists() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_cached_movies(TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.bulk_upsert_movies(JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.bulk_mark_items_notified(JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_top_community_movies(INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_cron_pending_batch(INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
