-- ============================================================================
-- MIGRATION: ADMIN ANALYTICS TOP TRACKED UNRELEASED MOVIES RANKING RPC
-- ============================================================================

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
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 10), 1), 20);
BEGIN
  IF to_regclass('public.movies') IS NOT NULL THEN
    RETURN QUERY EXECUTE $q$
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
      LIMIT $1
    $q$ USING v_limit;
  ELSE
    RETURN QUERY
      WITH aggregated AS (
        SELECT
          wi.imdb_id AS id,
          COUNT(DISTINCT wi.user_id)::BIGINT AS user_count,
          BOOL_OR(COALESCE(wi.has_1080p_plus, FALSE)) AS has_ready,
          MAX(COALESCE(wi.stream_count, 0)) AS max_streams,
          MAX(NULLIF(wi.name, '')) AS fallback_name,
          MAX(NULLIF(wi.year, '')) AS year,
          MAX(NULLIF(wi.release_date, '')) AS release_date,
          MAX(NULLIF(wi.poster, '')) AS poster,
          COALESCE(
            MAX(NULLIF(NULLIF(wi.best_quality, 'Pending'), 'Watched')),
            'Pending'
          ) AS best_quality
        FROM public.watchlist_items wi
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
      LIMIT v_limit;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_top_unreleased_movies(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_top_unreleased_movies(INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
