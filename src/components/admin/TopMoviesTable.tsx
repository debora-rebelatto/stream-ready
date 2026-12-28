import React from 'react';
import { Film, Users } from 'lucide-react';
import type { TopMovieMetric } from '../../models';
import { QualityStatusBadge } from '../common';

interface TopMoviesTableProps {
  movies: TopMovieMetric[];
}

function getRankTone(rank: number): string {
  if (rank === 1) return 'text-amber-300 bg-amber-500/12 border-amber-400/25';
  if (rank === 2) return 'text-slate-200 bg-white/[0.06] border-white/15';
  if (rank === 3) return 'text-amber-500 bg-amber-700/12 border-amber-600/25';
  return 'text-[#9e9b93] bg-white/[0.03] border-white/[0.08]';
}

export const TopMoviesTable: React.FC<TopMoviesTableProps> = ({ movies }) => {
  if (!movies || movies.length === 0) {
    return (
      <div className="bg-[#0e1015] border border-white/10 rounded-2xl p-6 text-center text-[#9e9b93] text-xs">
        No movie data tracked yet.
      </div>
    );
  }

  return (
    <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-purple-500/12 text-purple-300 shrink-0">
            <Film size={18} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
              Top 10 Most Tracked Movies
            </h3>
            <p className="text-xs text-[#9e9b93]">
              Overall community favorites added across all user watchlists
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead>
            <tr className="border-b border-white/[0.08] text-[#9e9b93] font-semibold uppercase text-[10px] tracking-wider">
              <th className="py-2.5 px-3 w-12">Rank</th>
              <th className="py-2.5 px-3">Movie</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Trackers</th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">Quality Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {movies.map((movie, index) => {
              const rank = index + 1;
              return (
                <tr
                  key={movie.id}
                  className="hover:bg-white/[0.025] transition-colors duration-150"
                >
                  <td className="py-3 px-3">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-md border font-mono text-[11px] font-bold ${getRankTone(
                        rank
                      )}`}
                    >
                      {rank}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-3">
                      {movie.poster ? (
                        <img
                          src={movie.poster}
                          alt={movie.name}
                          className="w-8 h-12 object-cover rounded-md shrink-0 bg-white/[0.04]"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-8 h-12 bg-white/[0.04] rounded-md flex items-center justify-center text-[#9e9b93] shrink-0">
                          <Film size={14} aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="font-semibold text-[#f4f1ea] text-sm block truncate">
                          {movie.name}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[#9e9b93] text-[11px]">
                          {movie.year && <span>{movie.year}</span>}
                          {movie.year && <span>•</span>}
                          <span className="font-mono">{movie.id}</span>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 text-center whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#f4f1ea]">
                      <Users size={12} className="text-purple-300 shrink-0" aria-hidden="true" />
                      {movie.userCount}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <QualityStatusBadge isReady={movie.readyCount > 0} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
