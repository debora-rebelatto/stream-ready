import React from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Palette,
  Shield,
  Lock,
} from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { useAdminController, type AdminTimeRange } from '../controllers/useAdminController';
import { Button, LoadingState } from '../components';
import {
  AdminKpiGrid,
  AdminUnlockCard,
  DailySignupsChart,
  DailyMoviesAddedChart,
  ServiceAdoptionCard,
  NotificationAnalyticsCard,
  TopMoviesTable,
  TopThreeMoviesCard,
  PollFeedbackCard,
  EventActivityFeed,
} from '../components/admin';

export interface AdminDashboardViewProps {
  onBack: () => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({ onBack }) => {
  const navigate = useNavigate();
  const {
    data,
    isLoading,
    error,
    timeRange,
    setTimeRange,
    isLocked,
    requiresPassphrase,
    requiresTotp,
    isVerifying,
    verifyError,
    handleVerifyStepUp,
    handleLockAdmin,
    handleRefresh,
  } = useAdminController({ onBack });

  const timeRanges: Array<{ id: AdminTimeRange; label: string }> = [
    { id: '7d', label: 'Last 7 Days' },
    { id: '30d', label: 'Last 30 Days' },
    { id: 'all', label: 'All Time' },
  ];

  return (
    <div className="min-h-screen bg-[#08090c] text-[#f4f1ea] flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-[#08090c]/88 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              onClick={onBack}
              icon={<ArrowLeft size={16} />}
              className="text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.06]"
              aria-label="Back to Watchlist"
              title="Back to Watchlist"
            />
            <div className="h-5 w-px bg-white/10" />
            <div className="flex items-center gap-2.5">
              <Shield size={17} aria-hidden="true" className="text-amber-300 shrink-0" />
              <h1 className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[#f4f1ea]">
                Admin Analytics &amp; Adoption
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Time range selector */}
            <div
              role="group"
              aria-label="Analytics time range"
              className="hidden sm:flex items-center bg-[#0e1015] border border-white/10 rounded-xl p-0.5"
            >
              {timeRanges.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={timeRange === r.id}
                  onClick={() => setTimeRange(r.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-[background-color,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 ${
                    timeRange === r.id
                      ? 'bg-[#f4f1ea] text-[#08090c] font-semibold'
                      : 'text-[#9e9b93] hover:text-[#f4f1ea]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigate({ to: '/design-system' });
              }}
              icon={<Palette size={14} className="text-[#9e9b93]" />}
              className="bg-transparent hover:bg-white/[0.06] border-white/12 text-[#d6d3cb] hover:text-[#f4f1ea]"
              title="Open Design System"
            >
              <span className="hidden sm:inline">Design System</span>
            </Button>

            {!isLocked && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLockAdmin}
                  icon={<Lock size={14} />}
                  className="bg-transparent hover:bg-white/[0.06] border-white/12 text-[#d6d3cb] hover:text-[#f4f1ea]"
                  title="Lock Admin Session"
                >
                  <span className="hidden sm:inline">Lock</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRefresh}
                  isLoading={isLoading}
                  icon={<RefreshCw size={14} />}
                  className="bg-transparent hover:bg-white/[0.06] border-white/12 text-[#d6d3cb] hover:text-[#f4f1ea]"
                  title="Refresh Analytics"
                >
                  <span className="hidden sm:inline">Refresh</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {!isLocked && (
          <div
            role="group"
            aria-label="Analytics time range"
            className="sm:hidden grid grid-cols-3 bg-[#0e1015] border border-white/10 rounded-xl p-1"
          >
            {timeRanges.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={timeRange === r.id}
                onClick={() => setTimeRange(r.id)}
                className={`py-1.5 text-xs font-medium rounded-lg transition-[background-color,color] duration-150 cursor-pointer ${
                  timeRange === r.id
                    ? 'bg-[#f4f1ea] text-[#08090c] font-semibold'
                    : 'text-[#9e9b93] hover:text-[#f4f1ea]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {isLoading && !data && !isLocked && (
          <LoadingState title="Loading platform analytics and telemetry…" />
        )}

        {isLocked && (
          <AdminUnlockCard
            requiresPassphrase={requiresPassphrase}
            requiresTotp={requiresTotp}
            isVerifying={isVerifying}
            error={verifyError}
            onVerify={handleVerifyStepUp}
            onBack={onBack}
          />
        )}

        {!isLocked && error && !data && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300"
          >
            {error}
          </div>
        )}

        {!isLocked && data && (
          <div className="space-y-6 animate-in fade-in duration-150 motion-reduce:animate-none">
            <AdminKpiGrid kpis={data.kpis} />

            {/* Charts side by side on large screens for tighter executive scan */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <DailySignupsChart data={data.dailySignups} />
              <DailyMoviesAddedChart data={data.dailyMoviesAdded} />
            </div>

            <TopThreeMoviesCard movies={data.topMovies} />

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <ServiceAdoptionCard adoption={data.serviceAdoption} />
              {data.serviceAdoption.notifications && (
                <NotificationAnalyticsCard notifications={data.serviceAdoption.notifications} />
              )}
            </div>

            <TopMoviesTable movies={data.topMovies} />

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <EventActivityFeed
                eventsBreakdown={data.eventsBreakdown}
                recentEvents={data.recentEvents}
              />
              <PollFeedbackCard
                totalVotes={data.pollResults.totalVotes}
                breakdown={data.pollResults.breakdown}
                customFeedback={data.pollResults.customFeedback}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
