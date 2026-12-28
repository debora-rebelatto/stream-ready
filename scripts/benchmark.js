#!/usr/bin/env node
/**
 * Performance Benchmark Harness (HTTP + Core Domain Micro-benchmarks)
 *
 * Usage:
 *   node scripts/benchmark.js                         # Self-hosted local Express benchmark
 *   node scripts/benchmark.js --ci                    # Enforce latency & error-rate budgets
 *   node scripts/benchmark.js --url https://host      # Benchmark a live/staged/canary URL
 *   node scripts/benchmark.js --requests 200 --concurrency 20 --json
 */

const http = require('http');
const https = require('https');
const { performance } = require('perf_hooks');
const path = require('path');

function parseArgs(argv) {
  const args = {
    url: process.env.BENCH_BASE_URL || '',
    requests: Number(process.env.BENCH_REQUESTS || 120),
    concurrency: Number(process.env.BENCH_CONCURRENCY || 12),
    warmup: Number(process.env.BENCH_WARMUP || 10),
    p95BudgetMs: Number(process.env.BENCH_P95_BUDGET_MS || 200),
    ci: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--ci' || token === '--assert') args.ci = true;
    else if (token === '--json') args.json = true;
    else if (token === '--url' && argv[i + 1]) args.url = argv[++i];
    else if (token === '--requests' && argv[i + 1]) args.requests = Math.max(10, Number(argv[++i]));
    else if (token === '--concurrency' && argv[i + 1])
      args.concurrency = Math.max(1, Number(argv[++i]));
    else if (token === '--warmup' && argv[i + 1]) args.warmup = Math.max(0, Number(argv[++i]));
    else if (token === '--p95-budget' && argv[i + 1])
      args.p95BudgetMs = Math.max(10, Number(argv[++i]));
  }

  return args;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function round(n, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function sendHttpRequest(targetUrl, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const start = performance.now();
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === 'https:' ? https : http;

    const req = client.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers: {
          'User-Agent': 'stream-ready-benchmark/1.0',
          Accept: 'application/json',
        },
        timeout: timeoutMs,
      },
      (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 400,
            statusCode: res.statusCode,
            durationMs: performance.now() - start,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });

    req.on('error', () => {
      resolve({
        ok: false,
        statusCode: 0,
        durationMs: performance.now() - start,
      });
    });

    req.end();
  });
}

async function benchmarkEndpoint(baseUrl, route, { requests, concurrency, warmup }) {
  const fullUrl = `${baseUrl.replace(/\/$/, '')}${route}`;

  for (let i = 0; i < warmup; i++) {
    await sendHttpRequest(fullUrl);
  }

  const latencies = [];
  let okCount = 0;
  let errorCount = 0;
  let nextIndex = 0;

  const startedAt = performance.now();

  async function worker() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= requests) return;
      const result = await sendHttpRequest(fullUrl);
      latencies.push(result.durationMs);
      if (result.ok) okCount++;
      else errorCount++;
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, requests) }, () => worker());
  await Promise.all(workers);

  const totalTimeMs = Math.max(1, performance.now() - startedAt);
  latencies.sort((a, b) => a - b);
  const avgMs = latencies.reduce((sum, v) => sum + v, 0) / Math.max(1, latencies.length);

  return {
    route,
    requests,
    concurrency,
    okCount,
    errorCount,
    errorRatePct: round((errorCount / requests) * 100, 2),
    rps: round((requests / totalTimeMs) * 1000, 1),
    minMs: round(latencies[0] || 0),
    avgMs: round(avgMs),
    p50Ms: round(percentile(latencies, 50)),
    p95Ms: round(percentile(latencies, 95)),
    p99Ms: round(percentile(latencies, 99)),
    maxMs: round(latencies[latencies.length - 1] || 0),
  };
}

