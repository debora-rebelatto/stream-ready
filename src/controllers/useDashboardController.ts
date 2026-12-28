import { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth, useWatchlist, useToast } from '../context/useAppContext';
import { usePopularReleasesStore } from '../stores';
import { systemService, adminService } from '../services';
import type {
  DashboardMode,
  PopularReleaseItem,
  SetupWizardMode,
  KpiMetrics,
  WatchlistItem,
} from '../models';
import {
  trackEvent,
  DEFAULT_DASHBOARD_FILTERS,
  DEFAULT_POPULAR_FILTERS,
  filterWatchlistItems,
  sortWatchlistItems,
  type DashboardFilterState,
  type WatchlistTab,
} from '../utils';
import { isBetaNoticeDismissed } from '../components/feedback';
import {
  hasSeenNotificationsAnnouncement,
  markNotificationsAnnouncementSeen,
} from '../components/onboarding';
import { isUserOnboardingCompleted } from './useSetupWizardController';
import type { SettingsTab } from './useSettingsController';

export function useDashboardController() {
  const { user, deleteAccount, markOnboardingCompleted } = useAuth();
  const { showToast } = useToast();
  const {
    items,
    stats,
    currentTab,
    setCurrentTab,
    customLists,
    activeCustomListId,
    setActiveCustomListId,
    globalMinQuality,
    globalMinAudio,
    isLoading: isWatchlistLoading,
    isWatchlistHydrated,
    removeItem,
  } = useWatchlist();

  const dashboardMode = usePopularReleasesStore((s) => s.dashboardMode);
  const setDashboardMode = usePopularReleasesStore((s) => s.setDashboardMode);
  const popularItems = usePopularReleasesStore((s) => s.popularItems);
  const popularStats = usePopularReleasesStore((s) => s.popularStats);
  const lastSyncedAt = usePopularReleasesStore((s) => s.lastSyncedAt);
  const isLoadingPopular = usePopularReleasesStore((s) => s.isLoadingPopular);
  const addingPopularIds = usePopularReleasesStore((s) => s.addingPopularIds);
  const fetchPopularReleases = usePopularReleasesStore((s) => s.fetchPopularReleases);
  const quickAddPopularMovie = usePopularReleasesStore((s) => s.quickAddPopularMovie);
  const togglePopularMovieList = usePopularReleasesStore((s) => s.togglePopularMovieList);

  useEffect(() => {
    if (user && usePopularReleasesStore.getState().popularItems.length > 0) {
      void fetchPopularReleases();
    }
  }, [user, globalMinQuality, globalMinAudio, fetchPopularReleases]);

  const [adminKpis, setAdminKpis] = useState<KpiMetrics | null>(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(false);

  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);
  const [currentView, setCurrentView] = useState<'dashboard' | 'settings' | 'admin'>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.hash === '#settings') return 'settings';
      if (window.location.hash === '#admin') return 'admin';
    }
    return 'dashboard';
  });

  // Check if admin step-up is already unlocked before fetching KPIs; keeps / fast and avoids 403s
  useEffect(() => {
    if (!user?.isAdmin) {
      setAdminKpis(null);
      setIsAdminUnlocked(false);
      return;
    }
    let isCancelled = false;
    adminService
      .getStatus()
      .then(async (status) => {
        if (isCancelled) return;
        setIsAdminUnlocked(Boolean(status.isUnlocked));
        if (!status.isUnlocked) {
          setAdminKpis(null);
          return;
        }
        const data = await adminService.fetchAnalytics('all');
        if (!isCancelled && data?.kpis) {
          setAdminKpis(data.kpis);
        }
      })
      .catch((err) => {
        console.warn('[useDashboardController] Failed to check admin analytics status:', err);
      });
    return () => {
      isCancelled = true;
    };
  }, [user?.isAdmin, currentView]);
  const [isManageListsOpen, setIsManageListsOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [manageListsTab, setManageListsTab] = useState<'standard' | 'custom'>('standard');
  const [manifestInfo, setManifestInfo] = useState<{
    manifestUrl?: string;
    stremioInstallUrl?: string;
  }>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);
  const [isBetaNoticeVisible, setIsBetaNoticeVisible] = useState<boolean>(
    () => !isBetaNoticeDismissed()
  );
  const [isSetupWizardOpen, setIsSetupWizardOpen] = useState(false);
  const [setupWizardMode, setSetupWizardMode] = useState<SetupWizardMode>('first-login');
  const [completedInSessionUserId, setCompletedInSessionUserId] = useState<string | null>(null);
  const [isNotificationsAnnouncementOpen, setIsNotificationsAnnouncementOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('quality');
  const listTopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) {
      setIsSetupWizardOpen(false);
      setCompletedInSessionUserId(null);
      return;
    }
    const userKey = user.id || user.email;
    if (!isWatchlistHydrated || isWatchlistLoading) {
      return;
    }
    if (
      !isUserOnboardingCompleted(user) &&
      completedInSessionUserId !== userKey &&
      items.length === 0
    ) {
      setSetupWizardMode('first-login');
      setIsSetupWizardOpen(true);
    } else if (setupWizardMode === 'first-login' && isUserOnboardingCompleted(user)) {
      setIsSetupWizardOpen(false);
    }
  }, [
    user,
    completedInSessionUserId,
    items.length,
    isWatchlistLoading,
    isWatchlistHydrated,
    setupWizardMode,
  ]);

  useEffect(() => {
    if (!user) return;
    if (!user.onboardingCompleted && items.length > 0) {
      void markOnboardingCompleted(true);
    }
  }, [user, items.length, markOnboardingCompleted]);

  useEffect(() => {
    if (!user) {
      setIsNotificationsAnnouncementOpen(false);
      return;
    }
    const userKey = user.id || user.email;
    if (
      isUserOnboardingCompleted(user) &&
      !isSetupWizardOpen &&
      currentView === 'dashboard' &&
      !hasSeenNotificationsAnnouncement(userKey)
    ) {
      setIsNotificationsAnnouncementOpen(true);
    }
  }, [user, isSetupWizardOpen, currentView]);

  const handleDismissNotificationsAnnouncement = () => {
    const userKey = user?.id || user?.email || null;
    markNotificationsAnnouncementSeen(userKey);
    setIsNotificationsAnnouncementOpen(false);
  };

  const handleOpenNotificationsSettings = () => {
    const userKey = user?.id || user?.email || null;
    markNotificationsAnnouncementSeen(userKey);
    setIsNotificationsAnnouncementOpen(false);
    setSettingsInitialTab('notifications');
    setCurrentView('settings');
    window.location.hash = '#settings';
  };

  const handleOpenSetupWizardReview = () => {
    setSetupWizardMode('review');
    setIsSetupWizardOpen(true);
  };

  const handleCloseSetupWizard = () => {
    if (setupWizardMode === 'review') {
      setIsSetupWizardOpen(false);
    } else {
      void handleSetupWizardComplete(items.length > 0);
    }
  };

  const handleSetupWizardComplete = async (_hasMovies?: boolean) => {
    const userKey = user?.id || user?.email || null;
    if (setupWizardMode === 'first-login' && userKey) {
      setCompletedInSessionUserId(userKey);
      markNotificationsAnnouncementSeen(userKey);
    }
    if (!user?.onboardingCompleted) {
      await markOnboardingCompleted(true);
    }
    setIsSetupWizardOpen(false);
  };

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const source = searchParams.get('source');
    const context = searchParams.get('context') || 'stremio_tv';

    if (source === 'stremio_tv_qr') {
      trackEvent('qr_landing_viewed', {
        source: 'stremio_tv_qr',
        context,
        alreadyLoggedIn: true,
      });
      showToast(
        'Connected from Stremio TV! Search or add movies below to watch on your TV.',
        'info'
      );
    } else if (
      source === 'notification_email' ||
      source === 'notification_telegram' ||
      source === 'notification_discord'
    ) {
      const channel = source.replace('notification_', '');
      trackEvent('notification_link_clicked', { channel, source });
    }
  }, [showToast]);

  useEffect(() => {
    systemService
      .getInfo()
      .then((info) => setManifestInfo(info))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash === '#settings') {
        setCurrentView('settings');
      } else if (window.location.hash === '#admin') {
        setCurrentView('admin');
      } else {
        setCurrentView('dashboard');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleOpenSettings = () => {
    setSettingsInitialTab('quality');
    setCurrentView('settings');
    window.location.hash = '#settings';
  };

  const handleBackFromSettings = () => {
    setCurrentView('dashboard');
    if (window.location.hash === '#settings') {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    }
  };

  const handleOpenAdmin = () => {
    setCurrentView('admin');
    window.location.hash = '#admin';
  };

  const handleBackFromAdmin = () => {
    setCurrentView('dashboard');
    if (window.location.hash === '#admin') {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    }
  };

  const [movieToDelete, setMovieToDelete] = useState<{
    id: string;
    name: string;
    poster?: string;
    year?: string | number;
  } | null>(null);
  const [isDeletingMovie, setIsDeletingMovie] = useState(false);

  const handleDeleteRequest = (id: string, name: string) => {
    const found = items.find((i) => i.id === id);
    setMovieToDelete({
      id,
      name,
      poster: found?.poster,
      year: found?.year,
    });
  };

  const handleConfirmDelete = async () => {
    if (!movieToDelete || isDeletingMovie) return;
    setIsDeletingMovie(true);
    try {
      await removeItem(movieToDelete.id, movieToDelete.name);
      setMovieToDelete(null);
    } finally {
      setIsDeletingMovie(false);
    }
  };

  const [isDeleteAccountOpen, setIsDeleteAccountOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const handleConfirmDeleteAccount = async () => {
    if (isDeletingAccount) return;
    setIsDeletingAccount(true);
    try {
      const res = await deleteAccount();
      if (res.success) {
        setIsDeleteAccountOpen(false);
        setCurrentView('dashboard');
      }
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const [filters, setFilters] = useState<DashboardFilterState>(DEFAULT_DASHBOARD_FILTERS);
  const [popularTab, setPopularTab] = useState<WatchlistTab>('all');
  const [popularFilters, setPopularFilters] = useState<DashboardFilterState>(
    DEFAULT_POPULAR_FILTERS
  );

  const mergedPopularItems = useMemo<PopularReleaseItem[]>(() => {
    const personalById = new Map((items || []).map((i) => [i.id, i]));
    return (popularItems || []).map((release) => {
      const personal = personalById.get(release.id);
      if (!personal) {
        return {
          ...release,
          isInWatchlist: false,
          customLists: [],
        };
      }
      return {
        ...release,
        isInWatchlist: true,
        customLists: Array.isArray(personal.customLists) ? personal.customLists : [],
        isWatched: Boolean(personal.isWatched),
        watchedAt: personal.watchedAt || null,
        computed: personal.computed ?? release.computed,
      };
    });
  }, [popularItems, items]);

  const isPopularMode = dashboardMode === 'popular';
  const activeTab: WatchlistTab = isPopularMode ? popularTab : currentTab;
  const activeFilters = isPopularMode ? popularFilters : filters;
  const activeStats = isPopularMode ? popularStats : stats;

  const updateFilter = <K extends keyof DashboardFilterState>(
    key: K,
    value: DashboardFilterState[K]
  ) => {
    if (isPopularMode) {
      setPopularFilters((prev) => ({ ...prev, [key]: value }));
    } else {
      setFilters((prev) => ({ ...prev, [key]: value }));
    }
    if (key === 'sortBy') {
      trackEvent('sort_changed', { sortBy: String(value) });
    }
  };

  const handleTabChange = (tab: typeof currentTab) => {
    if (isPopularMode) {
      setPopularTab(tab);
    } else {
      setCurrentTab(tab);
    }
    trackEvent('filter_tab_switched', { tab });
  };

  const filtered = filterWatchlistItems(isPopularMode ? mergedPopularItems : items, {
    currentTab: activeTab,
    activeCustomListId: isPopularMode ? null : activeCustomListId,
    selectedQuality: activeFilters.selectedQuality,
    selectedAudio: activeFilters.selectedAudio,
    includeWatchedInAll: activeFilters.includeWatchedInAll,
    searchQuery: activeFilters.searchQuery,
  });

  const sorted = sortWatchlistItems(filtered, activeFilters.sortBy);

  useEffect(() => {
    setCurrentPage(1);
  }, [dashboardMode, activeTab, activeCustomListId, activeFilters, itemsPerPage]);

  const hasActiveFilters =
    activeFilters.searchQuery !== '' ||
    (activeTab !== 'watched' && activeFilters.selectedQuality !== 'all') ||
    (activeTab !== 'watched' && activeFilters.selectedAudio !== 'all') ||
    activeFilters.sortBy !== (isPopularMode ? 'popularity_desc' : 'added_desc') ||
    (!isPopularMode && activeTab === 'all' && !activeFilters.includeWatchedInAll);

  const clearFilters = () => {
    if (isPopularMode) {
      setPopularFilters(DEFAULT_POPULAR_FILTERS);
    } else {
      setFilters(DEFAULT_DASHBOARD_FILTERS);
    }
  };

  const handleSwitchDashboardMode = (mode: DashboardMode) => {
    setDashboardMode(mode);
    setCurrentPage(1);
  };

  const handleQuickAddPopular = (movie: WatchlistItem) => {
    void quickAddPopularMovie(movie as PopularReleaseItem);
  };

  const handleTogglePopularList = (movie: WatchlistItem, listId: string) => {
    void togglePopularMovieList(movie as PopularReleaseItem, listId);
  };

  const totalPages = Math.max(1, Math.ceil(sorted.length / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedItems = sorted.slice(startIndex, startIndex + itemsPerPage);

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage);
    if (listTopRef.current) {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 300, behavior: 'smooth' });
    }
  };

  const activeList = customLists.find((l) => l.id === activeCustomListId);

  return {
    user,
    items,
    stats,
    currentTab,
    customLists,
    activeCustomListId,
    setActiveCustomListId,
    globalMinQuality,
    isWatchlistLoading: isWatchlistLoading || !isWatchlistHydrated,
    isInstallGuideOpen,
    setIsInstallGuideOpen,
    currentView,
    setCurrentView,
    handleOpenSettings,
    handleBackFromSettings,
    handleOpenAdmin,
    handleBackFromAdmin,
    isManageListsOpen,
    setIsManageListsOpen,
    isQrModalOpen,
    setIsQrModalOpen,
    manageListsTab,
    setManageListsTab,
    manifestInfo,
    currentPage,
    itemsPerPage,
    setItemsPerPage,
    totalPages,
    paginatedItems,
    handlePageChange,
    listTopRef,
    isBetaNoticeVisible,
    setIsBetaNoticeVisible,
    movieToDelete,
    setMovieToDelete,
    isDeletingMovie,
    handleDeleteRequest,
    handleConfirmDelete,
    isDeleteAccountOpen,
    setIsDeleteAccountOpen,
    isDeletingAccount,
    handleConfirmDeleteAccount,
    filters: activeFilters,
    updateFilter,
    handleTabChange,
    sorted,
    hasActiveFilters,
    clearFilters,
    dashboardMode,
    handleSwitchDashboardMode,
    activeTab,
    activeStats,
    popularStats,
    lastSyncedAt,
    isLoadingPopular,
    addingPopularIds,
    handleQuickAddPopular,
    handleTogglePopularList,
    activeList,
    adminKpis,
    isAdminUnlocked,
    isSetupWizardOpen,
    setupWizardMode,
    handleOpenSetupWizardReview,
    handleCloseSetupWizard,
    handleSetupWizardComplete,
    isNotificationsAnnouncementOpen,
    handleDismissNotificationsAnnouncement,
    handleOpenNotificationsSettings,
    settingsInitialTab,
  };
}
