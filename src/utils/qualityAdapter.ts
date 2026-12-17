import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { MovieComputedStatus, WatchlistItem } from '../models';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatQualityLabel(raw?: string): string {
  if (!raw) return 'Pending';
  const q = String(raw).trim();
  if (/ainda não lançado|não lançado|indisponível|unreleased|not released/i.test(q)) {
    return 'Unreleased';
  }
  if (/^pendente$|^aguardando verificação$/i.test(q)) {
    return 'Pending';
  }
  if (/gravação de cinema/i.test(q)) {
    return 'CAM / Theater Rip';
  }
  if (/erro na verificação/i.test(q)) {
    return 'Check Error';
  }
  return q;
}

export function formatCompactQualityLabel(raw?: string, isUnreleased?: boolean): string {
  if (isUnreleased) return 'Unreleased';
  const normalized = formatQualityLabel(raw);
  if (/4k|2160p|uhd/i.test(normalized)) return '4K';
  if (/1080p|fhd/i.test(normalized)) return '1080p';
  if (/720p|\bhd\b/i.test(normalized)) return '720p';
  if (/cam|ts|theater/i.test(normalized)) return 'CAM';
  if (/unreleased/i.test(normalized)) return 'Unreleased';
  if (/pending/i.test(normalized)) return 'Pending';
  if (/check error/i.test(normalized)) return 'Error';
  return normalized;
}

export function formatCompactAudioLabel(hasAtmos?: boolean, audioFormat?: string): string {
  if (hasAtmos) return 'ATMOS';
  if (!audioFormat) return '';
  const cleaned = audioFormat.trim();
  if (!cleaned) return '';
  if (/atmos/i.test(cleaned)) return 'ATMOS';
  if (/truehd/i.test(cleaned)) return 'TrueHD';
  if (/dts[- ]?hd|dts[- ]?ma|dts:x/i.test(cleaned)) return 'DTS-HD';
  if (/dts/i.test(cleaned)) return 'DTS';
  if (/ddp\s*5\.1|eac3|dd\+/i.test(cleaned)) return 'DDP 5.1';
  if (/5\.1/i.test(cleaned)) return '5.1';
  if (/7\.1/i.test(cleaned)) return '7.1';
  return cleaned;
}

const DEFAULT_COMPUTED_STATUS: MovieComputedStatus = {
  status: 'waiting',
  isWatched: false,
  isReady: false,
  isNewRelease: false,
  isUnreleased: false,
  isBeforeReleaseDate: false,
  canMarkWatched: true,
  qualityTier: 'pending',
  qualityLabel: 'Pending',
  streamsLabel: '0 sources',
  hasAtmos: false,
  hasSurround: false,
  isLosslessAudio: false,
  audioFormat: '',
  activeTargetQuality: '1080p',
  activeTargetAudio: 'any',
};

export const UNRELEASED_WATCHED_ERROR_MESSAGE =
  'Cannot mark an unreleased movie as watched before its release date.';

function extractUtcCalendarDay(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  if (!trimmed) return null;
  const parsedMs = new Date(trimmed).getTime();
  if (Number.isNaN(parsedMs)) return null;
  const isoPrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix) return isoPrefix[1];
  return new Date(parsedMs).toISOString().slice(0, 10);
}

function isReleaseDatePending(item?: WatchlistItem | null, nowMs: number = Date.now()): boolean {
  if (!item) return false;
  const releaseDay = extractUtcCalendarDay(item.released || item.releaseDate);
  if (releaseDay) {
    const todayDay = new Date(nowMs).toISOString().slice(0, 10);
    return todayDay < releaseDay;
  }
  const yearMatch = item.year !== undefined && item.year !== null ? String(item.year).match(/\d{4}/) : null;
  if (yearMatch) {
    const releaseYear = parseInt(yearMatch[0], 10);
    const currentYear = new Date(nowMs).getUTCFullYear();
    if (releaseYear > currentYear) return true;
  }
  return false;
}

export function formatReleaseDateLabel(dateStr?: string | null): string {
  const day = extractUtcCalendarDay(dateStr);
  if (!day) return '';
  const parsed = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function isMovieMarkWatchedBlocked(item?: WatchlistItem | null): boolean {
  if (!item) return false;
  const computed = getMovieComputedStatus(item);
  if (computed.isWatched) return false;
  return Boolean(computed.isBeforeReleaseDate) || computed.canMarkWatched === false;
}

export function getWatchButtonTooltip(
  item: WatchlistItem,
  isWatched: boolean,
  isBlocked: boolean
): string {
  if (isWatched) return 'Restore to active Watchlist';
  if (!isBlocked) return 'Mark as Watched (Archive)';
  const formattedDate = formatReleaseDateLabel(item.released || item.releaseDate);
  if (formattedDate) {
    return `Cannot mark as watched before release date (${formattedDate})`;
  }
  return UNRELEASED_WATCHED_ERROR_MESSAGE;
}

export function mergeWatchedItemUpdate(
  items: WatchlistItem[],
  id: string,
  watched: boolean,
  serverItem?: WatchlistItem
): WatchlistItem[] {
  return items.map((i) => {
    if (i.id !== id) return i;
    if (serverItem) {
      return { ...serverItem, imdbRating: serverItem.imdbRating || i.imdbRating };
    }
    return {
      ...i,
      isWatched: watched,
      watchedAt: watched ? new Date().toISOString() : null,
    };
  });
}

/**
 * Pure read-only accessor for backend-computed quality & status metadata.
 * All quality rules are evaluated on the backend; this helper never calculates quality checks.
 */
export function getMovieComputedStatus(item?: WatchlistItem | null): MovieComputedStatus {
  if (item?.computed) {
    return item.computed;
  }
  if (!item) {
    return DEFAULT_COMPUTED_STATUS;
  }
  const isWatched = Boolean(item.isWatched);
  const isReady = Boolean(item.has1080pPlus);
  const isBeforeReleaseDate = isReleaseDatePending(item);
  const canMarkWatched = isWatched || !isBeforeReleaseDate;
  const isUnreleased = !isWatched && isBeforeReleaseDate;
  return {
    ...DEFAULT_COMPUTED_STATUS,
    status: isWatched ? 'watched' : isReady ? 'ready' : isUnreleased ? 'unreleased' : 'waiting',
    isWatched,
    isReady,
    isUnreleased,
    isBeforeReleaseDate,
    canMarkWatched,
    qualityLabel: isUnreleased ? 'Unreleased' : formatQualityLabel(item.bestQuality),
    streamsLabel: item.streamCount > 0 ? `${item.streamCount} sources` : '0 sources',
    hasAtmos: Boolean(item.hasAtmos),
    hasSurround: Boolean(item.hasSurround),
    isLosslessAudio: Boolean(item.isLosslessAudio),
    audioFormat: item.audioFormat || '',
  };
}
