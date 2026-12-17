import { createRequire } from 'module';
const req = createRequire(import.meta.url);
const db = req('../../lib/db');
import { getMeta as fetchCinemetaMeta } from './cinemetaService.ts';
import type { AddonManifest, CatalogResponse, MetaResponse } from '../types';

export function formatQualityLabel(raw?: string | null): string {
  if (!raw) return 'Pending';
  const q = String(raw).trim();
  if (/ainda não lançado|não lançado|indisponível|unreleased/i.test(q)) return 'Unreleased';
  if (/^pendente$|^aguardando verificação$/i.test(q)) return 'Pending';
  if (/gravação de cinema/i.test(q)) return 'CAM / Theater Rip';
  if (/erro na verificação/i.test(q)) return 'Check Error';
  return q;
}

const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;

export function isItemNewRelease(item: any): boolean {
  if (!item) return false;

  const now = Date.now();

  // If item has a specific release date (from Cinemeta meta.released or releaseDate)
  const dateStr = item.released || item.releaseDate;
  if (dateStr) {
    try {
      const releaseTime = new Date(dateStr).getTime();
      if (!isNaN(releaseTime)) {
        const diffMs = now - releaseTime;
        // Released in the last 3 months (90 days)
        if (diffMs >= 0 && diffMs <= THREE_MONTHS_MS) {
          return item.has1080pPlus !== false;
        }
        return false;
      }
    } catch (err) {
      console.warn('[StremioAddon] Failed to parse release date:', err);
    }
  }

  // Must have 1080p+ stream and readyAt date
  if (!item.has1080pPlus || !item.readyAt) return false;

  // Release year check: older movies added to watchlist are not new releases
  if (item.year) {
    const yearMatch = String(item.year).match(/\d{4}/);
    if (yearMatch) {
      const releaseYear = parseInt(yearMatch[0], 10);
      const currentYear = new Date().getFullYear();
      if (releaseYear > 0 && releaseYear < currentYear - 1) {
        return false;
      }
    }
  }

  try {
    const ageMs = now - new Date(item.readyAt).getTime();
    // Released or available in good quality within the last 3 months (90 days)
    return ageMs >= 0 && ageMs <= THREE_MONTHS_MS;
  } catch {
    return false;
  }
}

export function getManifest(hostUrl: string = '', userId: string = ''): AddonManifest {
  const allCatalogs: Array<{
    type: string;
    id: string;
    name: string;
    extra?: Array<{ name: string; isRequired?: boolean }>;
  }> = [
    {
      type: 'movie',
      id: 'watchlist_ready',
      name: '🟢 Watchlist: Ready (Good Quality)',
      extra: [{ name: 'skip', isRequired: false }],
    },
    {
      type: 'movie',
      id: 'watchlist_all',
      name: '📋 Watchlist: All Movies',
      extra: [{ name: 'skip', isRequired: false }],
    },
    {
      type: 'movie',
      id: 'watchlist_pending',
      name: '⏳ Watchlist: Waiting for Quality',
      extra: [{ name: 'skip', isRequired: false }],
    },
  ];

  // Adiciona os catálogos das listas personalizadas do usuário
  if (userId) {
    try {
      const userLists = db.getCustomLists(userId);
      if (Array.isArray(userLists)) {
        for (const l of userLists) {
          const isIconKey = l.emoji && /^[a-z0-9_-]+$/i.test(l.emoji);
          const prefix = !l.emoji || isIconKey ? '' : `${l.emoji} `;
          allCatalogs.push({
            type: 'movie',
            id: `watchlist_custom_${l.id}`,
            name: `${prefix}Watchlist: ${l.name}`,
            extra: [{ name: 'skip', isRequired: false }],
          });
        }
      }
    } catch (err) {
      console.warn('[StremioAddon] Failed to load custom lists for manifest:', err);
    }
  }

  const isConfigured = Boolean(userId);
  const websiteUrl = hostUrl || 'https://stremiowatchlist.vercel.app';

  return {
    id: 'community.watchlist.quality.tracker',
    version: '1.4.1',
    name: 'Watchlist (Good Quality Tracker)',
    description:
      'Tracks when cinema movies release in 1080p FHD & 4K UHD. ⚠️ ACCOUNT REQUIRED: Connect your Stremio account at ' +
      websiteUrl +
      ' to manage your watchlist and enable release tracking.',
    logo: hostUrl ? `${hostUrl}/icon.png` : 'https://stremiowatchlist.vercel.app/icon.png',
    background: hostUrl
      ? `${hostUrl}/background.jpg`
      : 'https://stremiowatchlist.vercel.app/background.jpg',
    resources: ['catalog', 'meta'],
    types: ['movie'],
    catalogs: allCatalogs,
    idPrefixes: ['tt', 'guide_'],
    behaviorHints: {
      configurable: true,
      configurationRequired: !isConfigured,
    },
  };
}

