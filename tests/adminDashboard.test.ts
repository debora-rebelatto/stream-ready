import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { adminService } from '../src/services/adminService';
import {
  AdminDashboardBanner,
  AdminKpiGrid,
  DailySignupsChart,
  DailyMoviesAddedChart,
  NotificationAnalyticsCard,
  ServiceAdoptionCard,
  TopMoviesTable,
  TopUnreleasedMoviesCard,
  TopThreeMoviesCard,
  PollFeedbackCard,
  EventActivityFeed,
} from '../src/components/admin';
import { AdminDashboardView } from '../src/views/AdminDashboardView';
import type { AdminAnalyticsData } from '../src/models';

describe('Admin Analytics Dashboard Components', () => {
  const mockAnalyticsData: AdminAnalyticsData = {
    kpis: {
      totalUsers: 42,
      activeUsers24h: 12,
      activeUsers7d: 25,
      activeUsers30d: 38,
      totalWatchlistItems: 150,
      readyWatchlistItems: 90,
      waitingWatchlistItems: 40,
      watchedWatchlistItems: 20,
      avgMoviesPerUser: 3.6,
      totalCustomLists: 14,
    },
    serviceAdoption: {
      addon: {
        manifestCopiedCount: 30,
        installClickedCount: 22,
        qrScannedCount: 15,
      },
      watchedSync: {
        trackWatchlistUsers: 35,
        trackWatchlistPercent: 83,
        autoSyncUsers: 28,
        autoSyncPercent: 67,
        syncPreviouslyWatchedUsers: 10,
        syncPreviouslyWatchedPercent: 24,
      },
      quality: {
        quality1080pUsers: 30,
        quality4kUsers: 12,
        quality1080pPercent: 71,
        quality4kPercent: 29,
      },
      customLists: {
        usersWithCustomLists: 18,
        curatedListAddedEvents: 25,
      },
      notifications: {
        enabledUsers: 21,
        enabledPercent: 50,
        emailUsers: 14,
        telegramUsers: 5,
        discordUsers: 4,
        sentTotal: 80,
        sentEmail: 50,
        sentTelegram: 20,
        sentDiscord: 10,
        clickedTotal: 24,
        clickedEmail: 15,
        clickedTelegram: 6,
        clickedDiscord: 3,
      },
    },
    topMovies: [
      {
        id: 'tt0111161',
        name: 'The Shawshank Redemption',
        year: 1994,
        userCount: 15,
        readyCount: 15,
        poster: 'https://example.com/poster.jpg',
      },
    ],
    topUnreleasedMovies: [
      {
        id: 'tt9000001',
        name: 'The Odyssey',
        year: 2027,
        releaseDate: '2027-07-17',
        userCount: 28,
        readyCount: 0,
        bestQuality: 'Unreleased',
      },
    ],
    pollResults: {
      totalVotes: 30,
      breakdown: [{ option: 'Discord Notifications', count: 18, percentage: 60 }],
      customFeedback: [{ customText: 'Great app!', createdAt: '2026-11-17T00:00:00Z' }],
    },
    eventsBreakdown: [{ eventName: 'movie_added', count: 120 }],
    recentEvents: [{ eventName: 'movie_added', createdAt: '2026-11-17T12:00:00Z' }],
    dailySignups: [
      { date: '2026-11-16', newUsers: 3, cumulativeUsers: 38 },
      { date: '2026-11-17', newUsers: 4, cumulativeUsers: 42 },
    ],
    dailyMoviesAdded: [
      { date: '2026-11-16', total: 10, search: 5, recommendations: 1, curated_list: 3, manual: 1 },
      { date: '2026-11-17', total: 15, search: 8, recommendations: 2, curated_list: 4, manual: 1 },
    ],
    generatedAt: '2026-11-17T18:00:00Z',
  };

  test('AdminDashboardBanner renders a single consolidated banner for both locked and unlocked states', () => {
    const onOpenAdmin = jest.fn();
    const onOpenDesignSystem = jest.fn();

    const lockedHtml = renderToStaticMarkup(
      React.createElement(AdminDashboardBanner, {
        isUnlocked: false,
        kpis: mockAnalyticsData.kpis,
        onOpenAdmin,
        onOpenDesignSystem,
      })
    );
    expect(lockedHtml).toContain('Admin Analytics &amp; Service Adoption');
    expect(lockedHtml).toContain('Design System');
    expect(lockedHtml).toContain('Unlock Admin Analytics');
    expect(lockedHtml).not.toContain('Open Admin Dashboard');
    expect(lockedHtml).not.toContain('Total Users');
    // Only one rounded-2xl banner card is rendered (no duplicate stacked banner)
    expect(lockedHtml.match(/rounded-2xl/g)).toHaveLength(1);
    expect(lockedHtml.match(/Admin Analytics &amp; Service Adoption/g)).toHaveLength(1);

    const unlockedNoKpisHtml = renderToStaticMarkup(
      React.createElement(AdminDashboardBanner, {
        isUnlocked: true,
        kpis: null,
        onOpenAdmin,
        onOpenDesignSystem,
      })
    );
    expect(unlockedNoKpisHtml.match(/rounded-2xl/g)).toHaveLength(1);
    expect(unlockedNoKpisHtml).toContain('Open Admin Dashboard');
    expect(unlockedNoKpisHtml).not.toContain('Unlock Admin Analytics');

    const unlockedHtml = renderToStaticMarkup(
      React.createElement(AdminDashboardBanner, {
        isUnlocked: true,
        kpis: mockAnalyticsData.kpis,
        onOpenAdmin,
        onOpenDesignSystem,
      })
    );
    expect(unlockedHtml).toContain('Admin Analytics &amp; Service Adoption');
    expect(unlockedHtml).toContain('Design System');
    expect(unlockedHtml).toContain('Open Admin Dashboard');
    expect(unlockedHtml).not.toContain('Unlock Admin Analytics');
    expect(unlockedHtml).toContain('Total Users');
    // 1 banner card + 6 KPI StatCards
    expect(unlockedHtml.match(/rounded-2xl/g)).toHaveLength(7);
  });

  test('AdminKpiGrid instantiates and renders KPI values', () => {
    const el = React.createElement(AdminKpiGrid, { kpis: mockAnalyticsData.kpis });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.kpis.totalUsers).toBe(42);
    expect(el.props.kpis.readyWatchlistItems).toBe(90);
  });

  test('DailySignupsChart renders daily signup bars, summary metrics, and empty state', () => {
    const html = renderToStaticMarkup(
      React.createElement(DailySignupsChart, {
        data: mockAnalyticsData.dailySignups,
      })
    );
    expect(html).toContain('Daily New Accounts');
    expect(html).toContain('Today:');
    expect(html).toContain('Period:');
    expect(html).toContain('Peak:');
    expect(html).toContain('Nov 16');
    expect(html).toContain('Nov 17');

    const emptyHtml = renderToStaticMarkup(
      React.createElement(DailySignupsChart, { data: [] })
    );
    expect(emptyHtml).toContain('No new accounts created during this period.');
  });

  test('DailyMoviesAddedChart renders stacked source bars, legend, and empty state', () => {
    const html = renderToStaticMarkup(
      React.createElement(DailyMoviesAddedChart, {
        data: mockAnalyticsData.dailyMoviesAdded,
      })
    );
    expect(html).toContain('Daily Movies Added by Analytics Source');
    expect(html).toContain('search');
    expect(html).toContain('recommendations');
    expect(html).toContain('curated_list');
    expect(html).toContain('manual');
    expect(html).toContain('Nov 16');
    expect(html).toContain('Nov 17');

    const emptyHtml = renderToStaticMarkup(
      React.createElement(DailyMoviesAddedChart, { data: [] })
    );
    expect(emptyHtml).toContain('No movies added during this period.');
  });

  test('ServiceAdoptionCard instantiates with addon and sync metrics', () => {
    const el = React.createElement(ServiceAdoptionCard, { adoption: mockAnalyticsData.serviceAdoption });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.adoption.addon.manifestCopiedCount).toBe(30);
    expect(el.props.adoption.watchedSync.trackWatchlistPercent).toBe(83);
  });

  test('TopMoviesTable renders community movie list with QualityStatusBadge', () => {
    const el = React.createElement(TopMoviesTable, { movies: mockAnalyticsData.topMovies });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.movies).toHaveLength(1);
    expect(el.props.movies[0].name).toBe('The Shawshank Redemption');

    const html = renderToStaticMarkup(el);
    expect(html).toContain('Ready');
    expect(html).not.toContain('%');
    expect(html).not.toContain('15/15');

    // Also test waiting for release status
    const waitingHtml = renderToStaticMarkup(
      React.createElement(TopMoviesTable, {
        movies: [{ ...mockAnalyticsData.topMovies[0], readyCount: 0 }],
      })
    );
    expect(waitingHtml).toContain('Waiting for Release');
  });

  test('TopThreeMoviesCard instantiates with top 3 movies podium', () => {
    const multiMovies = [
      { id: 'tt1', name: 'Movie 1', year: 2024, userCount: 20, readyCount: 18, description: 'Epic space journey' },
      { id: 'tt2', name: 'Movie 2', year: 2023, userCount: 15, readyCount: 10, description: 'Detective thriller' },
      { id: 'tt3', name: 'Movie 3', year: 2022, userCount: 10, readyCount: 0 },
      { id: 'tt4', name: 'Movie 4', year: 2021, userCount: 5, readyCount: 2 },
    ];
    const el = React.createElement(TopThreeMoviesCard, { movies: multiMovies });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.movies).toHaveLength(4);

    const emptyEl = React.createElement(TopThreeMoviesCard, { movies: [] });
    expect(React.isValidElement(emptyEl)).toBe(true);
  });

  test('TopThreeMoviesCard hides user count for non-admin and displays description instead of imdb id', () => {
    const movies = [
      {
        id: 'tt9876543',
        name: 'Inception',
        year: 2010,
        userCount: 99,
        readyCount: 80,
        description: 'A thief who steals corporate secrets through dream-sharing.',
      },
    ];

    // Non-admin view (default)
    const nonAdminHtml = renderToStaticMarkup(
      React.createElement(TopThreeMoviesCard, { movies, isAdmin: false })
    );
    expect(nonAdminHtml).toContain('Inception');
    expect(nonAdminHtml).toContain('A thief who steals corporate secrets through dream-sharing.');
    expect(nonAdminHtml).not.toContain('tt9876543');
    expect(nonAdminHtml).not.toContain('99 users');

    // Admin view
    const adminHtml = renderToStaticMarkup(
      React.createElement(TopThreeMoviesCard, { movies, isAdmin: true })
    );
    expect(adminHtml).toContain('Inception');
    expect(adminHtml).toContain('A thief who steals corporate secrets through dream-sharing.');
    expect(adminHtml).not.toContain('tt9876543');
    expect(adminHtml).toContain('99 users');
  });

  test('PollFeedbackCard renders poll breakdown and feedback', () => {
    const el = React.createElement(PollFeedbackCard, {
      totalVotes: mockAnalyticsData.pollResults.totalVotes,
      breakdown: mockAnalyticsData.pollResults.breakdown,
      customFeedback: mockAnalyticsData.pollResults.customFeedback,
    });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.totalVotes).toBe(30);
  });

  test('EventActivityFeed renders event breakdown and live stream', () => {
    const el = React.createElement(EventActivityFeed, {
      eventsBreakdown: mockAnalyticsData.eventsBreakdown,
      recentEvents: mockAnalyticsData.recentEvents,
    });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.eventsBreakdown).toHaveLength(1);
  });

  test('EventActivityFeed handles empty events breakdown and feed gracefully', () => {
    const el = React.createElement(EventActivityFeed, {
      eventsBreakdown: [],
      recentEvents: [],
    });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.eventsBreakdown).toEqual([]);
    expect(el.props.recentEvents).toEqual([]);
  });

  test('TopUnreleasedMoviesCard renders ranked unreleased movies, expected release date, and empty state', () => {
    const html = renderToStaticMarkup(
      React.createElement(TopUnreleasedMoviesCard, {
        movies: mockAnalyticsData.topUnreleasedMovies,
      })
    );
    expect(html).toContain('Most Tracked Unreleased Movies');
    expect(html).toContain('The Odyssey');
    expect(html).toContain('Jul 17, 2027');
    expect(html).toContain('28');
    expect(html).toContain('Unreleased');

    const emptyHtml = renderToStaticMarkup(
      React.createElement(TopUnreleasedMoviesCard, { movies: [] })
    );
    expect(emptyHtml).toContain(
      'No unreleased movies are currently tracked across user watchlists.'
    );
  });

  test('NotificationAnalyticsCard renders full-width notification channels and CTR metrics', () => {
    const html = renderToStaticMarkup(
      React.createElement(NotificationAnalyticsCard, {
        notifications: mockAnalyticsData.serviceAdoption.notifications!,
      })
    );
    expect(html).toContain('Automated Notifications &amp; Email Analytics');
    expect(html).toContain('Email (SMTP)');
    expect(html).toContain('Telegram Bot');
    expect(html).toContain('Discord Webhook');
    expect(html).toContain('30% CTR');
  });

  test('4-card telemetry and community grid renders 4 direct section cards when asGridItems is true', () => {
    const gridHtml = renderToStaticMarkup(
      React.createElement(
        'div',
        { className: 'grid grid-cols-1 md:grid-cols-2 gap-6' },
        React.createElement(EventActivityFeed, {
          eventsBreakdown: mockAnalyticsData.eventsBreakdown,
          recentEvents: mockAnalyticsData.recentEvents,
          asGridItems: true,
        }),
        React.createElement(PollFeedbackCard, {
          totalVotes: mockAnalyticsData.pollResults.totalVotes,
          breakdown: mockAnalyticsData.pollResults.breakdown,
          customFeedback: mockAnalyticsData.pollResults.customFeedback,
          asGridItems: true,
        })
      )
    );

    expect(gridHtml).toContain('Telemetry Events Breakdown');
    expect(gridHtml).toContain('Live Event Feed');
    expect(gridHtml).toContain('Community Roadmap Poll');
    expect(gridHtml).toContain('User Suggestions &amp; Ideas');
    expect(gridHtml.match(/<section/g)).toHaveLength(4);
  });

  test('AdminDashboardView gives DailySignupsChart, DailyMoviesAddedChart, and NotificationAnalyticsCard dedicated rows and mounts TopUnreleasedMoviesCard', () => {
    const viewSource = fs.readFileSync(
      path.join(__dirname, '../src/views/AdminDashboardView.tsx'),
      'utf8'
    );
    expect(viewSource).not.toMatch(/xl:grid-cols-2[\s\S]{0,160}<DailySignupsChart/);
    expect(viewSource).not.toMatch(/xl:grid-cols-2[\s\S]{0,160}<NotificationAnalyticsCard/);
    expect(viewSource).toContain('<DailySignupsChart');
    expect(viewSource).toContain('<DailyMoviesAddedChart');
    expect(viewSource).toContain('<NotificationAnalyticsCard');
    expect(viewSource).toContain('<TopUnreleasedMoviesCard');
    expect(viewSource).toMatch(/<EventActivityFeed[\s\S]*?asGridItems/);
    expect(viewSource).toMatch(/<PollFeedbackCard[\s\S]*?asGridItems/);
  });

  test('AdminDashboardView instantiates with onBack callback', () => {
    const onBackMock = jest.fn();
    const el = React.createElement(AdminDashboardView, { onBack: onBackMock });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.onBack).toBe(onBackMock);
  });

  describe('adminService', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
      global.fetch = originalFetch;
    });

    test('fetchAnalytics calls /api/admin/analytics and returns typed data', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ success: true, analytics: mockAnalyticsData }),
      });

      const result = await adminService.fetchAnalytics('7d');
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/admin/analytics?range=7d',
        expect.objectContaining({ method: 'GET' })
      );
      expect(result.kpis.totalUsers).toBe(42);
    });

    test('fetchAnalytics throws clean error on 403 Forbidden', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 403,
      });

      await expect(adminService.fetchAnalytics('all')).rejects.toThrow(
        /Access denied: You must be an administrator/
      );
    });
  });
});
