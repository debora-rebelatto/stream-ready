# Security Architecture & Supabase Hardening Reference

This document records the security architecture, database query/RLS hardening, authentication flow, and operational runbooks for **Stremio Watchlist (Good Quality Tracker)**.

---

## 1. Threat Model & Core Guarantees

| Layer | Before | Current Guarantee |
| --- | --- | --- |
| **Supabase Direct Access (PostgREST)** | Wide-open RLS policies allowed `anon` and `authenticated` roles to read/write all 5 tables. | `REVOKE ALL ... FROM PUBLIC, anon, authenticated`; RLS enabled with zero `anon`/`authenticated` policies; only `service_role` can read or execute RPCs. |
| **Database Query Pattern** | Unfiltered full-table `ensureLoaded()` scans across `watchlist_users`, `watchlist_items`, and `watchlist_custom_lists`. | Targeted SQL `WHERE` filtering per user (`userRefresh.js`), partial/composite indexes, and `SECURITY DEFINER` RPCs; `ensureLoaded()` throws if invoked when Supabase is configured. |
| **Browser Session Storage** | Raw `stremioAuthKey` saved in `localStorage` and sent in `x-stremio-auth` headers. | `HttpOnly; SameSite=Lax; Secure` HS256 JWT cookie (`sw_session`, 30d TTL); `authKey` stays encrypted server-side and is never returned to browser JS. |
| **Stremio Addon URLs** | Raw `authKey` (base64/deflate `z_...`) embedded inside Stremio `manifestUrl`. | Opaque HMAC-SHA256 signed token `st1.<base64url(userId)>.<hmac16>` with a time-limited 14-day compatibility window for legacy `z_...` addon URLs (cutoff `2026-12-24T23:59:59Z`). |
| **Admin Access (`/admin` & Stats)** | Relied solely on `isAdmin` flag on user record. | Fail-closed dual-factor step-up (`ADMIN_SECRET_KEY` passphrase and/or 6-digit RFC 6238 `ADMIN_TOTP_SECRET`), `sw_admin` `HttpOnly` cookie (4h TTL), and sliding-window rate limiting. |
| **Sensitive Columns at Rest** | Encrypted using `ENCRYPTION_KEY \|\| SUPABASE_KEY`. | AES-256-GCM via `ENCRYPTION_KEY` with ordered fallback candidates (`LEGACY_ENCRYPTION_KEY`, `SUPABASE_KEY`, `SUPABASE_ANON_KEY`) for zero-downtime key rotation. |

---

## 2. Database Security & SQL-Filtered Access (`Supabase`)

### 2.1 Strict `service_role` Enforcement
- `lib/db/supabaseClient.js` inspects keys via `getSupabaseKeyRole()` and `isAnonOrPublishableKey()`.
- Server code reads `SUPABASE_SERVICE_ROLE_KEY` first and **refuses** any JWT with `role=anon` or `role=publishable` (`sb_publishable_...`), treating the connection as unconfigured rather than risking a leaked anon read/write.
- `tests/architecture.test.ts` statically forbids `SUPABASE_ANON_KEY` fallbacks in `lib/db/supabaseClient.js` and forbids calling `ensureLoaded()` in `server.js` or `server/services/`.

### 2.2 Schema, Indexes, and `SECURITY DEFINER` RPCs
Defined in [supabase_schema.sql](../supabase_schema.sql) and [supabase/migrations/20261210_rls_and_sql_filtering.sql](../supabase/migrations/20261210_rls_and_sql_filtering.sql):
- **Partial & composite indexes:** `idx_watchlist_users_autosync`, `idx_watchlist_items_imdb_id`, `idx_watchlist_items_cron_pending`.
- **SQL RPCs (`REVOKE ALL` from `PUBLIC, anon, authenticated`; `GRANT EXECUTE` to `service_role` only):**
  - `is_watchlist_item_ready(...)`
  - `get_top_community_movies(p_limit)`
  - `get_cron_pending_batch(p_batch_limit)`
  - `get_poll_results_summary()`
  - `get_analytics_summary()`
  - `get_admin_analytics_snapshot(p_time_range)` (includes 30-day `addonUsage` breakdown: `activeAddonUsers30d`, `tvUsers30d`, `migratedTokenUsers30d`, `legacyTokenUsers30d`)

