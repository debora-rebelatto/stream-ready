import fs from 'fs';
import path from 'path';
import {
  cn,
  formatQualityLabel,
  formatCompactQualityLabel,
  formatCompactAudioLabel,
  formatReleaseDateLabel,
  getMovieComputedStatus,
  getWatchButtonTooltip,
  isMovieMarkWatchedBlocked,
} from '../src/lib/utils';
import {
  isItemReady,
  isItemNewRelease,
  isItemUnreleased,
  isBeforeReleaseDate,
  extractUtcDayString,
  resolveMovieStatus,
  parseTimestampMs,
  isTimestampWithinWindow,
  extractReleaseYear,
  isCatalogTitleTooOld,
  evaluateExplicitReleaseDate,
  evaluateReadyTimestampRelease,
  computeMovieStatus,
  enrichWatchlistItem,
  computeWatchlistStats,
} from '../lib/db/qualityEvaluator';
import type { WatchlistItem } from '../src/models';

describe('Frontend Utils (src/lib/utils.ts)', () => {
  describe('cn (Tailwind class merger)', () => {
    test('deve mesclar classes condicionais e resolver conflitos Tailwind', () => {
      const result = cn('px-2 py-1', 'bg-red-500', false && 'hidden', 'px-4');
      expect(result).toBe('py-1 bg-red-500 px-4');
    });
  });

  describe('formatQualityLabel', () => {
    test('deve retornar Pending para valores nulos ou vazios', () => {
      expect(formatQualityLabel()).toBe('Pending');
      expect(formatQualityLabel('')).toBe('Pending');
    });

    test('deve normalizar labels não lançados para Unreleased', () => {
      expect(formatQualityLabel('ainda não lançado')).toBe('Unreleased');
      expect(formatQualityLabel('NÃO LANÇADO')).toBe('Unreleased');
      expect(formatQualityLabel('unreleased')).toBe('Unreleased');
    });

    test('deve normalizar pendente para Pending', () => {
      expect(formatQualityLabel('pendente')).toBe('Pending');
      expect(formatQualityLabel('aguardando verificação')).toBe('Pending');
    });

    test('deve normalizar gravação de cinema para CAM / Theater Rip', () => {
      expect(formatQualityLabel('gravação de cinema')).toBe('CAM / Theater Rip');
    });

    test('deve normalizar erro para Check Error', () => {
      expect(formatQualityLabel('erro na verificação')).toBe('Check Error');
    });

    test('deve manter qualidades normais como 1080p FHD ou 4K UHD', () => {
      expect(formatQualityLabel('1080p FHD')).toBe('1080p FHD');
      expect(formatQualityLabel('4K UHD')).toBe('4K UHD');
    });
  });

  describe('isItemReady', () => {
    test('deve retornar false quando item não for informado', () => {
      expect(isItemReady(null as any)).toBe(false);
    });

    test('deve verificar prontidão padrão 1080p', () => {
      expect(isItemReady({ has1080pPlus: true })).toBe(true);
      expect(isItemReady({ has1080pPlus: false })).toBe(false);
    });

    test('deve respeitar target 4k quando configurado', () => {
      expect(isItemReady({ bestQuality: '4K UHD', minQuality: '4k' })).toBe(true);
      expect(isItemReady({ bestQuality: '2160p', minQuality: '4k' })).toBe(true);
      expect(isItemReady({ bestQuality: '1080p FHD', minQuality: '4k' })).toBe(false);
    });
  });

  describe('Decomposed Release Evaluation Helpers', () => {
    test('parseTimestampMs parses valid ISO dates and returns null for invalid/throwing inputs', () => {
      expect(parseTimestampMs(null)).toBeNull();
      expect(parseTimestampMs('')).toBeNull();
      expect(parseTimestampMs('not-a-date')).toBeNull();

      const iso = '2026-05-01T12:00:00.000Z';
      expect(parseTimestampMs(iso)).toBe(new Date(iso).getTime());

      const throwingDate = {
        valueOf() {
          throw new Error('Invalid valueOf');
        },
      } as unknown as string;
      expect(parseTimestampMs(throwingDate)).toBeNull();
    });

    test('isTimestampWithinWindow validates timestamps within the 90-day release window', () => {
      const nowMs = Date.now();
      const tenDaysAgo = nowMs - 10 * 24 * 60 * 60 * 1000;
      const hundredDaysAgo = nowMs - 100 * 24 * 60 * 60 * 1000;
      const futureDate = nowMs + 5 * 24 * 60 * 60 * 1000;

      expect(isTimestampWithinWindow(null, nowMs)).toBe(false);
      expect(isTimestampWithinWindow(tenDaysAgo, nowMs)).toBe(true);
      expect(isTimestampWithinWindow(hundredDaysAgo, nowMs)).toBe(false);
      expect(isTimestampWithinWindow(futureDate, nowMs)).toBe(false);
    });

    test('extractReleaseYear and isCatalogTitleTooOld validate release year boundaries', () => {
      expect(extractReleaseYear(undefined)).toBeNull();
      expect(extractReleaseYear('N/A')).toBeNull();
      expect(extractReleaseYear('2025–2026')).toBe(2025);
      expect(extractReleaseYear(1999)).toBe(1999);

      expect(isCatalogTitleTooOld(2026, 2026)).toBe(false);
      expect(isCatalogTitleTooOld(2025, 2026)).toBe(false);
      expect(isCatalogTitleTooOld(2024, 2026)).toBe(true);
      expect(isCatalogTitleTooOld('1995', 2026)).toBe(true);
      expect(isCatalogTitleTooOld(undefined, 2026)).toBe(false);
    });

    test('evaluateExplicitReleaseDate and evaluateReadyTimestampRelease separate release strategies', () => {
      const nowMs = Date.now();
      const recentIso = new Date(nowMs - 5 * 24 * 60 * 60 * 1000).toISOString();
      const oldIso = new Date(nowMs - 120 * 24 * 60 * 60 * 1000).toISOString();

      expect(evaluateExplicitReleaseDate({}, nowMs)).toBeNull();
      expect(
        evaluateExplicitReleaseDate({ released: recentIso, has1080pPlus: true }, nowMs)
      ).toBe(true);
      expect(
        evaluateExplicitReleaseDate({ releaseDate: oldIso, has1080pPlus: true }, nowMs)
      ).toBe(false);

      expect(
        evaluateReadyTimestampRelease({ readyAt: recentIso, has1080pPlus: true, year: 2026 }, nowMs)
      ).toBe(true);
      expect(
        evaluateReadyTimestampRelease({ readyAt: recentIso, has1080pPlus: true, year: 1998 }, nowMs)
      ).toBe(false);
    });
  });

  describe('isItemNewRelease', () => {
    test('deve retornar false quando item for inválido ou não tiver readyAt', () => {
      expect(isItemNewRelease(null as any)).toBe(false);
      expect(isItemNewRelease({ readyAt: null, has1080pPlus: true })).toBe(false);
      expect(isItemNewRelease({ readyAt: new Date().toISOString(), has1080pPlus: false })).toBe(
        false
      );
    });

    test('deve retornar true para lançamentos dos últimos 3 meses', () => {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      expect(isItemNewRelease({ readyAt: oneHourAgo, has1080pPlus: true })).toBe(true);
      expect(isItemNewRelease({ readyAt: thirtyDaysAgo, has1080pPlus: true, year: 2026 })).toBe(
        true
      );
      expect(isItemNewRelease({ released: thirtyDaysAgo, has1080pPlus: true })).toBe(true);
    });

    test('deve retornar false para filmes antigos mesmo com readyAt recente', () => {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      expect(isItemNewRelease({ readyAt: oneHourAgo, has1080pPlus: true, year: '1995' })).toBe(
        false
      );
      expect(isItemNewRelease({ readyAt: oneHourAgo, has1080pPlus: true, year: 2010 })).toBe(false);
      expect(isItemNewRelease({ readyAt: oneHourAgo, has1080pPlus: true, year: '2020' })).toBe(
        false
      );
    });

    test('deve retornar false para lançamentos com mais de 3 meses (90 dias)', () => {
      const hundredDaysAgo = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000).toISOString();
      expect(isItemNewRelease({ readyAt: hundredDaysAgo, has1080pPlus: true })).toBe(false);
      expect(isItemNewRelease({ released: hundredDaysAgo, has1080pPlus: true })).toBe(false);
    });

    test('deve capturar exceção se a data for inválida ou causar erro', () => {
      const badItem = {
        has1080pPlus: true,
        readyAt: {
          valueOf() {
            throw new Error('Data inválida');
          },
        } as unknown as string,
      };
      expect(isItemNewRelease(badItem)).toBe(false);
    });
  });

  describe('isItemUnreleased', () => {
    test('deve retornar false se o item já estiver pronto (has1080pPlus true)', () => {
      expect(isItemUnreleased({ has1080pPlus: true, bestQuality: '1080p FHD' })).toBe(false);
    });

    test('deve retornar true para qualidades indicando não lançado', () => {
      expect(isItemUnreleased({ has1080pPlus: false, bestQuality: 'Unreleased' })).toBe(true);
      expect(isItemUnreleased({ has1080pPlus: false, bestQuality: 'não lançado' })).toBe(true);
      expect(isItemUnreleased({ has1080pPlus: false, bestQuality: 'indisponível' })).toBe(true);
      expect(isItemUnreleased({ has1080pPlus: false, bestQuality: 'not released' })).toBe(true);
    });

    test('deve retornar true se streamCount for 0 e não for CAM', () => {
      expect(
        isItemUnreleased({ has1080pPlus: false, streamCount: 0, bestQuality: 'Pending' })
      ).toBe(true);
    });

    test('deve retornar false se o item já foi assistido (isWatched: true)', () => {
      expect(
        isItemUnreleased({
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Watched',
          isWatched: true,
        })
      ).toBe(false);
      expect(
        isItemUnreleased({
          has1080pPlus: false,
          streamCount: 0,
          bestQuality: 'Pending',
          isWatched: true,
        })
      ).toBe(false);
    });

    test('deve retornar false se for gravação de cinema (CAM)', () => {
      expect(
        isItemUnreleased({ has1080pPlus: false, streamCount: 1, bestQuality: 'CAM / Theater Rip' })
      ).toBe(false);
    });

    test('should treat movies with future releaseDate as unreleased even with CAM or streams', () => {
      const nowMs = Date.parse('2026-12-17T12:00:00.000Z');
      expect(
        isItemUnreleased(
          {
            releaseDate: '2026-12-18T00:00:00.000Z',
            has1080pPlus: false,
            streamCount: 2,
            bestQuality: 'CAM / Theater Rip',
          },
          nowMs
        )
      ).toBe(true);
    });

    test('should not treat movies with past or today explicit releaseDate as unreleased', () => {
      const nowMs = Date.parse('2026-12-17T12:00:00.000Z');
      expect(
        isItemUnreleased(
          {
            releaseDate: '2026-12-17T00:00:00.000Z',
            has1080pPlus: false,
            streamCount: 0,
            bestQuality: 'Unreleased',
          },
          nowMs
        )
      ).toBe(false);
      expect(
        isItemUnreleased(
          {
            released: '2024-03-01T00:00:00.000Z',
            has1080pPlus: false,
            streamCount: 0,
            bestQuality: 'Pending',
          },
          nowMs
        )
      ).toBe(false);
    });
  });

  describe('isBeforeReleaseDate & Frontend Watch Blocking Helpers', () => {
    test('extractUtcDayString parses ISO timestamps and YYYY-MM-DD strings safely', () => {
      expect(extractUtcDayString('2026-12-18T00:00:00.000Z')).toBe('2026-12-18');
      expect(extractUtcDayString('2026-12-18')).toBe('2026-12-18');
      expect(extractUtcDayString('invalid')).toBeNull();
      expect(extractUtcDayString(null)).toBeNull();
    });

    test('isBeforeReleaseDate returns true only when current UTC date is before release date', () => {
      const nowMs = Date.parse('2026-12-17T20:00:00.000Z');
      expect(isBeforeReleaseDate({ releaseDate: '2026-12-18T00:00:00.000Z' }, nowMs)).toBe(true);
      expect(isBeforeReleaseDate({ released: '2026-12-18' }, nowMs)).toBe(true);
      expect(isBeforeReleaseDate({ releaseDate: '2026-12-17T23:30:00.000Z' }, nowMs)).toBe(false);
      expect(isBeforeReleaseDate({ releaseDate: '2026-12-16' }, nowMs)).toBe(false);
      expect(isBeforeReleaseDate({ year: '2027' }, nowMs)).toBe(true);
      expect(isBeforeReleaseDate({ year: '2026' }, nowMs)).toBe(false);
    });

    test('frontend adapters format release date and determine watch button state accurately', () => {
      expect(formatReleaseDateLabel('2026-12-18T00:00:00.000Z')).toBe('Dec 18, 2026');

      const blockedItem: WatchlistItem = {
        id: 'tt21357150',
        type: 'movie',
        name: 'Avengers: Doomsday',
        releaseDate: '2026-12-18T00:00:00.000Z',
        has1080pPlus: false,
        streamCount: 0,
        computed: {
          status: 'unreleased',
          isWatched: false,
          isReady: false,
          isNewRelease: false,
          isUnreleased: true,
          isBeforeReleaseDate: true,
          canMarkWatched: false,
          qualityLabel: 'Unreleased',
          streamsLabel: '0 sources',
          hasAtmos: false,
          hasSurround: false,
          isLosslessAudio: false,
          audioFormat: '',
          activeTargetQuality: '1080p',
          activeTargetAudio: 'any',
        },
      };

      expect(isMovieMarkWatchedBlocked(blockedItem)).toBe(true);
      expect(getWatchButtonTooltip(blockedItem, false, true)).toBe(
        'Cannot mark as watched before release date (Dec 18, 2026)'
      );

      const fallbackFutureItem: WatchlistItem = {
        id: 'tt_future',
        type: 'movie',
        name: 'Future Title',
        releaseDate: '2099-06-15',
        has1080pPlus: false,
        streamCount: 0,
      };
      expect(isMovieMarkWatchedBlocked(fallbackFutureItem)).toBe(true);
      expect(getMovieComputedStatus(fallbackFutureItem).canMarkWatched).toBe(false);
    });
  });

  describe('resolveMovieStatus', () => {
    test('should prioritize watched over all other flags', () => {
      expect(
        resolveMovieStatus({ isWatched: true, isNew: true, ready: true, unreleased: true })
      ).toBe('watched');
    });

    test('should return new when isNew is true and not watched', () => {
      expect(
        resolveMovieStatus({ isWatched: false, isNew: true, ready: true, unreleased: false })
      ).toBe('new');
    });

    test('should return ready when ready is true and neither watched nor new', () => {
      expect(
        resolveMovieStatus({ isWatched: false, isNew: false, ready: true, unreleased: false })
      ).toBe('ready');
    });

    test('should return unreleased when unreleased is true and not watched, new, or ready', () => {
      expect(
        resolveMovieStatus({ isWatched: false, isNew: false, ready: false, unreleased: true })
      ).toBe('unreleased');
    });

    test('should fallback to waiting when all flags are false', () => {
      expect(
        resolveMovieStatus({ isWatched: false, isNew: false, ready: false, unreleased: false })
      ).toBe('waiting');
    });
  });

  describe('computeMovieStatus & enrichWatchlistItem (Domain Status Contract)', () => {
    const baseItem: WatchlistItem = {
      id: 'tt1234567',
      type: 'movie',
      name: 'Dune: Part Two',
      year: new Date().getFullYear(),
      has1080pPlus: true,
      bestQuality: '4K UHD',
      streamCount: 12,
      readyAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      isWatched: false,
    };

    test('pre-computes status, labels, and flags on WatchlistItem', () => {
      const enriched = enrichWatchlistItem(baseItem, '4k');
      expect(enriched.computed).toBeDefined();
      expect(enriched.computed).toEqual({
        status: 'new',
        isWatched: false,
        isReady: true,
        isNewRelease: true,
        isUnreleased: false,
        isBeforeReleaseDate: false,
        canMarkWatched: true,
        qualityTier: '4k',
        qualityLabel: '4K UHD',
        streamsLabel: '12 sources',
        hasAtmos: false,
        hasSurround: false,
        isLosslessAudio: false,
        audioFormat: '',
        activeTargetQuality: '4k',
        activeTargetAudio: 'any',
      });
      expect(getMovieComputedStatus(enriched)).toEqual(enriched.computed);
    });

    test('computes unreleased status and label accurately when streams are 0', () => {
      const unreleasedStatus = computeMovieStatus(
        {
          ...baseItem,
          has1080pPlus: false,
          bestQuality: 'Pending',
          streamCount: 0,
          readyAt: null,
        },
        '1080p'
      );
      expect(unreleasedStatus.status).toBe('unreleased');
      expect(unreleasedStatus.isUnreleased).toBe(true);
      expect(unreleasedStatus.qualityLabel).toBe('Unreleased');
      expect(unreleasedStatus.streamsLabel).toBe('0 sources');
    });

    test('MovieCard.tsx relies on pre-computed MovieComputedStatus rather than inline status calculation helpers', () => {
      const movieCardPath = path.resolve(
        __dirname,
        '../src/components/watchlist/MovieCard.tsx'
      );
      const source = fs.readFileSync(movieCardPath, 'utf-8');
      expect(source).not.toMatch(/\bisItemNewRelease\b/);
      expect(source).not.toMatch(/\bisItemReady\b/);
      expect(source).not.toMatch(/\bisItemUnreleased\b/);
      expect(source).not.toMatch(/\bresolveMovieStatus\b/);
      expect(source).not.toMatch(/\bformatQualityLabel\b/);
    });
  });

  describe('computeWatchlistStats', () => {
    const sampleItems: WatchlistItem[] = [
      {
        id: 'tt001',
        type: 'movie',
        name: 'Movie 4K',
        has1080pPlus: true,
        bestQuality: '4K UHD',
        streamCount: 15,
        isWatched: false,
      },
      {
        id: 'tt002',
        type: 'movie',
        name: 'Movie 1080p',
        has1080pPlus: true,
        bestQuality: '1080p FHD',
        streamCount: 10,
        isWatched: false,
      },
      {
        id: 'tt003',
        type: 'movie',
        name: 'Movie CAM',
        has1080pPlus: false,
        bestQuality: 'CAM / Theater Rip',
        streamCount: 4,
        isWatched: false,
      },
      {
        id: 'tt004',
        type: 'movie',
        name: 'Movie Unreleased',
        has1080pPlus: false,
        bestQuality: 'Unreleased',
        streamCount: 0,
        isWatched: false,
      },
      {
        id: 'tt005',
        type: 'movie',
        name: 'Movie Watched',
        has1080pPlus: true,
        bestQuality: '4K UHD',
        streamCount: 20,
        isWatched: true,
      },
    ];

    test('computes accurate counts under 1080p and 4k thresholds', () => {
      expect(computeWatchlistStats(sampleItems, '1080p')).toEqual({
        total: 5,
        ready: 2,
        pending: 1,
        unreleased: 1,
        watched: 1,
      });

      expect(computeWatchlistStats(sampleItems, '4k')).toEqual({
        total: 5,
        ready: 1,
        pending: 2,
        unreleased: 1,
        watched: 1,
      });
    });

    test('updates counts immediately when new items are added', () => {
      const initial = computeWatchlistStats([], '1080p');
      expect(initial).toEqual({ total: 0, ready: 0, pending: 0, unreleased: 0, watched: 0 });

      const updated = computeWatchlistStats(sampleItems.slice(0, 3), '1080p');
      expect(updated).toEqual({ total: 3, ready: 2, pending: 1, unreleased: 0, watched: 0 });
    });
  });

  describe('formatCompactQualityLabel & formatCompactAudioLabel', () => {
    test('shortens video quality labels for compact poster chips', () => {
      expect(formatCompactQualityLabel('4K UHD')).toBe('4K');
      expect(formatCompactQualityLabel('2160p REMUX')).toBe('4K');
      expect(formatCompactQualityLabel('1080p FHD')).toBe('1080p');
      expect(formatCompactQualityLabel('720p HD')).toBe('720p');
      expect(formatCompactQualityLabel('CAM / Theater Rip')).toBe('CAM');
      expect(formatCompactQualityLabel('Pending')).toBe('Pending');
      expect(formatCompactQualityLabel('4K UHD', true)).toBe('Unreleased');
    });

    test('shortens audio format labels for compact poster chips', () => {
      expect(formatCompactAudioLabel(true, 'Dolby Atmos')).toBe('ATMOS');
      expect(formatCompactAudioLabel(false, 'Dolby Atmos')).toBe('ATMOS');
      expect(formatCompactAudioLabel(false, 'Dolby TrueHD')).toBe('TrueHD');
      expect(formatCompactAudioLabel(false, 'DTS-HD MA')).toBe('DTS-HD');
      expect(formatCompactAudioLabel(false, 'DDP 5.1')).toBe('DDP 5.1');
      expect(formatCompactAudioLabel(false, '')).toBe('');
    });
  });
});
