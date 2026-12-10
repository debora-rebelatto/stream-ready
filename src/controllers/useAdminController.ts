import { useState, useEffect, useCallback } from 'react';
import { adminService, AdminStepUpRequiredError } from '../services/adminService';
import type { AdminAnalyticsData } from '../models';

export type AdminTab = 'overview' | 'adoption' | 'movies' | 'feedback';
export type AdminTimeRange = '7d' | '30d' | 'all';

export interface UseAdminControllerProps {
  onBack?: () => void;
}

export function useAdminController({ onBack }: UseAdminControllerProps = {}) {
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<AdminTimeRange>('all');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [requiresPassphrase, setRequiresPassphrase] = useState<boolean>(true);
  const [requiresTotp, setRequiresTotp] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const loadData = useCallback(async (range: AdminTimeRange) => {
    setIsLoading(true);
    setError(null);
    try {
      const status = await adminService.getStatus();
      setRequiresPassphrase(status.requiresPassphrase);
      setRequiresTotp(status.requiresTotp);
      if (!status.isUnlocked) {
        setIsLocked(true);
        setData(null);
        return;
      }

      setIsLocked(false);
      const analytics = await adminService.fetchAnalytics(range);
      setData(analytics);
    } catch (err: any) {
      if (err instanceof AdminStepUpRequiredError || err?.code === 'ADMIN_STEP_UP_REQUIRED') {
        setIsLocked(true);
        setRequiresPassphrase(Boolean(err.requiresPassphrase));
        setRequiresTotp(Boolean(err.requiresTotp));
        setData(null);
      } else {
        setError(err.message || 'Failed to load admin analytics');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(timeRange);
  }, [loadData, timeRange]);

  const handleRefresh = async () => {
    await loadData(timeRange);
  };

  const handleVerifyStepUp = async (payload: { secret?: string; totpCode?: string }) => {
    setIsVerifying(true);
    setVerifyError(null);
    try {
      await adminService.verifyStepUp(payload);
      setIsLocked(false);
      await loadData(timeRange);
      return true;
    } catch (err: any) {
      setVerifyError(err.message || 'Verification failed');
      return false;
    } finally {
      setIsVerifying(false);
    }
  };

  const handleLockAdmin = async () => {
    try {
      await adminService.lock();
    } finally {
      setData(null);
      setIsLocked(true);
      setVerifyError(null);
    }
  };

  return {
    data,
    isLoading,
    error,
    timeRange,
    setTimeRange,
    activeTab,
    setActiveTab,
    isLocked,
    requiresPassphrase,
    requiresTotp,
    isVerifying,
    verifyError,
    handleVerifyStepUp,
    handleLockAdmin,
    handleRefresh,
    onBack,
  };
}
