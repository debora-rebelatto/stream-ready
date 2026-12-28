export interface KpiMetrics {
  totalUsers: number;
  activeUsers24h: number;
  activeUsers7d: number;
  activeUsers30d: number;
  totalWatchlistItems: number;
  totalTrackedItems?: number;
  readyWatchlistItems: number;
  waitingWatchlistItems: number;
  watchedWatchlistItems: number;
  avgMoviesPerUser: number;
  totalCustomLists: number;
}

export interface ServiceAdoptionMetrics {
  addon: {
    manifestCopiedCount: number;
    installClickedCount: number;
    qrScannedCount: number;
    activeAddonUsers30d?: number;
    tvUsers30d?: number;
    migratedTokenUsers30d?: number;
    legacyTokenUsers30d?: number;
  };
  watchedSync: {
    trackWatchlistUsers: number;
    trackWatchlistPercent: number;
    autoSyncUsers: number;
    autoSyncPercent: number;
    syncPreviouslyWatchedUsers: number;
    syncPreviouslyWatchedPercent: number;
  };
  quality: {
    quality1080pUsers: number;
    quality4kUsers: number;
    quality1080pPercent: number;
    quality4kPercent: number;
  };
  customLists: {
    usersWithCustomLists: number;
    curatedListAddedEvents: number;
  };
  notifications?: {
    enabledUsers: number;
    enabledPercent: number;
    emailUsers: number;
    telegramUsers: number;
    discordUsers: number;
    sentTotal: number;
    sentEmail: number;
    sentTelegram: number;
    sentDiscord: number;
    clickedTotal: number;
    clickedEmail: number;
    clickedTelegram: number;
    clickedDiscord: number;
  };
}

export interface TopMovieMetric {
  id: string;
  name: string;
  year?: string | number;
  releaseDate?: string | null;
  description?: string;
  genres?: string[];
  userCount: number;
  readyCount: number;
  poster?: string;
  bestQuality?: string;
}

export interface PollFeedbackMetric {
  option: string;
  count: number;
  percentage: number;
}

export interface PollCustomFeedback {
  customText: string;
  option?: string;
  createdAt?: string;
}

export interface EventBreakdownMetric {
  eventName: string;
  count: number;
}

export interface RecentEventMetric {
  eventName: string;
  createdAt: string;
  metadata?: Record<string, any>;
}

export interface DailySignupsPoint {
  date: string;
  newUsers: number;
  cumulativeUsers: number;
}

export interface DailyMoviesAddedPoint {
  date: string;
  total: number;
  search: number;
  recommendations: number;
  curated_list: number;
  manual: number;
}

export interface AdminAnalyticsData {
  kpis: KpiMetrics;
  serviceAdoption: ServiceAdoptionMetrics;
  topMovies: TopMovieMetric[];
  topUnreleasedMovies?: TopMovieMetric[];
  pollResults: {
    totalVotes: number;
    breakdown: PollFeedbackMetric[];
    customFeedback: PollCustomFeedback[];
  };
  eventsBreakdown: EventBreakdownMetric[];
  recentEvents: RecentEventMetric[];
  dailySignups?: DailySignupsPoint[];
  dailyMoviesAdded?: DailyMoviesAddedPoint[];
  generatedAt: string;
}