interface ItemStatusMetadata {
  statusPrefix: string;
  genres: string[];
}

interface CachedCatalogMeta {
  description: string;
  banner: string;
  expiresAt: number;
}

const CATALOG_META_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CATALOG_META_CACHE_MAX = 2000;
const CATALOG_ENRICH_CONCURRENCY = 10;
const CATALOG_ENRICH_TIMEOUT_MS = 2500;
const CATALOG_ENRICH_BUDGET_MS = 3500;
const IMDB_ID_REGEX = /^tt\d+$/i;

const catalogMetaCache = new Map<string, CachedCatalogMeta>();

export function clearMetaCache(): void {
  catalogMetaCache.clear();
}

function getCachedCatalogMeta(id: string): CachedCatalogMeta | null {
  const entry = catalogMetaCache.get(id);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    catalogMetaCache.delete(id);
    return null;
  }
  return entry;
}

function setCachedCatalogMeta(id: string, description: string, banner: string): void {
  if (catalogMetaCache.size >= CATALOG_META_CACHE_MAX) {
    const oldestKey = catalogMetaCache.keys().next().value;
    if (oldestKey !== undefined) {
      catalogMetaCache.delete(oldestKey);
    }
  }
  catalogMetaCache.set(id, {
    description,
    banner,
    expiresAt: Date.now() + CATALOG_META_CACHE_TTL_MS,
  });
}

async function enrichCatalogItemsWithMetadata(items: any[]): Promise<any[]> {
  if (!Array.isArray(items) || items.length === 0) return [];

  const missingTargets: Array<{ id: string; type: string }> = [];
  const seenIds = new Set<string>();

  for (const item of items) {
    const id = String(item?.id || '');
    if (!id || item.description || getCachedCatalogMeta(id) || seenIds.has(id)) {
      continue;
    }
    if (!IMDB_ID_REGEX.test(id)) {
      continue;
    }
    seenIds.add(id);
    missingTargets.push({ id, type: item.type || 'movie' });
  }

  const startedAt = Date.now();
  for (let i = 0; i < missingTargets.length; i += CATALOG_ENRICH_CONCURRENCY) {
    if (Date.now() - startedAt >= CATALOG_ENRICH_BUDGET_MS) {
      break;
    }
    const chunk = missingTargets.slice(i, i + CATALOG_ENRICH_CONCURRENCY);
    await Promise.allSettled(
      chunk.map(async ({ id, type }) => {
        try {
          const meta = await fetchCinemetaMeta(type, id, CATALOG_ENRICH_TIMEOUT_MS);
          if (meta) {
            setCachedCatalogMeta(id, meta.description || '', meta.banner || '');
          }
        } catch {
          // Keep empty description fallback if Cinemeta lookup fails
        }
      })
    );
  }

  return items.map((item) => {
    const id = String(item?.id || '');
    const cached = id ? getCachedCatalogMeta(id) : null;
    if (!cached) return item;
    return {
      ...item,
      description: item.description || cached.description || '',
      banner: item.banner || cached.banner || '',
    };
  });
}

