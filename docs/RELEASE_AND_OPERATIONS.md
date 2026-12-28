# Release, Testing, Benchmarking & Operations Guide

This document describes the performance benchmarking, production-faithful local runtime, testing layers, and Blue-Green / Canary release & rollback workflows for **Stremio Watchlist (Good Quality Tracker)**.

---

## 1. Performance Benchmark (`npm run bench` / `npm run bench:ci`)

The benchmark harness ([scripts/benchmark.js](../scripts/benchmark.js)) measures throughput (RPS), latency percentiles (`p50`, `p95`, `p99`), error rate, process memory footprint, and core CPU micro-benchmarks (`qualityChecker.parseStreams`, `stremioAddon.getManifest`).

```bash
# Self-hosted local Express benchmark
npm run bench

# Enforce CI latency & 0% error-rate budgets (exits non-zero on violation)
npm run bench:ci

# Benchmark a live preview, staged Green, Canary, or production URL
node scripts/benchmark.js --url https://stremiowatchlist.vercel.app --requests 100 --concurrency 10 --ci
```

---

## 2. Production-Faithful Local Environment

Run the exact production Express server (`NODE_ENV=production`) serving the compiled Vite `dist/` bundle with production cache headers, CORS/CSRF policies, and release metadata:

```bash
# Direct Node.js production-faithful local server
npm run start:prod-local

# Enforce all required production environment variables before boot
node scripts/local-prod.js --strict-env

# Containerized production parity (Node 22 Alpine + built-in healthcheck)
docker compose up --build

# Vercel Serverless local parity
npm run dev:vercel
```

---

## 3. Automated Testing Layers

- **Full Verification Harness:** `npm run verify` (Typecheck + ESLint architecture rules + all Jest suites + Server & Client production build).
- **HTTP Integration Suite:** `npm run test:integration` — Boots the real Express server on an ephemeral port and validates `/health`, Blue-Green/Canary headers, sticky `sw_canary` cookies, CORS/CSRF rejection, Stremio addon protocol, `HttpOnly` session cookies, Watchlist CRUD, backup export, and custom lists.
- **Regression Suite:** `npm run test:regression` — Guards historical defects (`REG-001` through `REG-006`), including calendar date-rot in `tmdbService`, CAM/TS false positives, year-mismatch filtering, canary cohort clamping, and HMAC addon token tampering.

---

## 4. Easy Deploy & Instant Rollback (Vercel)

All release operations are wrapped in [scripts/release.js](../scripts/release.js) and automated via [.github/workflows/release.yml](../.github/workflows/release.yml):

```bash
# Preview deployment (runs verify first)
npm run deploy:preview

# Blue-Green Step 1: Stage Green production build without shifting live traffic + run smoke checks
npm run deploy:stage

# Blue-Green Step 2: Run smoke checks & atomically promote Green to live production (zero rebuild)
npm run deploy:promote -- <staged-green-url>

# Instant Rollback to previous Blue deployment (zero rebuild)
npm run deploy:rollback -- <previous-blue-url>

# Inspect deployments and rollback status
npm run deploy:status

# Standalone post-deploy smoke test
npm run smoke -- https://stremiowatchlist.vercel.app
```

> [!NOTE]
> Running `vercel rollback` pauses automatic domain assignment for new pushes until you run `vercel promote` again.

---

## 5. Blue-Green & Canary Traffic Distribution

### Application-Level Release Metadata & Canary Cohorting
- Every HTTP response includes `X-Release-Slot` (`blue` | `green` | `canary`), `X-Release-Version`, and `X-Canary-Cohort` (`stable` | `canary`).
- `GET /health` exposes `{ status: "ok", release: { slot, version, canaryPercent, environment } }`.
- Set `CANARY_PERCENT=10` (0–100) to deterministically assign 10% of visitors to the `canary` cohort with a sticky `sw_canary` cookie. QA can force a cohort via `X-Canary-Override: canary` or `stable`.

### Local / VPS Container Blue-Green & Canary Stack
Boot two isolated slots (`app-blue` and `app-green`) behind an Nginx weighted router:

```bash
docker compose -f docker-compose.bluegreen.yml up --build -d

# Probe individual slots directly before shifting traffic
curl http://localhost:8080/_slots/blue/health
curl http://localhost:8080/_slots/green/health

# Shift to 90% Blue / 10% Green (Canary)
node scripts/release.js nginx-weight --blue 90 --green 10
docker compose -f docker-compose.bluegreen.yml exec router nginx -s reload

# Cut over 100% to Green (Blue-Green promotion)
node scripts/release.js nginx-weight --blue 0 --green 100
docker compose -f docker-compose.bluegreen.yml exec router nginx -s reload

# Instant rollback to 100% Blue
node scripts/release.js nginx-weight --blue 100 --green 0
docker compose -f docker-compose.bluegreen.yml exec router nginx -s reload
```