function runCoreMicroBenchmarks() {
  const qualityChecker = require(path.join(__dirname, '..', 'lib', 'qualityChecker'));
  const stremioAddon = require(path.join(__dirname, '..', 'lib', 'stremioAddon'));

  const sampleStreams = [
    { name: 'Torrentio\n4k', title: 'Movie.2025.2160p.WEB-DL.DDP5.1.Atmos.H.265\n👤 320 💾 18.4 GB' },
    { name: 'Torrentio\n1080p', title: 'Movie.2025.1080p.BluRay.x264.DTS-HD.MA.5.1\n👤 145 💾 12.1 GB' },
    { name: 'Torrentio\n720p', title: 'Movie.2025.720p.WEBRip.x264\n👤 40 💾 1.8 GB' },
    { name: 'Torrentio\nCAM', title: 'Movie.2025.1080p.HDCAM.x264\n👤 88 💾 2.1 GB' },
    { name: 'Torrentio\nTS', title: 'Movie.2025.HDTS.Line.Audio\n👤 12 💾 1.4 GB' },
  ];

  const iterations = 2000;
  const startAnalyze = performance.now();
  for (let i = 0; i < iterations; i++) {
    qualityChecker.parseStreams(sampleStreams, 'Movie', 2025);
  }
  const analyzeTotalMs = performance.now() - startAnalyze;

  const startManifest = performance.now();
  for (let i = 0; i < iterations; i++) {
    stremioAddon.getManifest(null);
  }
  const manifestTotalMs = performance.now() - startManifest;

  return [
    {
      name: 'qualityChecker.parseStreams (5 streams)',
      iterations,
      opsPerSec: round((iterations / Math.max(0.01, analyzeTotalMs)) * 1000, 0),
      avgUs: round((analyzeTotalMs * 1000) / iterations, 2),
    },
    {
      name: 'stremioAddon.getManifest',
      iterations,
      opsPerSec: round((iterations / Math.max(0.01, manifestTotalMs)) * 1000, 0),
      avgUs: round((manifestTotalMs * 1000) / iterations, 2),
    },
  ];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let server = null;
  let baseUrl = args.url;

  const originalConsoleLog = console.log;
  const silentLogs = !args.url;

  try {
    if (!baseUrl) {
      // Ensure local benchmark never touches external Supabase
      delete process.env.SUPABASE_URL;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      delete process.env.SUPABASE_KEY;
      process.env.VERCEL = '1'; // prevent background timer interval

      if (silentLogs) {
        console.log = () => {};
      }
      const app = require(path.join(__dirname, '..', 'server.js'));
      server = await new Promise((resolve) => {
        const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
      });
      const address = server.address();
      baseUrl = `http://127.0.0.1:${address.port}`;
    }

    const routes = [
      '/health',
      '/manifest.json',
      '/api/info',
      '/api/settings',
      '/catalog/movie/watchlist_ready.json',
    ];

    const endpointResults = [];
    for (const route of routes) {
      const result = await benchmarkEndpoint(baseUrl, route, args);
      endpointResults.push(result);
    }

    const microResults = !args.url ? runCoreMicroBenchmarks() : [];
    const mem = process.memoryUsage();
    const memorySummary = {
      rssMb: round(mem.rss / 1024 / 1024, 1),
      heapUsedMb: round(mem.heapUsed / 1024 / 1024, 1),
      heapTotalMb: round(mem.heapTotal / 1024 / 1024, 1),
    };

    const budgetFailures = [];
    if (args.ci) {
      for (const r of endpointResults) {
        if (r.errorCount > 0) {
          budgetFailures.push(`${r.route}: ${r.errorCount} failed requests (${r.errorRatePct}%)`);
        }
        if (r.p95Ms > args.p95BudgetMs) {
          budgetFailures.push(
            `${r.route}: p95 latency ${r.p95Ms}ms exceeded budget ${args.p95BudgetMs}ms`
          );
        }
      }
    }

    const report = {
      timestamp: new Date().toISOString(),
      target: args.url || 'local-express-ephemeral',
      config: {
        requests: args.requests,
        concurrency: args.concurrency,
        warmup: args.warmup,
        p95BudgetMs: args.p95BudgetMs,
        ciMode: args.ci,
      },
      endpoints: endpointResults,
      microBenchmarks: microResults,
      memory: memorySummary,
      passedBudgets: budgetFailures.length === 0,
      budgetFailures,
    };

    console.log = originalConsoleLog;

    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log('\n==============================================================');
      console.log(' STREAM-READY PERFORMANCE BENCHMARK');
      console.log(` Target: ${report.target}`);
      console.log(
        ` Load: ${args.requests} reqs/route | Concurrency: ${args.concurrency} | p95 Budget: ${args.p95BudgetMs}ms`
      );
      console.log('==============================================================\n');

      console.table(
        endpointResults.map((r) => ({
          Route: r.route,
          RPS: r.rps,
          'Avg (ms)': r.avgMs,
          'p50 (ms)': r.p50Ms,
          'p95 (ms)': r.p95Ms,
          'p99 (ms)': r.p99Ms,
          'Err %': r.errorRatePct,
        }))
      );

      if (microResults.length > 0) {
        console.log('\nCore Domain Micro-Benchmarks:');
        console.table(
          microResults.map((m) => ({
            Benchmark: m.name,
            'Ops/sec': m.opsPerSec,
            'Avg (us)': m.avgUs,
          }))
        );
      }

      console.log(
        `\nMemory Footprint: RSS ${memorySummary.rssMb} MB | Heap ${memorySummary.heapUsedMb}/${memorySummary.heapTotalMb} MB`
      );

      if (args.ci) {
        if (budgetFailures.length === 0) {
          console.log('✅ All performance budgets PASSED.');
        } else {
          console.error('❌ Performance budget violations:');
          budgetFailures.forEach((f) => console.error(`   - ${f}`));
        }
      }
    }

    if (budgetFailures.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    console.log = originalConsoleLog;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}

main().catch((err) => {
  console.error('[Benchmark Error]', err);
  process.exit(1);
});
