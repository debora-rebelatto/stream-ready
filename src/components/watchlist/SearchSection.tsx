import React from 'react';
import { useSearchController } from '../../controllers';
import { Search, X, Plus, Check } from 'lucide-react';
import { LoadingState } from '../common';

export const SearchSection: React.FC = () => {
  const {
    items,
    query,
    setQuery,
    results,
    isLoading,
    isOpen,
    wrapperRef,
    handleAdd,
    handleKeyDown,
  } = useSearchController();

  return (
    <div className="relative max-w-3xl mx-auto mb-8" ref={wrapperRef}>
      <div className="relative flex items-center bg-[#0e1015] border border-white/12 rounded-2xl px-4 py-1.5 focus-within:border-emerald-400/70 focus-within:ring-2 focus-within:ring-emerald-400/15 shadow-sm transition-[border-color,box-shadow] duration-150">
        <Search size={17} aria-hidden="true" className="text-[#9e9b93] mr-3 shrink-0" />
        <input
          type="text"
          aria-label="Search movies to track"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search movie by title (e.g. Gladiator II, Dune) or paste IMDb URL…"
          className="w-full bg-transparent text-sm text-[#f4f1ea] placeholder-[#6b6860] focus:outline-none py-2"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="p-1 text-[#9e9b93] hover:text-[#f4f1ea] rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Results Dropdown */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-[#0e1015] border border-white/12 rounded-xl shadow-[0_20px_60px_rgba(0,0,0,0.7)] overflow-hidden z-40 max-h-96 overflow-y-auto custom-scrollbar divide-y divide-white/[0.06]">
          {isLoading && (
            <LoadingState variant="inline" title="Searching movies…" className="w-full" />
          )}

          {!isLoading && results.length === 0 && (
            <div className="p-4 text-center text-xs text-[#9e9b93]">
              No movies found. Try another title or an IMDb ID (e.g. tt1234567).
            </div>
          )}

          {!isLoading &&
            results.slice(0, 10).map((movie) => {
              const isAlreadyAdded = items.some((i) => i.id === movie.id);
              return (
                <div
                  key={movie.id}
                  className="flex items-center gap-3 p-3 hover:bg-white/[0.04] transition-colors"
                >
                  <img
                    src={movie.poster || ''}
                    alt={movie.name}
                    width={40}
                    height={56}
                    className="w-10 h-14 object-cover rounded bg-[#181b24] ring-1 ring-inset ring-white/10 shrink-0"
                    onError={(e) => ((e.target as HTMLElement).style.display = 'none')}
                  />
                  <div className="flex-1 min-w-0">
                    <h5 className="text-sm font-medium text-[#f4f1ea] truncate">{movie.name}</h5>
                    <p className="font-mono-tech text-[11px] text-[#9e9b93] tabular-nums">
                      {movie.year || 'N/A'} · {movie.id}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isAlreadyAdded}
                    onClick={() => handleAdd(movie.id)}
                    className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold active:scale-[0.97] transition-[transform,background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/80 ${
                      isAlreadyAdded
                        ? 'bg-white/[0.04] text-[#9e9b93] cursor-not-allowed border border-white/10'
                        : 'bg-[#f4f1ea] hover:bg-white text-[#08090c] cursor-pointer'
                    }`}
                  >
                    {isAlreadyAdded ? (
                      <>
                        <Check size={12} aria-hidden="true" className="text-emerald-400" /> In
                        Watchlist
                      </>
                    ) : (
                      <>
                        <Plus size={12} aria-hidden="true" /> Add
                      </>
                    )}
                  </button>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};
