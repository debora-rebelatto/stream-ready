# AGENTS.md — Stream Ready (Stremio Watchlist)

Full-stack Stremio addon + React/Vite dashboard tracking HD/4K digital movie releases (Torrentio & Cinemeta).
Prod: `https://stremiowatchlist.vercel.app/` | Manifest: `/manifest.json`

## Architecture & Layout

Dependencies point inward: `views/components` → `controllers` → `services` → `models/utils`.

- `src/models/` — Pure TS domain types (zero UI/HTTP deps)
- `src/services/` — API & external gateways (UI never calls `fetch` or `api.ts` directly)
- `src/controllers/` — React hook controllers (`use*Controller.ts`)
- `src/views/` & `src/components/` — Presentational screens & minimal UI widgets (<200 lines)
- `src/utils/` — Pure helpers, adapters, HTTP client
- `server/` — Express `controllers/`, `services/`, `repositories/`, `models/`, `utils/` (`server.js` <150 lines)
- `lib/` — Compiled CommonJS server & DB bridge | `tests/` — Jest + SWC suites (`tests/architecture.test.ts`)

## Verification Commands

- `npm run dev` — Run backend + Vite frontend (`dev:server`, `dev:client` individually)
- `npm run verify` — **Mandatory gate** (`typecheck` + `lint` + `test` + `build`)
- `npm run typecheck` | `npm run lint` | `npm test` | `npm run build`

## Local Skills (`.agents/skills/`)

- `clean-architecture` — Layer boundaries, component size limits, Lauren Tan constraint engineering, Jest mocking
- `stremio-addon-and-security` — Stremio protocol (`manifest.json`, `handleCatalog`), Supabase/JWT/admin/cloud-sync invariants

## Non-Negotiable Rules

1. **English Only:** All code, UI copy, Stremio catalog text, comments, docs, and commits must be in English.
2. **Proof of Innocence:** Never claim completion without running `npm run verify` and reporting its output.
3. **Mistakes Become Static Checks:** Enforce recurring boundaries in `eslint.config.mjs` or `tests/architecture.test.ts`, not prose.
4. **Timer Cleanup:** Wrap `setTimeout`/`setInterval`/`AbortController` in `try ... finally` and clear handles so Jest never hangs.
5. **Security Invariants:** Server uses `SUPABASE_SERVICE_ROLE_KEY` (never `anon`); never store `stremioAuthKey` in `localStorage` or send `x-stremio-auth`; never hardcode `.env*` secrets; never sync remote watchlist from `localhost` or degraded fallback states. See `docs/SECURITY_AND_DATABASE.md`.
6. **Visual Verification (UI changes):** Inspect rendered UI in browser/DevTools with zero console errors before finishing.
