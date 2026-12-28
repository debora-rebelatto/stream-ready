import React from 'react';
import { renderToString } from 'react-dom/server';
import {
  DashboardModeSwitcher,
  MovieCard,
  MovieCardPopularActions,
  DashboardFilterToolbar,
} from '../src/components';
import type { PopularReleaseItem } from '../src/models';
import { DEFAULT_POPULAR_FILTERS, sortWatchlistItems } from '../src/utils';
import {
  useAuthStore,
  useCustomListStore,
  usePopularReleasesStore,
  useWatchlistStore,
} from '../src/stores';

function makePopularMovie(overrides: Partial<PopularReleaseItem> = {}): PopularReleaseItem {
  return {
    id: 'tt9900001',
    type: 'movie',
    name: 'Popular Test Film',
    year: '2026',
    releaseDate: '2026-12-01',
    poster: 'https://example.com/poster.jpg',
    imdbRating: '8.2',
    popularityScore: 300,
    has1080pPlus: true,
    bestQuality: '4K UHD',
    hasAtmos: true,
    audioFormat: 'Dolby Atmos',
    streamCount: 14,
    isInWatchlist: false,
    isPopularRelease: true,
    customLists: [],
    computed: {
      status: 'new',
      isWatched: false,
      isReady: true,
      isNewRelease: true,
      isUnreleased: false,
      qualityTier: '4k',
      qualityLabel: '4K UHD',
      streamsLabel: '14 sources',
      hasAtmos: true,
      hasSurround: true,
      isLosslessAudio: false,
      audioFormat: 'Dolby Atmos',
      activeTargetQuality: '1080p',
      activeTargetAudio: 'any',
    },
    ...overrides,
  };
}

describe('Popular New Releases UI & Store Integration', () => {
  beforeEach(() => {
    usePopularReleasesStore.getState().clearPopularReleasesState();
    useWatchlistStore.getState().clearWatchlistState();
    useAuthStore.setState({ user: { id: 'u1', email: 'test@example.com' }, isLoadingAuth: false });
  });

  test('defaults dashboardMode to popular and switches cleanly to watchlist', () => {
    expect(usePopularReleasesStore.getState().dashboardMode).toBe('popular');
    usePopularReleasesStore.getState().setDashboardMode('watchlist');
    expect(usePopularReleasesStore.getState().dashboardMode).toBe('watchlist');
  });

  test('DEFAULT_POPULAR_FILTERS sorts by popularityScore descending', () => {
    expect(DEFAULT_POPULAR_FILTERS.sortBy).toBe('popularity_desc');
    const low = makePopularMovie({ id: 'tt1', name: 'Low', popularityScore: 50 });
    const high = makePopularMovie({ id: 'tt2', name: 'High', popularityScore: 450 });
    const sorted = sortWatchlistItems([low, high], 'popularity_desc');
    expect(sorted.map((m) => m.id)).toEqual(['tt2', 'tt1']);
  });

  test('quickAddPopularMovie adds with customLists=[] and togglePopularMovieList links list atomically', async () => {
    const addSpy = jest.fn().mockResolvedValue(true);
    const fetchListsSpy = jest.fn().mockResolvedValue(undefined);
    useWatchlistStore.setState({ addItem: addSpy } as any);
    useCustomListStore.setState({ fetchCustomLists: fetchListsSpy } as any);

    const movie = makePopularMovie();
    await usePopularReleasesStore.getState().quickAddPopularMovie(movie);
    expect(addSpy).toHaveBeenCalledWith('tt9900001', 'popular_releases', []);

    addSpy.mockClear();
    await usePopularReleasesStore.getState().togglePopularMovieList(movie, 'list_scifi');
    expect(addSpy).toHaveBeenCalledWith('tt9900001', 'popular_releases', ['list_scifi']);
    expect(fetchListsSpy).toHaveBeenCalled();
  });

  test('renders DashboardModeSwitcher with Popular New Releases and My Watchlist tabs', () => {
    const html = renderToString(
      React.createElement(DashboardModeSwitcher, {
        mode: 'popular',
        onModeChange: () => {},
        popularReadyCount: 12,
        popularTotalCount: 30,
        watchlistTotalCount: 4,
        watchlistReadyCount: 2,
        onOpenLists: () => {},
      })
    );

    expect(html).toContain('Popular New Releases');
    expect(html).toContain('My Watchlist');
    expect(html).toContain('12/30');
    expect(html).toContain('Lists');
  });

  test('renders MovieCard in popular mode with Quick Add and Choose List actions', () => {
    const unaddedHtml = renderToString(
      React.createElement(MovieCard, {
        item: makePopularMovie({ isInWatchlist: false }),
        cardMode: 'popular',
        onQuickAdd: () => {},
        onToggleListOverride: () => {},
        onDelete: () => {},
      })
    );

    expect(unaddedHtml).toContain('Popular Test Film');
    expect(unaddedHtml).toContain('Watchlist');
    expect(unaddedHtml).toContain('Choose list for Popular Test Film');

    const addedHtml = renderToString(
      React.createElement(MovieCardPopularActions, {
        movieName: 'Popular Test Film',
        isInWatchlist: true,
        isAdding: false,
        listsCount: 2,
        onQuickAdd: () => {},
        onToggleListMenu: () => {},
      })
    );

    expect(addedHtml).toContain('In Watchlist');
    expect(addedHtml).toContain('>2<');
  });

  test('DashboardFilterToolbar exposes popularity sort and hides Watched tab in popular mode', () => {
    const html = renderToString(
      React.createElement(DashboardFilterToolbar, {
        listTopRef: { current: null },
        mode: 'popular',
        currentTab: 'all',
        stats: { total: 10, ready: 5, pending: 3, unreleased: 2, watched: 0 },
        onTabChange: () => {},
        filters: DEFAULT_POPULAR_FILTERS,
        onFilterChange: () => {},
        hasActiveFilters: false,
        onClearFilters: () => {},
        totalCount: 10,
      })
    );

    const normalizedHtml = html.replace(/<!--\s*-->/g, '');
    expect(normalizedHtml).toContain('All (10)');
    expect(normalizedHtml).toContain('Ready (5)');
    expect(normalizedHtml).toContain('Waiting (3)');
    expect(normalizedHtml).toContain('Unreleased (2)');
    expect(normalizedHtml).toContain('Popularity: Most Popular');
    expect(normalizedHtml).not.toContain('Watched (');
    expect(normalizedHtml).not.toContain('Refresh Feed');
    expect(normalizedHtml).not.toContain('Check All Now');
  });
});
