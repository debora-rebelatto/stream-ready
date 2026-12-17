import type {
  WatchlistItem,
  WatchlistStats,
  StremioUser,
  AppSettings,
  ServerInfo,
  SearchMovieResult,
  CustomList,
  CuratedList,
  TopMovieMetric,
  NotificationChannel,
  NotificationPreferences,
  NotificationStatusResponse,
  TelegramLinkResponse,
  TestNotificationResponse,
} from '../models';
import { safeStorage } from './safeStorage';

/**
 * Purges any legacy Stremio credentials previously stored in browser storage.
 */
export function clearAuth(): void {
  try {
    localStorage.removeItem('stremioAuthKey');
    localStorage.removeItem('stremioEmail');
  } catch {
    // Ignore storage unavailability (SSR / private browsing)
  }
}

export function getAuthHeaders(): HeadersInit {
  let isOptOut = safeStorage.get('stremio_tracking_disabled') === 'true';
  const email = safeStorage.get('stremioEmail')?.toLowerCase().trim();
  const excluded = safeStorage.get('stremio_excluded_tracking_emails');
  if (email && excluded && excluded.toLowerCase().includes(email)) {
    isOptOut = true;
  }

  return {
    'Content-Type': 'application/json',
    ...(isOptOut ? { 'x-opt-out-tracking': 'true' } : {}),
  };
}

function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  return fetch(input, {
    credentials: 'include',
    ...init,
    headers: {
      ...getAuthHeaders(),
      ...(init.headers || {}),
    },
  });
}

export async function safeJsonParse<T = any>(
  res: Response | any,
  fallbackErrorMessage: string = 'Server response was invalid or empty'
): Promise<T> {
  if (typeof res.text !== 'function' && typeof res.json === 'function') {
    return res.json();
  }
  const text = typeof res.text === 'function' ? await res.text() : '';
  if (!text || !text.trim()) {
    if (!res.ok) {
      throw new Error(`Server returned status ${res.status}. Please check backend connection.`);
    }
    return {} as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(text.length < 120 ? text : fallbackErrorMessage);
  }
}

