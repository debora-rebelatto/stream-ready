import React, { useMemo, useState } from 'react';
import { Film } from 'lucide-react';
import type { DailyMoviesAddedPoint } from '../../models';

interface DailyMoviesAddedChartProps {
  data?: DailyMoviesAddedPoint[];
}

const SOURCE_SERIES = [
  {
    key: 'search',
    label: 'search',
    displayName: 'Search',
    colorClass: 'bg-blue-500',
    textClass: 'text-blue-300',
  },
  {
    key: 'recommendations',
    label: 'recommendations',
    displayName: 'Recommendations',
    colorClass: 'bg-amber-500',
    textClass: 'text-amber-300',
  },
  {
    key: 'curated_list',
    label: 'curated_list',
    displayName: 'Curated Lists',
    colorClass: 'bg-emerald-500',
    textClass: 'text-emerald-300',
  },
  {
    key: 'manual',
    label: 'manual',
    displayName: 'Manual',
    colorClass: 'bg-purple-500',
    textClass: 'text-purple-300',
  },
] as const;

function formatShortDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatFullDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function toPercent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export const DailyMoviesAddedChart: React.FC<DailyMoviesAddedChartProps> = ({ data = [] }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const summary = useMemo(() => {
    let maxTotal = 0;
    let total = 0;
    const totals = { search: 0, recommendations: 0, curated_list: 0, manual: 0 };
    for (const point of data) {
      if (point.total > maxTotal) maxTotal = point.total;
      total += point.total;
      totals.search += point.search;
      totals.recommendations += point.recommendations;
      totals.curated_list += point.curated_list;
      totals.manual += point.manual;
    }
    const dailyAvg = data.length > 0 ? (total / data.length).toFixed(1) : '0.0';
    return { maxTotal, total, dailyAvg, totals, hasActivity: maxTotal > 0 };
  }, [data]);

  const yAxisMax = Math.max(Math.ceil(summary.maxTotal / 2) * 2, 4);
  const yAxisUpper = Math.round(yAxisMax * 0.75);
  const yAxisMid = Math.round(yAxisMax * 0.5);
  const yAxisLower = Math.round(yAxisMax * 0.25);
  const activePoint = hoveredIndex !== null ? data[hoveredIndex] : null;
  const labelStep = data.length <= 14 ? 1 : Math.ceil(data.length / 10);

  return (
    <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-blue-500/12 text-blue-300 shrink-0">
            <Film size={18} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
              Daily Movies Added by Analytics Source
            </h3>
            <p className="text-xs text-[#9e9b93]">
              Volume and acquisition channel breakdown across {data.length}{' '}
              {data.length === 1 ? 'day' : 'days'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          {activePoint ? (
            <div className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/12 text-[#d6d3cb] font-medium flex flex-wrap items-center gap-2.5">
              <span>{formatFullDate(activePoint.date)}:</span>
              <strong className="text-[#f4f1ea] font-semibold">{activePoint.total} total</strong>
              {SOURCE_SERIES.map((s) => (
                <span key={s.key} className={`${s.textClass} font-mono text-[11px]`}>
                  {s.label}: {activePoint[s.key]}
                </span>
              ))}
            </div>
          ) : (
            <>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Period Total: <strong className="text-[#f4f1ea] font-semibold">{summary.total}</strong>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Daily Avg: <strong className="text-[#d6d3cb] font-semibold">{summary.dailyAvg}</strong>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Peak Day: <strong className="text-blue-300 font-semibold">{summary.maxTotal}</strong>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Source Share Distribution Bar & Legend */}
      <div className="space-y-2.5">
        {summary.total > 0 && (
          <div
            className="w-full h-2 rounded-full bg-white/[0.05] overflow-hidden flex"
            aria-label="Movies added source share distribution"
          >
            {SOURCE_SERIES.map((s) => {
              const count = summary.totals[s.key];
              if (count <= 0) return null;
              return (
                <div
                  key={s.key}
                  className={`${s.colorClass} h-full transition-[width] duration-200`}
                  style={{ width: `${(count / summary.total) * 100}%` }}
                  title={`${s.displayName} (${s.label}): ${count} (${toPercent(count, summary.total)}%)`}
                />
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs tabular-nums">
          {SOURCE_SERIES.map((s) => {
            const count = summary.totals[s.key];
            const pct = toPercent(count, summary.total);
            return (
              <div
                key={s.key}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.025]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-xs ${s.colorClass} shrink-0`} />
                  <div className="min-w-0">
                    <span className="text-[#f4f1ea] font-medium block truncate">
                      {s.displayName}
                    </span>
                    <span className="font-mono text-[10px] text-[#9e9b93] block truncate">
                      {s.label}
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <strong className="text-[#f4f1ea] font-semibold block">{count}</strong>
                  <span className="text-[11px] text-[#9e9b93]">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {!summary.hasActivity ? (
        <div className="h-52 flex items-center justify-center rounded-xl bg-white/[0.02]">
          <p className="text-xs text-[#9e9b93]">No movies added during this period.</p>
        </div>
      ) : (
        <div className="pt-1">
          <div className="flex items-stretch gap-3">
            <div className="flex flex-col justify-between text-[11px] font-mono tabular-nums text-[#9e9b93] py-0.5 w-8 text-right shrink-0 select-none">
              <span>{yAxisMax}</span>
              <span>{yAxisUpper}</span>
              <span>{yAxisMid}</span>
              <span>{yAxisLower}</span>
              <span>0</span>
            </div>

            <div className="relative flex-1 h-52">
              <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                <div className="border-t border-white/[0.06] w-full" />
                <div className="border-t border-dashed border-white/[0.05] w-full" />
                <div className="border-t border-white/[0.06] w-full" />
                <div className="border-t border-dashed border-white/[0.05] w-full" />
                <div className="border-t border-white/12 w-full" />
              </div>

              <div
                className="relative z-10 h-full flex items-end gap-1 sm:gap-1.5"
                role="list"
                aria-label="Daily movies added by analytics source chart"
              >
                {data.map((point, index) => {
                  const totalHeight =
                    point.total > 0 ? Math.max((point.total / yAxisMax) * 100, 4) : 0;
                  const isHovered = hoveredIndex === index;

                  return (
                    <div
                      key={point.date}
                      role="listitem"
                      tabIndex={0}
                      onMouseEnter={() => setHoveredIndex(index)}
                      onMouseLeave={() => setHoveredIndex(null)}
                      onFocus={() => setHoveredIndex(index)}
                      onBlur={() => setHoveredIndex(null)}
                      aria-label={`${formatFullDate(point.date)}: ${point.total} movies (search ${point.search}, recommendations ${point.recommendations}, curated_list ${point.curated_list}, manual ${point.manual})`}
                      className={`relative flex-1 h-full flex items-end justify-center rounded-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/70 ${
                        isHovered ? 'bg-white/[0.04]' : ''
                      }`}
                    >
                      {isHovered && point.total > 0 && (
                        <span className="absolute -top-5 px-1.5 py-0.5 rounded bg-[#1a1d27] border border-white/15 text-[10px] font-mono tabular-nums font-semibold text-[#f4f1ea] pointer-events-none z-20">
                          {point.total}
                        </span>
                      )}
                      {point.total === 0 ? (
                        <div className="w-full max-w-10 rounded-t-md bg-white/[0.08] h-[2px]" />
                      ) : (
                        <div
                          className={`w-full max-w-10 rounded-t-md overflow-hidden flex flex-col-reverse transition-opacity duration-150 ${
                            hoveredIndex !== null && !isHovered ? 'opacity-45' : 'opacity-100'
                          }`}
                          style={{ height: `${totalHeight}%` }}
                        >
                          {SOURCE_SERIES.map((s) =>
                            point[s.key] > 0 ? (
                              <div
                                key={s.key}
                                className={`w-full ${s.colorClass}`}
                                style={{ height: `${(point[s.key] / point.total) * 100}%` }}
                              />
                            ) : null
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 pl-11 mt-2.5">
            {data.map((point, index) => {
              const showLabel =
                index === 0 || index === data.length - 1 || index % labelStep === 0;
              return (
                <div
                  key={point.date}
                  className="flex-1 text-center text-[11px] font-mono tabular-nums text-[#9e9b93] truncate select-none"
                >
                  {showLabel ? formatShortDate(point.date) : ''}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
