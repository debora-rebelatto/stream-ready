#!/usr/bin/env node
/**
 * Production-Faithful Local Runner
 *
 * Builds the production server + Vite client bundle and boots server.js
 * with NODE_ENV=production so static asset headers, CORS/CSRF rules, cookie
 * flags, and release metadata match production behavior.
 *
 * Usage:
 *   node scripts/local-prod.js               # Build + run production-like local server
 *   node scripts/local-prod.js --skip-build  # Start using existing dist/ + lib/
 *   node scripts/local-prod.js --strict-env  # Fail if required production env vars are missing
 */

const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const args = new Set(process.argv.slice(2));
const skipBuild = args.has('--skip-build');
const strictEnv = args.has('--strict-env');

function loadDotEnvIfPresent(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnvIfPresent(path.join(ROOT, '.env.local'));
loadDotEnvIfPresent(path.join(ROOT, '.env'));

const recommendedProdVars = [
  'SESSION_SECRET',
  'ENCRYPTION_KEY',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
];

const missingVars = recommendedProdVars.filter((k) => !(process.env[k] || '').trim());
if (missingVars.length > 0) {
  const msg = `[local-prod] Missing production env vars: ${missingVars.join(', ')}`;
  if (strictEnv) {
    console.error(`${msg}\nAborting because --strict-env is enabled.`);
    process.exit(1);
  } else {
    console.warn(`${msg} (running with local fallbacks where applicable)`);
  }
}

if (!skipBuild) {
  console.log('[local-prod] Building server and client production bundles...');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const buildResult = spawnSync(npmCmd, ['run', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (buildResult.status !== 0) {
    console.error('[local-prod] Production build failed.');
    process.exit(buildResult.status || 1);
  }
}

const port = process.env.PORT || '7000';
const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: port,
  APP_URL: process.env.APP_URL || `http://localhost:${port}`,
  RELEASE_SLOT: process.env.RELEASE_SLOT || 'blue',
  RELEASE_VERSION: process.env.RELEASE_VERSION || 'local-prod',
  CANARY_PERCENT: process.env.CANARY_PERCENT || '0',
};

console.log(
  `[local-prod] Starting server in NODE_ENV=production on http://localhost:${port} (slot=${env.RELEASE_SLOT}, canary=${env.CANARY_PERCENT}%)...`
);

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT,
  env,
  stdio: 'inherit',
});

const shutdown = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
