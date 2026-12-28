import React from 'react';
import { Flame, Bookmark, Folder } from 'lucide-react';
import type { DashboardMode } from '../../models';

export interface DashboardModeSwitcherProps {
  mode: DashboardMode;
  onModeChange: (mode: DashboardMode) => void;
  popularReadyCount: number;
  popularTotalCount: number;
  watchlistTotalCount: number;
  watchlistReadyCount: number;
  onOpenLists: () => void;
}

export const DashboardModeSwitcher: React.FC<DashboardModeSwitcherProps> = ({
  mode,
  onModeChange,
  popularReadyCount,
  popularTotalCount,
  watchlistTotalCount,
  watchlistReadyCount,
  onOpenLists,
}) => {
  const isPopular = mode === 'popular';

  return (
    <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0e1015] border border-white/10 rounded-2xl p-2 shadow-sm">
      <div
        role="tablist"
        aria-label="Dashboard view mode"
        className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 bg-[#08090c] p-1 rounded-xl border border-white/[0.06]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={isPopular}
          onClick={() => onModeChange('popular')}
          className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums ${
            isPopular
              ? 'bg-gradient-to-r from-amber-500/20 to-rose-500/15 text-[#f4f1ea] border border-amber-400/35 shadow-sm'
              : 'text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Flame
            size={14}
            aria-hidden="true"
            className={isPopular ? 'text-amber-400' : 'text-[#9e9b93]'}
          />
          <span>Popular New Releases</span>
          {popularTotalCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                isPopular
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                  : 'bg-white/[0.06] text-[#9e9b93]'
              }`}
              title={`${popularReadyCount} ready out of ${popularTotalCount} tracked`}
            >
              {`${popularReadyCount}/${popularTotalCount}`}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={!isPopular}
          onClick={() => onModeChange('watchlist')}
          className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer tabular-nums ${
            !isPopular
              ? 'bg-purple-600/25 text-[#f4f1ea] border border-purple-400/40 shadow-sm'
              : 'text-[#9e9b93] hover:text-[#f4f1ea] hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Bookmark
            size={14}
            aria-hidden="true"
            className={!isPopular ? 'text-purple-300' : 'text-[#9e9b93]'}
          />
          <span>My Watchlist</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
              !isPopular
                ? 'bg-purple-500/25 text-purple-200 border border-purple-400/30'
                : 'bg-white/[0.06] text-[#9e9b93]'
            }`}
            title={`${watchlistReadyCount} ready in your watchlist`}
          >
            {watchlistTotalCount}
          </span>
        </button>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-2 px-1">
        <span className="text-[11px] text-[#9e9b93] hidden md:inline">
          {isPopular
            ? '90-day release tracker · Add picks to sync to Stremio'
            : `${watchlistReadyCount} ready to watch in Stremio`}
        </span>

        <button
          type="button"
          onClick={onOpenLists}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-medium text-[#d6d3cb] hover:text-white transition-colors cursor-pointer shrink-0"
          title="Create and manage custom Stremio lists"
        >
          <Folder size={13} aria-hidden="true" className="text-purple-400" />
          <span>Lists</span>
        </button>
      </div>
    </div>
  );
};
