import React, { useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import type { DailySignupsPoint } from '../../models';

interface DailySignupsChartProps {
  data?: DailySignupsPoint[];
}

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

export const DailySignupsChart: React.FC<DailySignupsChartProps> = ({ data = [] }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const summary = useMemo(() => {
    if (data.length === 0) {
      return {
        maxSignups: 0,
        periodTotal: 0,
        dailyAvg: '0.0',
        todaySignups: 0,
        cumulativeTotal: 0,
        hasActivity: false,
      };
    }
    let maxSignups = 0;
    let periodTotal = 0;
    for (const point of data) {
      if (point.newUsers > maxSignups) maxSignups = point.newUsers;
      periodTotal += point.newUsers;
    }
    const lastPoint = data[data.length - 1];
    const todaySignups = lastPoint?.newUsers ?? 0;
    const cumulativeTotal = lastPoint?.cumulativeUsers ?? periodTotal;
    const dailyAvg = (periodTotal / data.length).toFixed(1);
    return {
      maxSignups,
      periodTotal,
      dailyAvg,
      todaySignups,
      cumulativeTotal,
      hasActivity: maxSignups > 0,
    };
  }, [data]);

  const yAxisMax = Math.max(Math.ceil(summary.maxSignups / 2) * 2, 4);
  const yAxisUpper = Math.round(yAxisMax * 0.75);
  const yAxisMid = Math.round(yAxisMax * 0.5);
  const yAxisLower = Math.round(yAxisMax * 0.25);
  const activePoint = hoveredIndex !== null ? data[hoveredIndex] : null;
  const labelStep = data.length <= 14 ? 1 : Math.ceil(data.length / 10);

  return (
    <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-purple-500/12 text-purple-300 shrink-0">
            <UserPlus size={18} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
              Daily New Accounts
            </h3>
            <p className="text-xs text-[#9e9b93]">
              New accounts registered per day across {data.length}{' '}
              {data.length === 1 ? 'day' : 'days'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          {activePoint ? (
            <div className="px-3 py-1.5 rounded-lg bg-purple-500/12 border border-purple-400/25 text-[#f4f1ea] font-medium">
              <span className="text-[#d6d3cb] mr-1.5">{formatFullDate(activePoint.date)}:</span>
              <strong className="text-purple-300 font-semibold">{activePoint.newUsers}</strong>{' '}
              {activePoint.newUsers === 1 ? 'new account' : 'new accounts'}
              <span className="text-[#9e9b93] ml-2">
                ({activePoint.cumulativeUsers} cumulative)
              </span>
            </div>
          ) : (
            <>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Today: <strong className="text-purple-300 font-semibold">{summary.todaySignups}</strong>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Period: <strong className="text-[#f4f1ea] font-semibold">{summary.periodTotal}</strong>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Daily Avg: <strong className="text-[#d6d3cb] font-semibold">{summary.dailyAvg}</strong>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Peak: <strong className="text-emerald-300 font-semibold">{summary.maxSignups}</strong>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-white/[0.03] text-[#9e9b93]">
                Cumulative:{' '}
                <strong className="text-[#f4f1ea] font-semibold">{summary.cumulativeTotal}</strong>
              </div>
            </>
          )}
        </div>
      </div>

      {!summary.hasActivity ? (
        <div className="h-52 flex items-center justify-center rounded-xl bg-white/[0.02]">
          <p className="text-xs text-[#9e9b93]">No new accounts created during this period.</p>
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
                aria-label="Daily new accounts chart"
              >
                {data.map((point, index) => {
                  const heightPercent =
                    point.newUsers > 0 ? Math.max((point.newUsers / yAxisMax) * 100, 4) : 0;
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
                      aria-label={`${formatFullDate(point.date)}: ${point.newUsers} new accounts, ${point.cumulativeUsers} total`}
                      className={`relative flex-1 h-full flex items-end justify-center rounded-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 ${
                        isHovered ? 'bg-white/[0.04]' : ''
                      }`}
                    >
                      {isHovered && point.newUsers > 0 && (
                        <span className="absolute -top-5 px-1.5 py-0.5 rounded bg-[#1a1d27] border border-white/15 text-[10px] font-mono tabular-nums font-semibold text-[#f4f1ea] pointer-events-none z-20">
                          {point.newUsers}
                        </span>
                      )}
                      <div
                        className={`w-full max-w-10 rounded-t-md transition-colors duration-150 ${
                          point.newUsers === 0
                            ? 'bg-white/[0.08] h-[2px]'
                            : isHovered
                              ? 'bg-purple-300'
                              : hoveredIndex !== null
                                ? 'bg-purple-500/55'
                                : 'bg-purple-500'
                        }`}
                        style={point.newUsers > 0 ? { height: `${heightPercent}%` } : undefined}
                      />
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
