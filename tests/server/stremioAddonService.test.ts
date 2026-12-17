import db from '../../lib/db';
import {
  getManifest,
  formatQualityLabel,
  isItemNewRelease,
  formatCatalogItem,
  handleCatalog,
  handleMeta,
  clearMetaCache,
  stremioAddonService,
} from '../../server/services/stremioAddonService.ts';

describe('Backend StremioAddonService (server/services/stremioAddonService.ts)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        meta: { id: 'tt9999999', name: 'Mock Movie', type: 'movie' },
      }),
    });
  });

  afterEach(() => {
    clearMetaCache();
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });
  describe('formatQualityLabel', () => {
    test('deve formatar labels de qualidade corretamente', () => {
      expect(formatQualityLabel(null)).toBe('Pending');
      expect(formatQualityLabel('')).toBe('Pending');
      expect(formatQualityLabel('pendente')).toBe('Pending');
      expect(formatQualityLabel('Ainda não lançado')).toBe('Unreleased');
      expect(formatQualityLabel('Gravação de Cinema')).toBe('CAM / Theater Rip');
      expect(formatQualityLabel('1080p FHD')).toBe('1080p FHD');
      expect(formatQualityLabel('4K UHD')).toBe('4K UHD');
    });
  });

  describe('isItemNewRelease', () => {
    test('deve identificar lançamento recente (< 3 meses)', () => {
      const recent = {
        has1080pPlus: true,
        readyAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), // 2 horas atrás
      };
      expect(isItemNewRelease(recent)).toBe(true);
      expect(isItemNewRelease({ ...recent, year: 2026 })).toBe(true);
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      expect(isItemNewRelease({ released: thirtyDaysAgo, has1080pPlus: true })).toBe(true);
    });

    test('deve retornar falso para filmes antigos mesmo com readyAt recente', () => {
      const oldYear = {
        has1080pPlus: true,
        year: '1995',
        readyAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      };
      expect(isItemNewRelease(oldYear)).toBe(false);
    });

    test('deve retornar falso para lançamentos mais antigos (> 3 meses / 90 dias)', () => {
      const old = {
        has1080pPlus: true,
        readyAt: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000).toISOString(), // 100 dias atrás
      };
      expect(isItemNewRelease(old)).toBe(false);
    });

    test('deve retornar falso se não estiver pronto', () => {
      expect(isItemNewRelease({ has1080pPlus: false })).toBe(false);
      expect(isItemNewRelease(null)).toBe(false);
    });
  });

  describe('getManifest', () => {
    test('deve retornar a estrutura do manifesto do Stremio', () => {
      const manifest = getManifest('http://localhost:7000');
      expect(manifest.id).toBe('community.watchlist.quality.tracker');
      expect(manifest.name).toBe('Watchlist (Good Quality Tracker)');
      expect(manifest.resources).toContain('catalog');
      expect(manifest.resources).toContain('meta');
      expect(manifest.catalogs.length).toBeGreaterThanOrEqual(3);
      expect(manifest.catalogs.some((c) => c.id === 'watchlist_watched')).toBe(false);
      expect(manifest.logo).toBe('http://localhost:7000/icon.png');
    });
  });

  describe('handleCatalog & handleMeta', () => {
    test('deve retornar card explicativo de configuração se userId for vazio para catálogo principal', async () => {
      const res = await handleCatalog('movie', 'watchlist_ready', {}, '');
      expect(res.metas).toHaveLength(1);
      expect(res.metas[0].id).toBe('guide_configure');
      expect(res.metas[0].name).toContain('Scan QR Code');
    });

    test('deve retornar catálogo vazio se userId for vazio para catálogos secundários', async () => {
      const res = await handleCatalog('movie', 'watchlist_pending', {}, '');
      expect(res.metas).toEqual([]);
    });

    test('handleMeta deve retornar meta para item de guia de configuração', async () => {
      const res = await handleMeta('movie', 'guide_configure', '');
      expect(res.meta).toBeDefined();
      expect(res.meta?.name).toContain('Scan QR Code');
    });

    test('handleMeta deve retornar meta para item de guia de watchlist vazia', async () => {
      const res = await handleMeta('movie', 'guide_empty_watchlist', '');
      expect(res.meta).toBeDefined();
      expect(res.meta?.name).toContain('Scan QR Code');
    });

    test('handleMeta deve retornar meta para item não existente na watchlist', async () => {
      const res = await handleMeta('movie', 'tt9999999', '');
      expect(res).toBeDefined();
    });

    test('formatCatalogItem deve manter tags de status/qualidade/áudio e usar a descrição real do filme', () => {
      const recentReadyItem = {
        id: 'tt31910099',
        type: 'movie',
        name: 'Filipinana',
        year: '2026',
        has1080pPlus: true,
        bestQuality: '1080p FHD',
        audioFormat: 'DTS-HD MA',
        streamCount: 15,
        readyAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        description: 'Official synopsis for Filipinana.',
      };

      const formatted = formatCatalogItem(recentReadyItem, '1080p', 'any');
      expect(formatted.genres).toEqual(['🔥 New Release', '1080p FHD', '🔊 DTS-HD MA']);
      expect(formatted.description).toBe('Official synopsis for Filipinana.');
      expect(formatted.description).not.toContain('NEW RELEASE');
      expect(formatted.description).not.toContain('Detected quality');
    });

    test('handleCatalog deve buscar e cachear descrição do Cinemeta mantendo as tags', async () => {
      const item = {
        id: 'tt31910099',
        type: 'movie',
        name: 'Filipinana',
        year: '2026',
        has1080pPlus: true,
        bestQuality: '1080p FHD',
        audioFormat: 'DTS-HD MA',
        streamCount: 15,
        readyAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      };

      jest.spyOn(db, 'ensureUserLoaded').mockResolvedValue({} as any);
      jest.spyOn(db, 'getSettings').mockReturnValue({ minQuality: '1080p', minAudio: 'any' } as any);
      jest.spyOn(db, 'getItems').mockReturnValue([item]);

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          meta: {
            id: 'tt31910099',
            type: 'movie',
            name: 'Filipinana',
            year: '2026',
            banner: 'https://example.com/banner.jpg',
            genres: ['Drama'],
            description: 'A gripping drama from Cinemeta.',
          },
        }),
      });

      const first = await handleCatalog('movie', 'watchlist_ready', {}, 'user_abc');
      expect(first.metas).toHaveLength(1);
      expect(first.metas[0].description).toBe('A gripping drama from Cinemeta.');
      expect(first.metas[0].banner).toBe('https://example.com/banner.jpg');
      expect(first.metas[0].genres).toEqual(['🔥 New Release', '1080p FHD', '🔊 DTS-HD MA']);
      expect(global.fetch).toHaveBeenCalledTimes(1);

      // Second call uses the in-memory cache without another Cinemeta fetch
      const second = await handleCatalog('movie', 'watchlist_all', {}, 'user_abc');
      expect(second.metas[0].description).toBe('A gripping drama from Cinemeta.');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('handleMeta deve exibir somente a descrição do filme mantendo tags de status, qualidade, áudio e gêneros', async () => {
      const item = {
        id: 'tt31910099',
        type: 'movie',
        name: 'Filipinana',
        year: '2026',
        has1080pPlus: true,
        bestQuality: '1080p FHD',
        audioFormat: 'DTS-HD MA',
        streamCount: 15,
        readyAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      };

      jest.spyOn(db, 'ensureUserMetaItemLoaded').mockResolvedValue({} as any);
      jest.spyOn(db, 'getItem').mockReturnValue(item as any);
      jest.spyOn(db, 'getSettings').mockReturnValue({ minQuality: '1080p', minAudio: 'any' } as any);

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          meta: {
            id: 'tt31910099',
            type: 'movie',
            name: 'Filipinana',
            year: '2026',
            genres: ['Drama', '1080p FHD'],
            description: 'A gripping drama from Cinemeta.',
          },
        }),
      });

      const res = await handleMeta('movie', 'tt31910099', 'user_abc');
      expect(res.meta.description).toBe('A gripping drama from Cinemeta.');
      expect(res.meta.description).not.toContain('NEW RELEASE');
      expect(res.meta.genres).toEqual(['🔥 New Release', '1080p FHD', '🔊 DTS-HD MA', 'Drama']);
    });
  });

  test('objeto stremioAddonService deve exportar as funções', () => {
    expect(typeof stremioAddonService.getManifest).toBe('function');
    expect(typeof stremioAddonService.handleCatalog).toBe('function');
    expect(typeof stremioAddonService.handleMeta).toBe('function');
  });
});
