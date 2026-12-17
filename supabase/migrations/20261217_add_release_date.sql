-- ============================================================================
-- MIGRATION: ADD release_date COLUMN TO watchlist_items
-- ============================================================================
ALTER TABLE public.watchlist_items
  ADD COLUMN IF NOT EXISTS release_date TEXT;
