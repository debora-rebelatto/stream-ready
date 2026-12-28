jest.mock('../../server/services/qualityCheckerService', () => {
  const actual = jest.requireActual('../../server/services/qualityCheckerService');
  return {
    ...actual,
    checkMovieQuality: jest.fn(actual.checkMovieQuality),
  };
});

import * as qualityChecker from '../../server/services/qualityCheckerService';
import { clearTrendingCache, getTrendingMovies } from '../../server/services/tmdbService';

const releaseService = require('../../server/services/releaseService');
const userData = require('../../lib/userData');
const stremioAddon = require('../../lib/stremioAddon');

describe('Regression Test Suite', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
    (qualityChecker.checkMovieQuality as jest.Mock).mockReset();
    clearTrendingCache();
  });

  test('REG-001: tmdbService upcoming backfill survives calendar date-rot past 2030', async () => {
    delete process.env.TMDB_API_KEY;
    delete process.env.VITE_TMDB_API_KEY;

    // Simulate year 2030 (past all hardcoded curated release dates)
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-06-15T12:00:00Z'));

    (qualityChecker.checkMovieQuality as jest.Mock).mockResolvedValue({
      has1080pPlus: true,
      has720pPlus: true,
      isReady: true,
      isCamOnly: false,
      bestQuality: '4K UHD',
      streamCount: 50,
    });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        metas: [
          { id: 'tt9001', name: 'Released A', releaseInfo: '2029' },
          { id: 'tt9002', name: 'Released B', releaseInfo: '2029' },
          { id: 'tt9003', name: 'Released C', releaseInfo: '2029' },
          { id: 'tt9004', name: 'Released D', releaseInfo: '2029' },
          { id: 'tt9005', name: 'Released E', releaseInfo: '2029' },
          { id: 'tt9006', name: 'Released F', releaseInfo: '2029' },
        ],
      }),
    } as any);

    const movies = await getTrendingMovies(6);
    expect(movies).toHaveLength(6);
    const upcoming = movies.filter((m) => m.category === 'upcoming' && !m.isReady);
    expect(upcoming.length).toBeGreaterThanOrEqual(2);
  });

  test('REG-002: qualityChecker never marks CAM/TS/HDTS/CAMRip streams as 1080p+ ready', () => {
    const camStreams = [
      { name: 'Torrentio\n1080p', title: 'New.Movie.2026.1080p.HDCAM.x264-GROUP\n👤 120 💾 2.3 GB' },
      { name: 'Torrentio\n1080p', title: 'New.Movie.2026.1080p.HDTS.Line.Audio\n👤 90 💾 1.9 GB' },
      { name: 'Torrentio\n1080p', title: 'New.Movie.2026.1080p.CAMRip.AAC\n👤 40 💾 1.5 GB' },
      { name: 'Torrentio\n4k', title: 'New.Movie.2026.2160p.TELESYNC.x265\n👤 22 💾 3.1 GB' },
    ];

    const result = qualityChecker.parseStreams(camStreams as any, 'New Movie', 2026);

    expect(result.has1080pPlus).toBe(false);
    expect(result.bestQuality).not.toMatch(/1080p|4K|2160p/i);
    expect(result.isCamOnly).toBe(true);
  });

  test('REG-003: qualityChecker rejects mismatched-year BluRay streams for a newer remake', () => {
    const wrongYearStreams = [
      { name: 'Torrentio\n1080p', title: 'Classic.Remake.1998.1080p.BluRay.x264\n👤 500 💾 11.2 GB' },
    ];

    const result = qualityChecker.parseStreams(wrongYearStreams as any, 'Classic Remake', 2026);

    expect(result.has1080pPlus).toBe(false);
    expect(result.bestQuality).toBe('Unreleased');
  });

  test('REG-004: Canary cohort bucketing clamps invalid inputs and stays deterministic per seed', () => {
    expect(releaseService.clampCanaryPercent(-25)).toBe(0);
    expect(releaseService.clampCanaryPercent(250)).toBe(100);
    expect(releaseService.clampCanaryPercent('not-a-number')).toBe(0);

    let zeroCount = 0;
    let fullCount = 0;
    let quarterCount = 0;

    for (let i = 0; i < 100; i++) {
      const seed = `user-ip-${i}`;
      if (releaseService.resolveCanaryCohort({ seed, canaryPercent: 0 }).isCanary) zeroCount++;
      if (releaseService.resolveCanaryCohort({ seed, canaryPercent: 100 }).isCanary) fullCount++;
      const first = releaseService.resolveCanaryCohort({ seed, canaryPercent: 25 });
      const second = releaseService.resolveCanaryCohort({ seed, canaryPercent: 25 });
      expect(first.isCanary).toBe(second.isCanary);
      if (first.isCanary) quarterCount++;
    }

    expect(zeroCount).toBe(0);
    expect(fullCount).toBe(100);
    expect(quarterCount).toBeGreaterThanOrEqual(10);
    expect(quarterCount).toBeLessThanOrEqual(45);
  });

  test('REG-005: Opaque st1. addon token rejects tampered HMAC signatures', () => {
    const uid = 'a1b2c3d4-0000-4000-8000-000000000001';
    const token = userData.createAddonToken(uid);
    expect(token.startsWith('st1.')).toBe(true);
    expect(userData.verifyAddonToken(token)).toEqual({ valid: true, userId: uid });

    const parts = token.split('.');
    const firstSigChar = parts[2][0];
    const tamperedSig = (firstSigChar === 'A' ? 'B' : 'A') + parts[2].slice(1);
    const tampered = `${parts[0]}.${parts[1]}.${tamperedSig}`;
    expect(userData.verifyAddonToken(tampered)).toEqual({ valid: false, userId: null });
  });

  test('REG-006: Unauthenticated Stremio manifest preserves configurationRequired and guide_ prefix', () => {
    const manifest = stremioAddon.getManifest(null);
    expect(manifest.behaviorHints?.configurationRequired).toBe(true);
    expect(manifest.idPrefixes).toEqual(expect.arrayContaining(['tt', 'guide_']));
  });
});
