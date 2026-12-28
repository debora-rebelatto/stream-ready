import React from 'react';
import { Plus, Check, Folder, FolderPlus } from 'lucide-react';
import { Spinner } from '../common';

export interface MovieCardPopularActionsProps {
  movieName: string;
  isInWatchlist: boolean;
  isAdding: boolean;
  listsCount: number;
  onQuickAdd: (e: React.MouseEvent) => void;
  onToggleListMenu: (e: React.MouseEvent) => void;
  onOpenWatchlist?: (e: React.MouseEvent) => void;
}

export const MovieCardPopularActions: React.FC<MovieCardPopularActionsProps> = ({
  movieName,
  isInWatchlist,
  isAdding,
  listsCount,
  onQuickAdd,
  onToggleListMenu,
  onOpenWatchlist,
}) => {
  const hasLists = listsCount > 0;

  return (
    <div
      className="mt-2 pt-2 border-t border-white/[0.06] flex items-center gap-1.5"
      onClick={(e) => e.stopPropagation()}
    >
      {isInWatchlist ? (
        <button
          type="button"
          onClick={onOpenWatchlist}
          disabled={isAdding}
          className="flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold transition-colors cursor-pointer truncate"
          title={`${movieName} is in your watchlist (click to view My Watchlist)`}
        >
          {isAdding ? (
            <Spinner size="xs" variant="white" decorative />
          ) : (
            <Check size={12} aria-hidden="true" className="shrink-0" />
          )}
          <span className="truncate">In Watchlist</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onQuickAdd}
          disabled={isAdding}
          className="flex-1 min-w-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#f4f1ea] hover:bg-white text-[#08090c] text-[11px] font-semibold active:scale-[0.98] transition-[transform,background-color] duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed truncate"
          title={`Quick add ${movieName} to watchlist without linking to a list`}
          aria-label={`Quick add ${movieName} to watchlist`}
        >
          {isAdding ? (
            <Spinner size="xs" variant="dark" decorative />
          ) : (
            <Plus size={12} aria-hidden="true" className="shrink-0" />
          )}
          <span className="truncate">{isAdding ? 'Adding...' : 'Watchlist'}</span>
        </button>
      )}

      <button
        type="button"
        onClick={onToggleListMenu}
        disabled={isAdding}
        className={`shrink-0 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
          hasLists
            ? 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/40 text-purple-200'
            : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-gray-300 hover:text-white'
        }`}
        title={
          hasLists
            ? `Linked to ${listsCount} list${listsCount > 1 ? 's' : ''} — click to change`
            : `Add ${movieName} to a custom list`
        }
        aria-label={`Choose list for ${movieName}`}
      >
        {hasLists ? (
          <>
            <Folder size={12} aria-hidden="true" className="text-purple-300" />
            <span className="tabular-nums">{listsCount}</span>
          </>
        ) : (
          <FolderPlus size={12} aria-hidden="true" />
        )}
      </button>
    </div>
  );
};