function buildItemStatusMetadata(
  item: any,
  minQuality: string = '1080p',
  minAudio: string = 'any'
): ItemStatusMetadata {
  const ready = db.isItemReady(item, minQuality, minAudio);
  const unreleased = db.isItemUnreleased(item);
  const isNew = isItemNewRelease(item);

  let statusPrefix = ready ? '🟢 [Ready]' : unreleased ? '📅 [Unreleased]' : '⏳ [Waiting]';
  let statusBadge = ready
    ? '🟢 Good Quality'
    : unreleased
      ? '📅 Unreleased'
      : '⏳ Waiting for Quality';

  if (ready && isNew) {
    statusPrefix = '🔥 [NEW RELEASE]';
    statusBadge = '🔥 New Release';
  } else if (item.isWatched) {
    statusPrefix = '👁️ [Watched]';
    statusBadge = '👁️ Watched';
  }

  const displayQuality = unreleased ? 'Unreleased' : formatQualityLabel(item.bestQuality);
  const audioLabel = item.hasAtmos ? 'Dolby Atmos' : item.audioFormat || '';

  const genres = [statusBadge, displayQuality];
  if (audioLabel && ready) {
    genres.push(`🔊 ${audioLabel}`);
  }

  return { statusPrefix, genres };
}

export function formatCatalogItem(
  item: any,
  minQuality: string = '1080p',
  minAudio: string = 'any'
) {
  const { statusPrefix, genres } = buildItemStatusMetadata(item, minQuality, minAudio);

  return {
    id: item.id,
    type: item.type || 'movie',
    name: `${statusPrefix} ${item.name}`,
    poster: item.poster || '',
    posterShape: 'regular',
    banner: item.banner || '',
    genres,
    releaseInfo: item.year ? String(item.year) : undefined,
    description: item.description || '',
  };
}

export async function handleCatalog(
  type: string,
  catalogId: string,
  extra: Record<string, any> = {},
  userId: string = ''
): Promise<CatalogResponse> {
  // Without an authenticated user, return an informative guide item for main catalogs
  if (!userId) {
    if (catalogId === 'watchlist_ready' || catalogId === 'watchlist_all') {
      return {
        metas: [
          {
            id: 'guide_configure',
            type: 'movie',
            name: 'Scan QR Code',
            poster: 'https://stremiowatchlist.vercel.app/api/qr/poster',
            posterShape: 'regular',
            banner: 'https://stremiowatchlist.vercel.app/background.jpg',
            genres: ['Setup Required', 'Connect Stremio Account', 'Scan QR Code'],
            description:
              'ACCOUNT SETUP REQUIRED\n\nSCAN QR CODE:\nPoint your phone camera at the QR code on this poster to connect your account and start tracking movie releases.',
          },
        ],
      };
    }
    return { metas: [] };
  }

  if (typeof db.ensureUserLoaded === 'function') {
    await db.ensureUserLoaded(userId);
  }

  const validCatalogs = ['watchlist_ready', 'watchlist_all', 'watchlist_pending'];
  const isCustomCatalog = catalogId.startsWith('watchlist_custom_');
  if (!validCatalogs.includes(catalogId) && !isCustomCatalog) {
    return { metas: [] };
  }

  const settings = db.getSettings(userId);
  const minQuality = settings?.minQuality || '1080p';
  const minAudio = settings?.minAudio || 'any';
  const allItems = db.getItems(userId);

  // If user has no movies added yet, show a friendly guide item
  if (allItems.length === 0 && (catalogId === 'watchlist_ready' || catalogId === 'watchlist_all')) {
    return {
      metas: [
        {
          id: 'guide_empty_watchlist',
          type: 'movie',
          name: 'Scan QR Code',
          poster: 'https://stremiowatchlist.vercel.app/api/qr/poster',
          posterShape: 'regular',
          banner: 'https://stremiowatchlist.vercel.app/background.jpg',
          genres: ['Add Movies', 'Scan QR Code'],
          description:
            'SCAN QR CODE\n\nScan the QR code on this poster with your phone camera to open the dashboard and add movies to your watchlist.',
        },
      ],
    };
  }

  let filtered = allItems;

  if (type) {
    filtered = filtered.filter((i: any) => (i.type || 'movie') === type);
  }

  if (isCustomCatalog) {
    const listId = catalogId.replace('watchlist_custom_', '');
    filtered = filtered.filter(
      (i: any) => Array.isArray(i.customLists) && i.customLists.includes(listId)
    );
  } else {
    // Esconde filmes assistidos dos catálogos ativos
    filtered = filtered.filter((i: any) => !i.isWatched);

    if (catalogId === 'watchlist_ready') {
      filtered = filtered.filter((i: any) => db.isItemReady(i, minQuality, minAudio));
    } else if (catalogId === 'watchlist_pending') {
      filtered = filtered.filter((i: any) => !db.isItemReady(i, minQuality, minAudio));
    } else if (catalogId === 'watchlist_all') {
      // Todos os não assistidos
    }
  }

  const skip = parseInt(extra.skip, 10) || 0;
  const pageItems = await enrichCatalogItemsWithMetadata(filtered.slice(skip, skip + 100));

  return {
    metas: pageItems.map((item: any) => formatCatalogItem(item, minQuality, minAudio)),
  };
}