### 2.3 Identity Spoofing Prevention
- `lib/db/userStore.js` (`resolveUser`) resolves accounts only by verifying a Stremio `authKey` against cache or `getUserInfoFn`; passing a raw email or UUID directly returns `null`.
- All `/api/*` request identity resolution happens strictly inside `server/utils/requestContext.js` (`getRequestUser`), reading only the signed `sw_session` cookie (never `x-stremio-auth` headers).

---

## 3. Session Cookies, CORS & CSRF Protection

- **Session helper:** `server/services/sessionService.ts` (compiled to `lib/session.js` by `scripts/build-server.js`).
  - `sw_session` cookie: HS256 JWT containing `{ sub: userId, type: 'session' }`, 30-day `Max-Age`, `Path=/`, `HttpOnly`, `SameSite=Lax`, and `Secure` whenever `req.secure`, `req.protocol === 'https'`, or `x-forwarded-proto=https`.
  - `/api/auth/login` (`server/controllers/authController.js`) verifies credentials with Stremio, resolves the user in Supabase, sets `sw_session`, clears any stale `sw_admin` cookie, and returns user metadata **without** `authKey`.
  - `/api/auth/me` (`server/services/authOperationService.js`) omits `authKey` from the JSON response.
  - `/api/auth/logout` and `DELETE /api/auth/account` clear both `sw_session` and `sw_admin` cookies.
- **Browser client (`src/utils/httpClient.ts`, `src/services/authService.ts`, `src/stores/authStore.ts`):**
  - Every API request passes `credentials: 'include'`.
  - `clearAuth()` actively purges any leftover legacy `stremioAuthKey` / `stremioEmail` entries in `localStorage`.
  - Static architecture tests in `tests/architecture.test.ts` assert that no file under `src/` reads/stores `stremioAuthKey` or sends `x-stremio-auth`.
- **Route-aware CORS & CSRF (`server.js`):**
  - `app.set('trust proxy', 1)` ensures accurate HTTPS and client IP detection behind Vercel/Render proxies.
  - Public Stremio addon and QR endpoints (`/manifest.json`, `/catalog/`, `/meta/`, `/api/qr*`, `/r/qr*`, `/health`) allow `origin: '*'` (`GET`/`HEAD`/`OPTIONS`).
  - `/api/*` endpoints allow `credentials: true` only for same-host, `APP_URL`, or non-production `localhost`/`127.0.0.1` origins, and state-changing `/api/*` mutations (excluding `/webhooks/`) validate `Origin`/`Referer`.

---

## 4. Stremio Addon Tokens (`st1.`), 14-Day Legacy Cutoff & Smart TV Migration

- **Opaque HMAC token (`server/services/userDataService.ts` -> `lib/userData.js`):**
  - `createAddonToken(userId)` emits `st1.<base64url(userId)>.<hmac16>` signed with `ADDON_TOKEN_SECRET || SESSION_SECRET || ENCRYPTION_KEY || ...`.
  - `verifyAddonToken(token)` performs constant-time HMAC verification via `crypto.timingSafeEqual` and never embeds or logs `authKey`.
- **14-day legacy `z_...` migration window (`DEFAULT_LEGACY_ADDON_CUTOFF_ISO = '2026-12-24T23:59:59Z'`):**
  - During the transition window (`ALLOW_LEGACY_ADDON_TOKENS=true` and `Date.now() <= Date.parse(LEGACY_ADDON_TOKENS_CUTOFF_AT)`), `z_...` URLs continue working **only** on Stremio addon routes (`/manifest.json`, `/catalog/...`, `/meta/...`), never on `/api/*`.
  - Active web logins, watchlist edits, and settings updates automatically call `syncAddonUrlWithAccount` to upgrade the user's cloud Stremio addon URL to `st1.`.
  - **Localhost cloud-sync guard (`server/utils/requestContext.js`):** `syncAddonUrlWithAccount` skips `localhost` / `127.0.0.1` origins and degraded Supabase configurations (`SUPABASE_URL` set while `!isSupabaseConfigured()`), preventing local development from overwriting production Stremio cloud backups.
  - Once the cutoff passes (or `ALLOW_LEGACY_ADDON_TOKENS=false` is set), legacy `z_...` TV URLs return the Stremio configure guide prompting re-login/re-install.
- **TV & migration telemetry (`server/services/addonOperationService.js`):**
  - `recordAddonCatalogUsage` logs throttled (`6h` per `userId:tokenVersion:platform`) `addon_catalog_accessed` events classifying `clientPlatform` (`tv`, `desktop`, `web`, `unknown`) and `tokenVersion` (`st1`, `legacy`), surfaced in `ServiceAdoptionCard.tsx`.

