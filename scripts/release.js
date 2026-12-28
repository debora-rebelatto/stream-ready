#!/usr/bin/env node
/**
 * Release, Blue-Green, Canary & Rollback CLI
 *
 * Commands:
 *   node scripts/release.js preview                       # Verify + deploy Vercel preview
 *   node scripts/release.js stage                         # Verify + build + stage prod (Green, --skip-domain) + smoke
 *   node scripts/release.js promote <deployment-url>      # Smoke check + instant zero-rebuild promotion to production
 *   node scripts/release.js rollback [deployment-url]     # Instant zero-rebuild rollback (or status if omitted)
 *   node scripts/release.js status                        # List recent Vercel deployments and rollback status
 *   node scripts/release.js nginx-weight --blue 90 --green 10  # Update local/VPS Blue-Green/Canary Nginx weights
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const isWin = process.platform === 'win32';

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: opts.capture ? ['inherit', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    shell: isWin,
  });
  if (res.status !== 0 && !opts.allowFailure) {
    process.exit(res.status || 1);
  }
  return res;
}

function runNpm(args) {
  return run(isWin ? 'npm.cmd' : 'npm', args);
}

function runVercel(args, opts = {}) {
  return run('npx', ['vercel', ...args], opts);
}

function printHelp() {
  console.log(`
Stream-Ready Release CLI (Blue-Green / Canary / Rollback)

Usage:
  npm run deploy:preview                       Run verify + deploy a Vercel preview
  npm run deploy:stage                         Stage a Green production build (--skip-domain) + smoke test
  npm run deploy:promote -- <url-or-id>        Smoke test + atomically promote staged Green build to live traffic
  npm run deploy:rollback -- <url-or-id>       Instant zero-rebuild rollback to a previous deployment
  npm run deploy:status                        Show recent deployments and rollback status
  node scripts/release.js nginx-weight --blue 90 --green 10
`);
}

function updateNginxWeights(args) {
  let blue = 100;
  let green = 0;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--blue' && args[i + 1]) blue = Number(args[++i]);
    if (args[i] === '--green' && args[i + 1]) green = Number(args[++i]);
  }

  if (!Number.isFinite(blue) || !Number.isFinite(green) || blue < 0 || green < 0 || blue + green === 0) {
    console.error('[release] Invalid weights. Provide non-negative integers where blue + green > 0.');
    process.exit(1);
  }

  const confPath = path.join(ROOT, 'infra', 'nginx.bluegreen.conf');
  let content = fs.readFileSync(confPath, 'utf8');

  const lines = [];
  if (blue > 0) lines.push(`  server app-blue:7000 weight=${Math.round(blue)} max_fails=3 fail_timeout=15s;`);
  else lines.push('  server app-blue:7000 down;');

  if (green > 0) lines.push(`  server app-green:7000 weight=${Math.round(green)} max_fails=3 fail_timeout=15s;`);
  else lines.push('  server app-green:7000 down;');

  const upstreamBlock = `upstream stream_ready_pool {\n  # Traffic split: Blue=${Math.round(blue)} / Green=${Math.round(green)}\n${lines.join('\n')}\n}`;
  content = content.replace(/upstream stream_ready_pool \{[\s\S]*?\}/, upstreamBlock);

  fs.writeFileSync(confPath, content, 'utf8');
  console.log(`[release] Updated ${confPath} (Blue=${Math.round(blue)}, Green=${Math.round(green)}).`);
  console.log('[release] Reload Nginx with: docker compose -f docker-compose.bluegreen.yml exec router nginx -s reload');
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  const skipVerify = rest.includes('--skip-verify');
  const positional = rest.filter((a) => !a.startsWith('--'));

  switch (command) {
    case 'preview': {
      if (!skipVerify) runNpm(['run', 'verify']);
      runVercel(['deploy', '--yes']);
      break;
    }

    case 'stage': {
      if (!skipVerify) runNpm(['run', 'verify']);
      console.log('[release] Pulling production environment and building prebuilt artifact...');
      runVercel(['pull', '--yes', '--environment=production']);
      runVercel(['build', '--prod']);
      console.log('[release] Deploying staged Green production build (--skip-domain)...');
      const res = runVercel(['deploy', '--prebuilt', '--prod', '--skip-domain', '--yes'], {
        capture: true,
      });
      const stagedUrl = (res.stdout || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith('http'))
        .pop();

      if (!stagedUrl) {
        console.error('[release] Could not parse staged deployment URL from Vercel CLI output.');
        process.exit(1);
      }

      console.log(`[release] Staged Green deployment URL: ${stagedUrl}`);
      run(process.execPath, [path.join(ROOT, 'scripts', 'smoke.js'), stagedUrl]);
      console.log(`\n[release] Green deployment verified! To cut over live traffic, run:\n  npm run deploy:promote -- ${stagedUrl}\n`);
      break;
    }

    case 'promote': {
      const target = positional[0];
      if (!target) {
        console.error('[release] Usage: npm run deploy:promote -- <deployment-url-or-id>');
        process.exit(1);
      }
      if (target.startsWith('http')) {
        run(process.execPath, [path.join(ROOT, 'scripts', 'smoke.js'), target]);
      }
      console.log(`[release] Promoting ${target} to production (instant, zero-rebuild)...`);
      runVercel(['promote', target, '--yes']);
      break;
    }

    case 'rollback': {
      const target = positional[0];
      if (!target) {
        console.log('[release] Checking current rollback status...');
        runVercel(['rollback', 'status']);
        console.log('\n[release] To roll back to a specific deployment, run:\n  npm run deploy:rollback -- <deployment-url-or-id>');
        return;
      }
      console.log(`[release] Rolling back production to ${target} (instant, zero-rebuild)...`);
      runVercel(['rollback', target, '--yes']);
      break;
    }

    case 'status': {
      runVercel(['ls']);
      runVercel(['rollback', 'status'], { allowFailure: true });
      break;
    }

    case 'nginx-weight': {
      updateNginxWeights(rest);
      break;
    }

    default:
      console.error(`[release] Unknown command: ${command}`);
      printHelp();
      process.exit(1);
  }
}

main();
