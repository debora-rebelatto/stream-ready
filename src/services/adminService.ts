import { getAuthHeaders, safeJsonParse } from '../utils/httpClient';
import type { AdminAnalyticsData } from '../models';

export interface AdminAuthStatus {
  isAdmin: boolean;
  isUnlocked: boolean;
  requiresPassphrase: boolean;
  requiresTotp: boolean;
  configured: boolean;
}

export class AdminStepUpRequiredError extends Error {
  code = 'ADMIN_STEP_UP_REQUIRED';
  requiresPassphrase: boolean;
  requiresTotp: boolean;

  constructor(message: string, requiresPassphrase = true, requiresTotp = false) {
    super(message);
    this.name = 'AdminStepUpRequiredError';
    this.requiresPassphrase = requiresPassphrase;
    this.requiresTotp = requiresTotp;
  }
}

export const adminService = {
  async getStatus(): Promise<AdminAuthStatus> {
    const res = await fetch('/api/admin/status', {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      return {
        isAdmin: false,
        isUnlocked: false,
        requiresPassphrase: false,
        requiresTotp: false,
        configured: false,
      };
    }
    const data = await safeJsonParse(res, 'Failed to fetch admin status');
    return {
      isAdmin: Boolean(data?.isAdmin),
      isUnlocked: Boolean(data?.isUnlocked),
      requiresPassphrase: Boolean(data?.requiresPassphrase),
      requiresTotp: Boolean(data?.requiresTotp),
      configured: Boolean(data?.configured),
    };
  },

  async verifyStepUp(payload: { secret?: string; totpCode?: string }): Promise<{
    success: boolean;
    isUnlocked: boolean;
    error?: string;
  }> {
    const res = await fetch('/api/admin/verify', {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await safeJsonParse(res, 'Admin verification failed');
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || `Admin verification failed (${res.status})`);
    }
    return { success: true, isUnlocked: Boolean(data.isUnlocked) };
  },

  async lock(): Promise<void> {
    await fetch('/api/admin/lock', {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
  },

  /**
   * Fetches aggregated admin analytics including service adoption funnels,
   * active user counts, feature usage, and top community movies.
   */
  async fetchAnalytics(timeRange: '7d' | '30d' | 'all' = 'all'): Promise<AdminAnalyticsData> {
    const res = await fetch(`/api/admin/analytics?range=${encodeURIComponent(timeRange)}`, {
      method: 'GET',
      credentials: 'include',
      headers: getAuthHeaders(),
    });

    if (!res.ok) {
      const data = await safeJsonParse(res, '').catch(() => ({}));
      if (res.status === 403 && data?.code === 'ADMIN_STEP_UP_REQUIRED') {
        throw new AdminStepUpRequiredError(
          data.error || 'Admin step-up verification required.',
          Boolean(data.requiresPassphrase),
          Boolean(data.requiresTotp)
        );
      }
      if (res.status === 403) {
        throw new Error(
          data?.error || 'Access denied: You must be an administrator to view this dashboard.'
        );
      }
      throw new Error(data?.error || `Failed to load admin analytics (Status: ${res.status})`);
    }

    const data = await safeJsonParse(res, 'Failed to retrieve analytics data');
    if (!data.success || !data.analytics) {
      throw new Error(data.error || 'Failed to retrieve analytics data');
    }

    return data.analytics as AdminAnalyticsData;
  },
};
