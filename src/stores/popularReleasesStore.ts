import { create } from 'zustand';
import type { DashboardMode, PopularReleaseItem, WatchlistStats } from '../models';
import { watchlistService } from '../services';
import { trackEvent } from '../utils';
import { useAuthStore } from './authStore';
import { useWatchlistStore } from './watchlistStore';
import { useCustomListStore } from './customListStore';

const EMPTY_STATS: WatchlistStats = {
  total: 0,
  ready: 0,
  pending: 0,
  unreleased: 0,
  watched: 0,
};

export interface PopularReleasesStoreState {
  dashboardMode: DashboardMode;
  popularItems: PopularReleaseItem[];
  popularStats: WatchlistStats;
  lastSyncedAt: string | null;
  isLoadingPopular: boolean;
  addingPopularIds: Record<string, boolean>;

  setDashboardMode: (mode: DashboardMode) => void;
  fetchPopularReleases: () => Promise<void>;
  quickAddPopularMovie: (movie: PopularReleaseItem) => Promise<boolean>;
  togglePopularMovieList: (movie: PopularReleaseItem, listId: string) => Promise<void>;
  clearPopularReleasesState: () => void;
}

export const usePopularReleasesStore = create<PopularReleasesStoreState>((set, get) => ({
  dashboardMode: 'popular',
  popularItems: [],
  popularStats: EMPTY_STATS,
  lastSyncedAt: null,
  isLoadingPopular: false,
  addingPopularIds: {},

  setDashboardMode: (mode) => {
    set({ dashboardMode: mode });
    trackEvent('dashboard_mode_switched', { mode });
  },

  clearPopularReleasesState: () => {
    set({
      dashboardMode: 'popular',
      popularItems: [],
      popularStats: EMPTY_STATS,
      lastSyncedAt: null,
      isLoadingPopular: false,
      addingPopularIds: {},
    });
  },

  fetchPopularReleases: async () => {
    const user = useAuthStore.getState().user;
    if (!user) {
      set({ popularItems: [], popularStats: EMPTY_STATS, lastSyncedAt: null });
      return;
    }

    if (get().popularItems.length === 0) {
      set({ isLoadingPopular: true });
    }

    try {
      const res = await watchlistService.getPopularReleases();
      if (res?.success && Array.isArray(res.items)) {
        set({
          popularItems: res.items as PopularReleaseItem[],
          popularStats: res.stats || EMPTY_STATS,
          lastSyncedAt: res.lastSyncedAt || null,
        });
      }
    } catch {
      // Non-blocking background load failure
    } finally {
      set({ isLoadingPopular: false });
    }
  },

  quickAddPopularMovie: async (movie) => {
    if (!movie?.id) return false;
    set((state) => ({
      addingPopularIds: { ...state.addingPopularIds, [movie.id]: true },
    }));
    try {
      return await useWatchlistStore.getState().addItem(movie.id, 'popular_releases', []);
    } finally {
      set((state) => {
        const next = { ...state.addingPopularIds };
        delete next[movie.id];
        return { addingPopularIds: next };
      });
    }
  },

  togglePopularMovieList: async (movie, listId) => {
    if (!movie?.id || !listId) return;
    const personalItem = useWatchlistStore.getState().items.find((i) => i.id === movie.id);
    if (personalItem) {
      await useCustomListStore.getState().toggleItemCustomList(movie.id, listId);
      return;
    }

    set((state) => ({
      addingPopularIds: { ...state.addingPopularIds, [movie.id]: true },
    }));
    try {
      const added = await useWatchlistStore
        .getState()
        .addItem(movie.id, 'popular_releases', [listId]);
      if (added) {
        void useCustomListStore.getState().fetchCustomLists();
      }
    } finally {
      set((state) => {
        const next = { ...state.addingPopularIds };
        delete next[movie.id];
        return { addingPopularIds: next };
      });
    }
  },
}));
