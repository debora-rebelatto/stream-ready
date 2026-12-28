---
name: stremio-addon-and-security
description: Stremio Addon protocol specifics (manifest, catalogs, guide cards) and security/database invariants for Stream Ready. Use when editing addon endpoints, authentication, Supabase access, encryption, admin routes, or cloud-sync logic.
---

# Stremio Addon Protocol & Security Invariants

## Stremio Addon Protocol Specifics

- **Manifest (`manifest.json`):**
  - Uses `idPrefixes: ['tt', 'guide_']`.
  - Sets `behaviorHints.configurationRequired: !userId`. When an unauthenticated user accesses the public addon, Stremio displays a **Configure** button routing them to the web dashboard instead of installing blindly.
- **Catalogs (`handleCatalog`):**
  - If a user opens Stremio without configuring their account, or if their watchlist is empty, return an informative guide card (`guide_configure` or `guide_empty_watchlist`) directing them to add movies on the website.
- **Website-Only Mutations:**
  - The Stremio player interface cannot directly write to third-party databases; all movie additions and watchlist searches occur on the web dashboard.

## Security & Database Invariants

Reference: `docs/SECURITY_AND_DATABASE.md` (enforced via `tests/architecture.test.ts`).

- **Database & Key Hygiene:** Server code must use `SUPABASE_SERVICE_ROLE_KEY` (`anon` / `sb_publishable_` keys are rejected in `lib/db/supabaseClient.js`) and never call full-table `ensureLoaded()` when Supabase is configured.
- **Session & Token Boundaries:** Browser code under `src/` must never persist `stremioAuthKey` in `localStorage` or send `x-stremio-auth` headers. Authentication uses `HttpOnly` signed JWT cookies (`sw_session`) and Stremio addon URLs use opaque HMAC tokens (`st1.<uid>.<sig>`).
- **Encryption at Rest:** Load `ENCRYPTION_KEY` (and `LEGACY_ENCRYPTION_KEY` during rotation) exclusively from environment variables; never hardcode or commit `.env*` secrets.
- **Admin Fail-Closed Access:** Admin analytics endpoints require both `user.isAdmin` and step-up verification (`ADMIN_SECRET_KEY` and/or RFC 6238 `ADMIN_TOTP_SECRET` via `sw_admin` cookie).
- **Cloud-Sync Safety:** Never trigger remote `saveAccountWatchlist` from `localhost` origins or degraded local fallback states (`syncAddonUrlWithAccount`).