export const api = {
  async getAuthStatus(): Promise<{
    loggedIn: boolean;
    user?: StremioUser;
    adminVerified?: boolean;
    isUnauthorized?: boolean;
  }> {
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.status === 401) {
        return { loggedIn: false, isUnauthorized: true };
      }
      if (!res.ok) {
        return { loggedIn: false, isUnauthorized: false };
      }
      const data = await safeJsonParse(res, 'Invalid auth status response');
      return { ...data, isUnauthorized: false };
    } catch (err) {
      console.warn('Network error checking auth status:', err);
      return { loggedIn: false, isUnauthorized: false };
    }
  },

  async login(creds: { email?: string; password?: string; authKey?: string }): Promise<{
    success: boolean;
    user: StremioUser;
    error?: string;
  }> {
    const transientStatuses = new Set([502, 503, 504]);

    const sendLoginRequest = () =>
      apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(creds),
      });

    try {
      let res = await sendLoginRequest();
      if (transientStatuses.has(res.status)) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await new Promise<void>((resolve) => {
            timer = setTimeout(resolve, 400);
          });
        } finally {
          if (timer) clearTimeout(timer);
        }
        res = await sendLoginRequest();
      }

      const data = await safeJsonParse(res, 'Login failed: Invalid server response');
      if (!res.ok) {
        return {
          success: false,
          user: { email: '' },
          error:
            data?.error || `Server error (${res.status}): Please check that the server is running.`,
        };
      }
      return data;
    } catch (err: any) {
      return {
        success: false,
        user: { email: '' },
        error: err.message || 'Cannot connect to server. Please verify the server is running.',
      };
    }
  },

  async logout(): Promise<void> {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.warn('[Auth] Logout request failed:', err);
    }
    clearAuth();
  },

  async deleteAccount(): Promise<{ success: boolean; message?: string; error?: string }> {
    const res = await apiFetch('/api/auth/account', { method: 'DELETE' });
    return res.json();
  },

  async installToAccount(): Promise<{ success: boolean; message?: string; error?: string }> {
    const res = await apiFetch('/api/auth/install-account', { method: 'POST' });
    return res.json();
  },

  async getItems(filter?: 'ready' | 'pending'): Promise<{
    items: WatchlistItem[];
    stats: WatchlistStats;
    requireAuth: boolean;
  }> {
    const q = filter ? `?filter=${filter}` : '';
    const res = await apiFetch(`/api/items${q}`);
    return res.json();
  },

  async searchMovies(query: string): Promise<SearchMovieResult[]> {
    if (!query.trim()) return [];
    const res = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`);
    return res.json();
  },

  async getTopMovies(limit: number = 3): Promise<TopMovieMetric[]> {
    try {
      const res = await apiFetch(`/api/top-movies?limit=${limit}`);
      const data = await safeJsonParse(res, 'Failed to fetch top movies');
      return Array.isArray(data?.movies) ? data.movies : [];
    } catch (err) {
      console.warn('Failed to fetch top movies:', err);
      return [];
    }
  },

  async addItem(
    id: string,
    type: string = 'movie'
  ): Promise<{
    success: boolean;
    item: WatchlistItem;
    stats?: WatchlistStats;
    error?: string;
    message?: string;
  }> {
    const res = await apiFetch('/api/items', {
      method: 'POST',
      body: JSON.stringify({ id, type }),
    });
    return res.json();
  },

  async deleteItem(id: string): Promise<{ success: boolean; stats: WatchlistStats }> {
    const res = await apiFetch(`/api/items/${id}`, { method: 'DELETE' });
    return res.json();
  },

  async setWatched(
    id: string,
    watched: boolean
  ): Promise<{
    success?: boolean;
    item?: WatchlistItem;
    stats?: WatchlistStats;
    error?: string;
    code?: string;
  }> {
    const res = await apiFetch(`/api/items/${id}/watched`, {
      method: 'POST',
      body: JSON.stringify({ watched }),
    });
    return safeJsonParse(res, 'Failed to update watched status.');
  },

  async syncWatchedFromStremio(): Promise<{
    success: boolean;
    result: { count: number; newlyMarked: number; newlyAdded: number; totalWatched: number };
    items: WatchlistItem[];
    stats: WatchlistStats;
  }> {
    const res = await apiFetch('/api/items/sync-watched', { method: 'POST' });
    return res.json();
  },

  async recheckSingle(id: string): Promise<{
    success: boolean;
    item: WatchlistItem;
    becameReady: boolean;
    stats?: WatchlistStats;
  }> {
    const res = await apiFetch(`/api/check/${id}`, { method: 'POST' });
    return res.json();
  },

  async recheckAll(forceAll = false): Promise<{
    success: boolean;
    checkedCount: number;
    newlyReady: number;
    stats: WatchlistStats;
  }> {
    const res = await apiFetch('/api/check-all', {
      method: 'POST',
      body: JSON.stringify({ forceAll }),
    });
    return res.json();
  },

  async getSettings(): Promise<AppSettings> {
    const res = await apiFetch('/api/settings');
    return res.json();
  },

  async saveSettings(settings: Partial<AppSettings>): Promise<{
    success: boolean;
    settings: AppSettings;
    items?: WatchlistItem[];
    stats?: WatchlistStats;
  }> {
    const res = await apiFetch('/api/settings', {
      method: 'POST',
      body: JSON.stringify(settings),
    });
    return res.json();
  },

  async getInfo(): Promise<ServerInfo> {
    const res = await apiFetch('/api/info');
    return res.json();
  },

  async exportBackup(): Promise<WatchlistItem[]> {
    const res = await apiFetch('/api/export');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Failed to export backup (${res.status})`);
    }
    return res.json();
  },

  async importBackup(
    items: WatchlistItem[]
  ): Promise<{ success: boolean; addedCount: number; stats: WatchlistStats }> {
    const res = await apiFetch('/api/import', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    return res.json();
  },

  async getCustomLists(): Promise<{ success: boolean; lists: CustomList[] }> {
    const res = await apiFetch('/api/lists');
    return res.json();
  },

  async createCustomList(
    name: string,
    emoji = ''
  ): Promise<{ success: boolean; list: CustomList; error?: string }> {
    const res = await apiFetch('/api/lists', {
      method: 'POST',
      body: JSON.stringify({ name, emoji }),
    });
    return res.json();
  },

  async updateCustomList(
    id: string,
    name: string,
    emoji?: string
  ): Promise<{ success: boolean; list: CustomList; error?: string }> {
    const res = await apiFetch(`/api/lists/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name, emoji }),
    });
    return res.json();
  },

  async deleteCustomList(id: string): Promise<{
    success: boolean;
    deletedItemsCount?: number;
    deletedItemIds?: string[];
    stats?: WatchlistStats;
    error?: string;
  }> {
    const res = await apiFetch(`/api/lists/${id}`, { method: 'DELETE' });
    return res.json();
  },

  async setItemCustomLists(
    id: string,
    listIds: string[]
  ): Promise<{ success: boolean; item: WatchlistItem; error?: string }> {
    const res = await apiFetch(`/api/items/${id}/lists`, {
      method: 'POST',
      body: JSON.stringify({ listIds }),
    });
    return res.json();
  },

  async getCuratedLists(): Promise<{ success: boolean; lists: CuratedList[]; error?: string }> {
    try {
      const res = await apiFetch('/api/curated-lists');
      const text = await res.text();
      return text ? JSON.parse(text) : { success: false, lists: [] };
    } catch {
      return { success: false, lists: [] };
    }
  },

  async addCuratedList(id: string): Promise<{
    success: boolean;
    list?: CustomList;
    addedMoviesCount?: number;
    existingMoviesCount?: number;
    error?: string;
  }> {
    try {
      const res = await apiFetch(`/api/curated-lists/${encodeURIComponent(id)}/add`, {
        method: 'POST',
      });
      const text = await res.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        return {
          success: false,
          error: `Server returned an invalid response (${res.status}). Please check server logs.`,
        };
      }
      if (!res.ok) {
        return {
          success: false,
          error: data.error || `Server returned ${res.status}. Please check server connection.`,
        };
      }
      return data;
    } catch (err: any) {
      return {
        success: false,
        error: err.message?.includes('JSON')
          ? 'Cannot connect to backend server. Please verify the server is running on port 7000.'
          : err.message || 'Error connecting to server.',
      };
    }
  },

  async submitPollVote(
    option: string,
    customText?: string
  ): Promise<{ success: boolean; vote?: any; error?: string }> {
    try {
      const res = await apiFetch('/api/poll/vote', {
        method: 'POST',
        body: JSON.stringify({ option, customText }),
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err.message || 'Error submitting vote' };
    }
  },

  async getPollStatus(): Promise<{ hasVoted: boolean; vote?: any }> {
    try {
      const res = await apiFetch('/api/poll/status');
      return await res.json();
    } catch {
      return { hasVoted: false };
    }
  },

  async getNotificationStatus(): Promise<NotificationStatusResponse> {
    const res = await apiFetch('/api/notifications/status');
    const data = await safeJsonParse(res, 'Failed to load notification settings');
    if (!res.ok) {
      throw new Error(data?.error || `Failed to load notification settings (${res.status})`);
    }
    return data;
  },

  async saveNotificationSettings(
    settings: Partial<NotificationPreferences>
  ): Promise<{ success: boolean; error?: string } & Partial<NotificationStatusResponse>> {
    const res = await apiFetch('/api/notifications/settings', {
      method: 'POST',
      body: JSON.stringify(settings),
    });
    const data = await safeJsonParse(res, 'Failed to save notification settings');
    if (!res.ok) {
      throw new Error(data?.error || `Failed to save notification settings (${res.status})`);
    }
    return data;
  },

  async testNotification(channel: NotificationChannel): Promise<TestNotificationResponse> {
    const res = await apiFetch('/api/notifications/test', {
      method: 'POST',
      body: JSON.stringify({ channel }),
    });
    const data = await safeJsonParse<TestNotificationResponse>(
      res,
      'Failed to send test notification'
    );
    if (!res.ok && !data?.error) {
      return { success: false, channel, error: `Test failed (${res.status})` };
    }
    return data;
  },

  async createTelegramLink(): Promise<TelegramLinkResponse> {
    const res = await apiFetch('/api/notifications/telegram/link', { method: 'POST' });
    const data = await safeJsonParse<TelegramLinkResponse>(
      res,
      'Failed to create Telegram link'
    );
    if (!res.ok) {
      throw new Error(data?.error || `Failed to create Telegram link (${res.status})`);
    }
    return data;
  },

  async unlinkTelegram(): Promise<
    { success: boolean; error?: string } & Partial<NotificationStatusResponse>
  > {
    const res = await apiFetch('/api/notifications/telegram/unlink', { method: 'POST' });
    const data = await safeJsonParse(res, 'Failed to unlink Telegram');
    if (!res.ok) {
      throw new Error(data?.error || `Failed to unlink Telegram (${res.status})`);
    }
    return data;
  },
};