export async function handleMeta(
  type: string,
  id: string,
  userId: string = ''
): Promise<MetaResponse> {
  if (id === 'guide_configure') {
    return {
      meta: {
        id: 'guide_configure',
        type: 'movie',
        name: 'Scan QR Code',
        poster: 'https://stremiowatchlist.vercel.app/api/qr/poster',
        banner: 'https://stremiowatchlist.vercel.app/background.jpg',
        genres: ['Setup Required', 'Connect Stremio Account', 'Scan QR Code'],
        description:
          'ACCOUNT SETUP REQUIRED\n\nSCAN QR CODE:\nPoint your phone camera at the QR code on this poster to connect your account and start tracking movie releases.',
      },
    };
  }

  if (id === 'guide_empty_watchlist') {
    return {
      meta: {
        id: 'guide_empty_watchlist',
        type: 'movie',
        name: 'Scan QR Code',
        poster: 'https://stremiowatchlist.vercel.app/api/qr/poster',
        banner: 'https://stremiowatchlist.vercel.app/background.jpg',
        genres: ['Add Movies', 'Scan QR Code'],
        description:
          'SCAN QR CODE\n\nScan the QR code on this poster with your phone camera to open the dashboard and add movies to your watchlist.',
      },
    };
  }

  if (userId) {
    if (typeof db.ensureUserMetaItemLoaded === 'function') {
      await db.ensureUserMetaItemLoaded(userId, id);
    } else if (typeof db.ensureUserLoaded === 'function') {
      await db.ensureUserLoaded(userId);
    }
  }
  const watchlistItem = userId ? db.getItem(id, userId) : null;
  const cinemetaMeta = await fetchCinemetaMeta(type, id);

  if (!watchlistItem) {
    return cinemetaMeta ? { meta: cinemetaMeta } : { meta: null };
  }

  const settings = userId ? db.getSettings(userId) : { minQuality: '1080p', minAudio: 'any' };
  const minQuality = settings?.minQuality || '1080p';
  const minAudio = settings?.minAudio || 'any';

  const base = cinemetaMeta || watchlistItem;
  const { statusPrefix, genres: statusTags } = buildItemStatusMetadata(
    watchlistItem,
    minQuality,
    minAudio
  );
  const statusTagSet = new Set(statusTags);

  const enrichedMeta = {
    ...base,
    id: watchlistItem.id,
    type: watchlistItem.type || type,
    name: `${statusPrefix} ${base.name}`,
    genres: [...statusTags, ...(base.genres || []).filter((g: string) => !statusTagSet.has(g))],
    description: base.description || '',
  };

  return { meta: enrichedMeta };
}

export const stremioAddonService = {
  formatQualityLabel,
  isItemNewRelease,
  getManifest,
  formatCatalogItem,
  handleCatalog,
  handleMeta,
  clearMetaCache,
};

export default stremioAddonService;
