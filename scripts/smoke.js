#!/usr/bin/env node
/**
 * Post-Deploy Smoke Test Script
 *
 * Verifies core endpoints (/health, /manifest.json, /api/info, /) against
 * a local, preview, staged Green, Canary, or production URL.
 *
 * Usage:
 *   node scripts/smoke.js https://stremiowatchlist.vercel.app
 *   BASE_URL=http://localhost:7000 node scripts/smoke.js
 */

const http = require('http');
const https = require('https');

const targetArg = process.argv[2] || process.env.BASE_URL || 'http://localhost:7000';
const baseUrl = targetArg.replace(/\/$/, '');
const bypassSecret = (process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '').trim();

function fetchUrl(urlPath, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const fullUrl = new URL(`${baseUrl}${urlPath}`);
    const client = fullUrl.protocol === 'https:' ? https : http;
    const headers = {
      'User-Agent': 'stream-ready-smoke/1.0',
      ...(bypassSecret ? { 'x-vercel-protection-bypass': bypassSecret } : {}),
    };

    const req = client.request(
      {
        hostname: fullUrl.hostname,
        port: fullUrl.port || (fullUrl.protocol === 'https:' ? 443 : 80),
        path: `${fullUrl.pathname}${fullUrl.search}`,
        method: 'GET',
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(body);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, body, json });
        });
      }
    );

    req.on('timeout', () => req.destroy(new Error(`Timeout after ${timeoutMs}ms`)));
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  console.log(`[smoke] Running smoke checks against ${baseUrl}...`);

  const checks = [
    {
      name: 'GET /health',
      path: '/health',
      validate: (res) => {
        if (res.status !== 200) return `Expected HTTP 200, got ${res.status}`;
        if (!res.json || res.json.status !== 'ok') return 'Missing status=ok in /health payload';
        return null;
      },
    },
    {
      name: 'GET /manifest.json',
      path: '/manifest.json',
      validate: (res) => {
        if (res.status !== 200) return `Expected HTTP 200, got ${res.status}`;
        if (!res.json || !res.json.id || !Array.isArray(res.json.idPrefixes)) {
          return 'Invalid Stremio manifest structure';
        }
        return null;
      },
    },
    {
      name: 'GET /api/info',
      path: '/api/info',
      validate: (res) => {
        if (res.status !== 200) return `Expected HTTP 200, got ${res.status}`;
        if (!res.json || !res.json.manifestUrl) return 'Missing manifestUrl in /api/info';
        return null;
      },
    },
    {
      name: 'GET / (Web Dashboard)',
      path: '/',
      validate: (res) => {
        if (res.status !== 200) return `Expected HTTP 200, got ${res.status}`;
        if (!res.body || !res.body.toLowerCase().includes('<html')) {
          return 'Root page did not return HTML document';
        }
        return null;
      },
    },
  ];

  let failed = 0;

  for (const check of checks) {
    try {
      const res = await fetchUrl(check.path);
      const err = check.validate(res);
      if (err) {
        failed++;
        console.error(`  ❌ ${check.name} — ${err}`);
      } else {
        const slot = res.headers['x-release-slot'] || '-';
        const version = res.headers['x-release-version'] || '-';
        const cohort = res.headers['x-canary-cohort'] || '-';
        console.log(`  ✅ ${check.name} (HTTP ${res.status} | slot=${slot} version=${version} cohort=${cohort})`);
      }
    } catch (err) {
      failed++;
      console.error(`  ❌ ${check.name} — ${err.message}`);
    }
  }

  if (failed > 0) {
    console.error(`\n[smoke] FAILED (${failed}/${checks.length} checks failed).`);
    process.exit(1);
  }

  console.log(`\n[smoke] PASSED (${checks.length}/${checks.length} checks).`);
}

run();