---

## 5. Admin Step-Up Verification & Key Rotation

- **Admin visibility (`lib/db/memoryStore.js`, `src/views/UserDashboardView.tsx`):**
  - Admin UI cards and routes (`/admin`, `/design-system`) render only when server-verified `user?.isAdmin` is `true` (`watchlist_users.is_admin = TRUE` or email listed in `ADMIN_EMAIL` / `ADMIN_EMAILS`).
  - On `/`, `useDashboardController` checks `GET /api/admin/status` first and shows a lazy **Unlock Admin Analytics** card until step-up is verified rather than triggering failing analytics calls on load.
- **Step-up enforcement (`server/controllers/adminController.js`, `server/services/systemOperationService.js`):**
  - Routes: `GET /api/admin/status`, `POST /api/admin/verify`, `POST /api/admin/lock`, `GET /api/admin/analytics`, and `GET /api/events/stats`.
  - Supports `ADMIN_SECRET_KEY` (timing-safe passphrase) and/or `ADMIN_TOTP_SECRET` (Base32 RFC 6238 6-digit TOTP with `±1` 30s step window).
  - Fails closed (`403` / `503`) if neither secret is configured.
  - `/api/admin/verify` is rate-limited via `server/utils/rateLimiter.js` (5 failed attempts / 15 min window per user+IP, returning `429` with `Retry-After`) and issues a 4-hour `sw_admin` `HttpOnly` cookie on success.
- **Encryption key rotation (`server/services/cryptoService.ts` -> `lib/crypto.js`):**
  - New ciphertexts always use `keys[0]` (`ENCRYPTION_KEY`).
  - Decryption tests all unique candidates in order: `ENCRYPTION_KEY`, `LEGACY_ENCRYPTION_KEY`, `SUPABASE_KEY`, `SUPABASE_ANON_KEY`, plus the dev fallback seed.
  - Keep existing production `ENCRYPTION_KEY` untouched (and place any older `SUPABASE_KEY` in `LEGACY_ENCRYPTION_KEY` if rotating keys).

---

## 6. Deployment & Verification Runbooks

### Required Environment Variables (`.env.example`)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (`service_role` JWT or `sb_secret_...`; never `anon`)
- `ENCRYPTION_KEY` (existing production value) & optional `LEGACY_ENCRYPTION_KEY` (previous `SUPABASE_KEY` if rotating)
- `SESSION_SECRET` (32+ random characters for `sw_session` & `sw_admin` JWTs)
- `ADDON_TOKEN_SECRET` (optional separate HMAC secret for `st1.` addon tokens; defaults to `SESSION_SECRET`)
- `ADMIN_SECRET_KEY` and/or `ADMIN_TOTP_SECRET`
- `ALLOW_LEGACY_ADDON_TOKENS=true` & `LEGACY_ADDON_TOKENS_CUTOFF_AT=2026-12-24T23:59:59Z`

### Zero-Downtime Migration Order
1. Configure all new environment variables on Vercel / Render (and local `.env`).
2. Run **PART A** of [supabase/migrations/20261210_rls_and_sql_filtering.sql](../supabase/migrations/20261210_rls_and_sql_filtering.sql) in the Supabase SQL Editor (additive columns, indexes, and RPCs).
3. Build (`npm run verify`) and deploy the updated application.
4. Verify live `/health` (`supabase: true`), login cookie (`sw_session`), watchlist load, and `/admin` unlock.
5. Run **PART B** of `20261210_rls_and_sql_filtering.sql` to revoke all `anon` and `authenticated` table privileges and drop permissive RLS policies.

### Post-Deploy Security Verification Checks
- **Supabase direct access:** With the public `sb_publishable_` / `anon` key, `GET /rest/v1/<table_name>?select=*` and `POST /rest/v1/rpc/<rpc_name>` must return HTTP `401` with Postgres code `42501` (`permission denied`).
- **Session cookies:** In browser DevTools after signing in, `sw_session` is `HttpOnly`, `Secure`, `SameSite=Lax`; `localStorage.stremioAuthKey` is absent; `/api/auth/me` does not contain `authKey`; `x-stremio-auth` headers on `/api/items` return empty/unauthenticated state.
- **Automated suite:** `npm run verify` runs `typecheck:client`, `typecheck:server`, `eslint .`, `jest --forceExit`, and `npm run build` (including static and runtime security invariants in [tests/architecture.test.ts](../tests/architecture.test.ts)).
