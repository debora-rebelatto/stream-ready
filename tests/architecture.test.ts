import fs from 'fs';
import path from 'path';
import db from '../lib/db';
import { safeFetch } from '../server/utils/fetchHelper';

describe('Lauren Tan Constraint Engineering: Architecture & Invariant Tests', () => {
  beforeEach(async () => {
    jest.spyOn(db, 'isSupabaseConfigured').mockReturnValue(false);
    await db.ensureLoaded();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Invariant: FirstTimeSetupModal is mounted in every UserDashboardView branch and gated to the controller state', () => {
    const viewSource = fs.readFileSync(
      path.join(__dirname, '../src/views/UserDashboardView.tsx'),
      'utf8'
    );
    expect(viewSource).toMatch(/<FirstTimeSetupModal[\s\S]*isOpen=\{isSetupWizardOpen\}/);
    expect(viewSource).toMatch(/onCompleted=\{handleSetupWizardComplete\}/);
    // Rendered in both the settings branch and the main dashboard branch
    expect((viewSource.match(/\{setupWizard\}/g) || []).length).toBeGreaterThanOrEqual(2);
    // The inline fallback callout must never overlap the full-screen wizard
    expect(viewSource).toMatch(/!isSetupWizardOpen && <OnboardingCallout \/>/);

    // Both OnboardingCallout ("Activate your Stremio Watchlist in 1 Click") and
    // useDashboardController's FirstTimeSetupModal trigger MUST wait for per-user
    // watchlist hydration (`isWatchlistHydrated`) so they never flash open and close
    // between login (`setUser`) and `refreshWatchlist()` completion.
    const calloutSource = fs.readFileSync(
      path.join(__dirname, '../src/components/watchlist/OnboardingCallout.tsx'),
      'utf8'
    );
    const dashboardControllerSource = fs.readFileSync(
      path.join(__dirname, '../src/controllers/useDashboardController.ts'),
      'utf8'
    );
    expect(calloutSource).toMatch(/isWatchlistHydrated/);
    expect(dashboardControllerSource).toMatch(/!isWatchlistHydrated \|\| isWatchlistLoading/);
  });

  describe('Level 1 & 2: User Persistence & Cache Invariants', () => {
    it('always generates a non-null valid UUID even when user is created with only an email', () => {
      const email = `test_invariant_${Date.now()}@example.com`;
      const bucket = db.ensureUserBucket(email);

      expect(bucket).toBeDefined();
      expect(bucket.id).toBeDefined();
      expect(typeof bucket.id).toBe('string');
      expect(bucket.id!.length).toBeGreaterThan(0);
      expect(bucket.email).toBe(email);

      // Verify user is indexed in all primary cache lookup maps
      expect(db.findUserBucket(bucket.id!)).toBe(bucket);
      expect(db.findUserBucket(email)).toBe(bucket);
    });

    it('guarantees complete memory cache eradication upon deleteUser', async () => {
      const uniqueId = 'c0000000-0000-0000-0000-000000000003';
      const uniqueEmail = `del_inv_${Date.now()}@test.com`;
      const authKey = `auth_key_inv_${Date.now()}`;

      // Setup user bucket
      const bucket = db.ensureUserBucket(uniqueId, uniqueEmail);
      bucket.id = uniqueId;
      bucket.email = uniqueEmail;
      bucket.settings.stremioAuthKey = authKey;

      const user = await db.resolveUser(authKey, () => ({ email: uniqueEmail }));
      expect(user).toBeDefined();

      // Execute atomic deletion
      const res = await db.deleteUser(uniqueId);
      expect(res.success).toBe(true);

      // Invariant: Both ID and Email queries must return null
      expect(db.findUserBucket(uniqueId)).toBeNull();
      expect(db.findUserBucket(uniqueEmail)).toBeNull();
      expect(db.findUserBucket(authKey)).toBeNull();
    });

    it('defaults onboardingCompleted to false and persists true once marked completed or when items exist', async () => {
      const email = `onboarding_inv_${Date.now()}@test.com`;
      const authKey = `auth_key_onb_${Date.now()}`;

      const user = await db.resolveUser(authKey, () => ({ email }));
      expect(user).toBeDefined();
      expect(user!.onboardingCompleted).toBe(false);
      expect(db.getSettings(user!.id!).onboardingCompleted).toBe(false);

      // Successfully mark onboardingCompleted = true once setup is completed
      const updatedSettings = await db.updateSettings(
        { onboardingCompleted: true },
        user!.id!
      );
      expect(updatedSettings.onboardingCompleted).toBe(true);
      expect(db.getSettings(user!.id!).onboardingCompleted).toBe(true);
      expect((await db.resolveUser(authKey))?.onboardingCompleted).toBe(true);

      // Users with existing items are also recognized as onboarding completed
      const email2 = `onboarding_movies_${Date.now()}@test.com`;
      const authKey2 = `auth_key_onb2_${Date.now()}`;
      const userWithMovies = await db.resolveUser(authKey2, () => ({ email: email2 }));
      await db.addItem(
        {
          id: 'tt0133093',
          name: 'The Matrix',
          has1080pPlus: true,
          bestQuality: '1080p FHD',
          streamCount: 5,
        },
        userWithMovies!.id!
      );
      const resolvedWithMovies = await db.resolveUser(authKey2);
      expect(resolvedWithMovies!.onboardingCompleted).toBe(true);
      expect(db.getSettings(userWithMovies!.id!).onboardingCompleted).toBe(true);
    });

    it('never loads production Supabase credentials or writes to Supabase during Jest runs', () => {
      jest.restoreAllMocks();
      expect(db.isSupabaseConfigured()).toBe(false);
      expect(process.env.SUPABASE_URL).toBeUndefined();
      expect(process.env.SUPABASE_KEY).toBeUndefined();
    });
  });

  describe('Level 3: Resource Cleanup & Event Loop Safety', () => {
    it('safeFetch resolves and clears internal timer without dangling handles', async () => {
      const originalFetch = global.fetch;
      try {
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({ status: 'ok' }),
        });

        const res = await safeFetch('https://example.com/api', {}, 500);
        expect(res.ok).toBe(true);
        expect(global.fetch).toHaveBeenCalled();
      } finally {
        global.fetch = originalFetch;
      }
    });

    it('safeFetch aborts and clears timer when network exceeds timeout without crashing Jest', async () => {
      const originalFetch = global.fetch;
      try {
        global.fetch = jest.fn().mockImplementation(
          () =>
            new Promise((_, reject) => {
              const err: any = new Error('The operation was aborted');
              err.name = 'AbortError';
              setTimeout(() => reject(err), 50);
            })
        );

        await expect(safeFetch('https://example.com/slow', {}, 30)).rejects.toThrow();
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('Level 4: Backend Clean Architecture (Controller -> Service -> Repository)', () => {
    const controllersDir = path.join(__dirname, '..', 'server', 'controllers');
    const controllerFiles = fs
      .readdirSync(controllersDir)
      .filter((f) => f.endsWith('.js') && f !== 'index.js');

    it('forbids backend controllers from requiring repositories or lib/db directly', () => {
      for (const file of controllerFiles) {
        const fullPath = path.join(controllersDir, file);
        const content = fs.readFileSync(fullPath, 'utf8');

        expect(content).not.toMatch(/require\(['"].*repositories['"]\)/);
        expect(content).not.toMatch(/require\(['"].*lib\/db['"]\)/);
        expect(content).toMatch(/require\(['"]\.\.\/services['"]\)/);
      }
    });

    it('enforces thin HTTP controllers (< 225 lines each)', () => {
      for (const file of controllerFiles) {
        const fullPath = path.join(controllersDir, file);
        const lineCount = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/).length;
        expect(lineCount).toBeLessThanOrEqual(225);
      }
    });

    it('keeps lib/db.js as a thin facade and lib/db/* stores modular (< 350 lines each)', () => {
      const facadePath = path.join(__dirname, '..', 'lib', 'db.js');
      const facadeLines = fs.readFileSync(facadePath, 'utf8').split(/\r?\n/).length;
      expect(facadeLines).toBeLessThanOrEqual(120);

      const dbModulesDir = path.join(__dirname, '..', 'lib', 'db');
      const dbModules = fs.readdirSync(dbModulesDir).filter((f) => f.endsWith('.js'));
      expect(dbModules.length).toBeGreaterThanOrEqual(5);

      for (const file of dbModules) {
        const fullPath = path.join(dbModulesDir, file);
        const lineCount = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/).length;
        expect(lineCount).toBeLessThanOrEqual(350);
      }
    });
  });

  describe('Level 5: Mobile Responsiveness & Overflow Invariants', () => {
    it('prevents horizontal overflow on the landing page and bounds LoginModal to the viewport', () => {
      const heroSource = fs.readFileSync(
        path.join(__dirname, '../src/components/landing/LandingHeroSection.tsx'),
        'utf8'
      );
      const landingSource = fs.readFileSync(
        path.join(__dirname, '../src/views/LandingPageView.tsx'),
        'utf8'
      );
      const loginModalSource = fs.readFileSync(
        path.join(__dirname, '../src/components/auth/LoginModal.tsx'),
        'utf8'
      );

      // Decorative hero glow must never exceed viewport width on mobile
      expect(heroSource).not.toMatch(/(?<!max-)w-150\b/);
      expect(landingSource).toMatch(/overflow-x-clip/);

      // LoginModal must stay strictly bounded inside mobile viewports
      expect(loginModalSource).toMatch(/overflow-x-hidden/);
      expect(loginModalSource).toMatch(/max-w-\[min\(28rem,calc\(100vw-1\.5rem\)\)\]/);
    });
  });

  describe('Level 6: Backend-Only Quality Evaluation Invariant', () => {
    function collectFiles(dir: string): string[] {
      const results: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...collectFiles(fullPath));
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          results.push(fullPath);
        }
      }
      return results;
    }

    it('forbids frontend source files from defining or calling quality calculation functions', () => {
      const srcDir = path.join(__dirname, '..', 'src');
      const frontendFiles = collectFiles(srcDir);
      const forbiddenPattern =
        /\b(isItemReady|isItemUnreleased|isItemNewRelease|computeMovieStatus|enrichWatchlistItem|computeWatchlistStats)\b/;

      for (const filePath of frontendFiles) {
        const content = fs.readFileSync(filePath, 'utf8');
        expect(content).not.toMatch(forbiddenPattern);
      }
    });

    it('computes derived quality status on the backend without persisting computed columns to DB rows', async () => {
      const { itemToRow } = require('../lib/db/itemMapper');
      const email = `quality_backend_${Date.now()}@test.com`;
      const bucket = db.ensureUserBucket(email);

      await db.addItem(
        {
          id: 'tt15239678',
          name: 'Dune: Part Two',
          year: '2024',
          has1080pPlus: true,
          bestQuality: '4K UHD',
          hasAtmos: true,
          audioFormat: 'Dolby Atmos',
          streamCount: 18,
        },
        bucket.id!
      );

      // Default 1080p / any -> ready
      const enriched1080 = db.getEnrichedItems(bucket.id!);
      expect(enriched1080).toHaveLength(1);
      expect(enriched1080[0].computed.isReady).toBe(true);
      expect(enriched1080[0].computed.qualityTier).toBe('4k');
      expect(enriched1080[0].computed.hasAtmos).toBe(true);

      // Database row payload must NOT persist derived computed object
      const dbRow = itemToRow(enriched1080[0], bucket.id!);
      expect(dbRow.computed).toBeUndefined();
      expect(dbRow.quality_tier).toBeUndefined();
      expect(dbRow.is_ready).toBeUndefined();

      // Updating settings dynamically recomputes status on read
      await db.updateSettings({ minQuality: '4k', minAudio: 'atmos' }, bucket.id!);
      const enriched4kAtmos = db.getEnrichedItems(bucket.id!);
      expect(enriched4kAtmos[0].computed.isReady).toBe(true);
      expect(enriched4kAtmos[0].computed.activeTargetQuality).toBe('4k');
      expect(enriched4kAtmos[0].computed.activeTargetAudio).toBe('atmos');
    });
  });

  describe('Level 5: UI Design Invariants (Icons Over Emojis)', () => {
    it('enforces that no raw emoji characters appear in frontend src/ files', () => {
      const srcDir = path.join(__dirname, '../src');
      const emojiRegex = /[\p{Extended_Pictographic}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
      const violations: string[] = [];

      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(fullPath);
          } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
            const content = fs.readFileSync(fullPath, 'utf8');
            const matches = content.match(emojiRegex);
            if (matches) {
              const rel = path.relative(path.join(__dirname, '..'), fullPath);
              violations.push(`${rel}: ${[...new Set(matches)].join(' ')}`);
            }
          }
        }
      };

      walk(srcDir);
      expect(violations).toEqual([]);
    });
  });

  describe('Level 7: Supabase RLS, Service-Role & Zero Unfiltered Query Invariants', () => {
    it('enforces strict service_role RLS and zero anon/authenticated access in supabase_schema.sql', () => {
      const schemaSql = fs.readFileSync(
        path.join(__dirname, '..', 'supabase_schema.sql'),
        'utf8'
      );

      for (const table of [
        'watchlist_users',
        'watchlist_items',
        'watchlist_custom_lists',
        'analytics_events',
        'poll_votes',
        'popular_releases',
        'movies',
        'cron_sync_state',
      ]) {
        expect(schemaSql).toMatch(
          new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`)
        );
        expect(schemaSql).toMatch(
          new RegExp(`REVOKE ALL ON TABLE public\\.${table} FROM PUBLIC, anon, authenticated;`)
        );
        expect(schemaSql).toMatch(
          new RegExp(`GRANT ALL ON TABLE public\\.${table} TO service_role;`)
        );
      }

      expect(schemaSql).not.toMatch(/GRANT\s+ALL\s+ON\s+TABLE[\s\S]*TO\s+anon/i);
      expect(schemaSql).not.toMatch(/CREATE\s+POLICY[\s\S]*USING\s*\(\s*true\s*\)/i);
    });

    it('rejects anon/publishable Supabase keys and forbids SUPABASE_ANON_KEY fallback in supabaseClient.js', () => {
      const clientSource = fs.readFileSync(
        path.join(__dirname, '..', 'lib', 'db', 'supabaseClient.js'),
        'utf8'
      );
      expect(clientSource).not.toContain('SUPABASE_ANON_KEY');

      const { getSupabaseKeyRole, isAnonOrPublishableKey } = require('../lib/db/supabaseClient');

      const fakeAnonJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url') +
        '.sig';
      const fakeServiceJwt =
        'eyJhbGciOiJIUzI1NiJ9.' +
        Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') +
        '.sig';

      expect(getSupabaseKeyRole(fakeAnonJwt)).toBe('anon');
      expect(isAnonOrPublishableKey(fakeAnonJwt)).toBe(true);
      expect(isAnonOrPublishableKey('sb_publishable_test123')).toBe(true);

      expect(getSupabaseKeyRole(fakeServiceJwt)).toBe('service_role');
      expect(isAnonOrPublishableKey(fakeServiceJwt)).toBe(false);
      expect(isAnonOrPublishableKey('sb_secret_test123')).toBe(false);
    });

    it('forbids server runtime entrypoints and services from calling full-table ensureLoaded', async () => {
      const serverEntry = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
      expect(serverEntry).not.toMatch(/ensureLoaded/);

      const servicesDir = path.join(__dirname, '..', 'server', 'services');
      for (const file of fs.readdirSync(servicesDir)) {
        if (!/\.(js|ts)$/.test(file)) continue;
        const content = fs.readFileSync(path.join(servicesDir, file), 'utf8');
        expect(content).not.toMatch(/ensureLoaded/);
      }

      // When Supabase is configured, ensureLoaded() must throw instead of scanning entire tables
      const supabaseClient = require('../lib/db/supabaseClient');
      jest.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
      const { ensureLoaded: directEnsureLoaded } = require('../lib/db/syncStore');
      await expect(directEnsureLoaded()).rejects.toThrow(/disabled/i);
    });

    it('prevents auth impersonation by rejecting raw email or UUID in resolveUser', async () => {
      const email = `spoof_guard_${Date.now()}@example.com`;
      const authKey = `real_key_${Date.now()}`;
      const user = await db.resolveUser(authKey, () => ({ email }));
      expect(user).not.toBeNull();

      expect(await db.resolveUser(email)).toBeNull();
      expect(await db.resolveUser(user!.id)).toBeNull();
      expect((await db.resolveUser(authKey))?.id).toBe(user!.id);
    });

    it('preserves AES-256-GCM decryption across SUPABASE_KEY -> ENCRYPTION_KEY/LEGACY_ENCRYPTION_KEY rotation', () => {
      const { encryptText, decryptText } = require('../server/services/cryptoService.ts');
      const savedEnv = { ...process.env };
      try {
        delete process.env.ENCRYPTION_KEY;
        delete process.env.LEGACY_ENCRYPTION_KEY;
        process.env.SUPABASE_KEY = 'legacy-anon-key-value';

        const encryptedWithLegacy = encryptText('stremio-secret-session-123');
        expect(encryptedWithLegacy).toMatch(/^enc:/);

        // Rotate to service_role key + master ENCRYPTION_KEY + LEGACY_ENCRYPTION_KEY fallback
        process.env.ENCRYPTION_KEY = 'new-strong-master-encryption-key';
        process.env.LEGACY_ENCRYPTION_KEY = 'legacy-anon-key-value';
        process.env.SUPABASE_KEY = 'new-service-role-key-value';

        expect(decryptText(encryptedWithLegacy)).toBe('stremio-secret-session-123');
      } finally {
        process.env = savedEnv;
      }
    });

    it('forbids x-stremio-auth headers and stremioAuthKey storage writes anywhere in src/', () => {
      const srcDir = path.join(__dirname, '..', 'src');
      const violations: string[] = [];

      const scanDir = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            scanDir(full);
          } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
            const content = fs.readFileSync(full, 'utf8');
            if (/x-stremio-auth/i.test(content)) {
              violations.push(`${full}: references x-stremio-auth`);
            }
            if (/setItem\(\s*['"]stremioAuthKey['"]/.test(content) || /getItem\(\s*['"]stremioAuthKey['"]/.test(content)) {
              violations.push(`${full}: persists or reads stremioAuthKey in storage`);
            }
          }
        }
      };

      scanDir(srcDir);
      expect(violations).toEqual([]);
    });

    it('keeps Stremio authKey out of /api/auth/me responses and emits opaque st1. addon URLs', async () => {
      const { authOperationService, systemOperationService } = require('../server/services');
      const authKey = `secret_stremio_key_${Date.now()}`;
      const user = await db.resolveUser(authKey, () => ({ email: 'token_check@example.com' }));

      const sessionRes = await authOperationService.getSessionStatus({
        authKey,
        userId: user!.id,
        user,
        isAdminVerified: false,
      });
      expect(sessionRes.statusCode).toBe(200);
      expect(sessionRes.body.loggedIn).toBe(true);
      expect(sessionRes.body.authKey).toBeUndefined();
      expect(JSON.stringify(sessionRes.body)).not.toContain(authKey);

      const sysInfo = await systemOperationService.getSystemInfo({
        host: 'stremiowatchlist.vercel.app',
        baseUrl: 'https://stremiowatchlist.vercel.app',
        userId: user!.id,
        port: 7000,
      });
      expect(sysInfo.manifestUrl).toMatch(/\/st1\.[^.]+\.[^.]+\/manifest\.json$/);
      expect(sysInfo.manifestUrl).not.toContain(authKey);
      expect(sysInfo.stremioInstallUrl).toMatch(/^stremio:\/\/stremiowatchlist\.vercel\.app\/st1\./);
    });

    it('enforces canonical movies table RPCs and set-based batching in cron background checks', () => {
      const schemaSql = fs.readFileSync(
        path.join(__dirname, '..', 'supabase_schema.sql'),
        'utf8'
      );
      for (const fnSig of [
        'public\\.get_cached_movies\\(TEXT\\[\\]\\)',
        'public\\.bulk_upsert_movies\\(JSONB\\)',
        'public\\.bulk_mark_items_notified\\(JSONB\\)',
      ]) {
        expect(schemaSql).toMatch(
          new RegExp(`REVOKE ALL ON FUNCTION ${fnSig} FROM PUBLIC, anon, authenticated;`)
        );
        expect(schemaSql).toMatch(
          new RegExp(`GRANT EXECUTE ON FUNCTION ${fnSig} TO service_role;`)
        );
      }

      const reqCtxSource = fs.readFileSync(
        path.join(__dirname, '..', 'server', 'utils', 'requestContext.js'),
        'utf8'
      );
      expect(reqCtxSource).toMatch(/db\.bulkUpsertMovies\(/);
      expect(reqCtxSource).toMatch(/db\.bulkMarkItemsNotified\(/);
      expect(reqCtxSource).toMatch(/runCronPopularReleasesSync\(\{\s*sharedQualityCache,?\s*\}\)/);
    });
  });
});
