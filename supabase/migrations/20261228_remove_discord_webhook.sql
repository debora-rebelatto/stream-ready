-- Remove Discord webhook notification columns from watchlist_users.
ALTER TABLE public.watchlist_users
  DROP COLUMN IF EXISTS discord_webhook_url,
  DROP COLUMN IF EXISTS discord_notifications_enabled;
