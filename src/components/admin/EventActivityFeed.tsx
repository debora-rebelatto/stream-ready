import React from 'react';
import { Activity, Clock } from 'lucide-react';
import type { EventBreakdownMetric, RecentEventMetric } from '../../models';

interface EventActivityFeedProps {
  eventsBreakdown: EventBreakdownMetric[];
  recentEvents: RecentEventMetric[];
  asGridItems?: boolean;
}

function formatEventTimestamp(isoDate?: string): string {
  if (!isoDate) return 'Recent';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Recent';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function extractSafeContextTag(metadata?: Record<string, unknown>): string | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const candidate = metadata.source || metadata.channel || metadata.clientPlatform;
  if (typeof candidate === 'string' && candidate.trim().length > 0 && candidate.length <= 24) {
    return candidate.trim();
  }
  return null;
}

export const EventActivityFeed: React.FC<EventActivityFeedProps> = ({
  eventsBreakdown,
  recentEvents,
  asGridItems = false,
}) => {
  const totalEvents = eventsBreakdown.reduce((sum, ev) => sum + (ev.count || 0), 0);
  const maxEventCount = eventsBreakdown.reduce((max, ev) => Math.max(max, ev.count || 0), 1);

  const cards = (
    <>
      {/* Card 1: Telemetry Events Breakdown */}
      <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col space-y-4">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-500/12 text-purple-300 shrink-0">
              <Activity size={18} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
                Telemetry Events Breakdown
              </h3>
              <p className="text-xs text-[#9e9b93]">Total occurrences and share by action type</p>
            </div>
          </div>

          <span className="text-xs font-semibold tabular-nums text-purple-300 bg-purple-500/12 border border-purple-400/25 px-2.5 py-1 rounded-lg shrink-0">
            {totalEvents} Total
          </span>
        </div>

        <div className="space-y-3 max-h-80 overflow-y-auto custom-scrollbar pr-1 tabular-nums flex-1">
          {eventsBreakdown.length === 0 ? (
            <div className="py-8 text-center rounded-xl bg-white/[0.02]">
              <p className="text-xs text-[#9e9b93]">No events logged.</p>
            </div>
          ) : (
            eventsBreakdown.map((ev) => {
              const widthPercent = Math.max(4, Math.round((ev.count / maxEventCount) * 100));
              const sharePercent =
                totalEvents > 0 ? Math.round((ev.count / totalEvents) * 100) : 0;

              return (
                <div key={ev.eventName} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[#f4f1ea] font-medium truncate">
                      {ev.eventName}
                    </span>
                    <span className="text-[#9e9b93] shrink-0">
                      <strong className="text-[#f4f1ea] font-semibold">{ev.count}</strong> (
                      {sharePercent}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-purple-500 transition-[width] duration-200"
                      style={{ width: `${widthPercent}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Card 2: Live Event Feed */}
      <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col space-y-4">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/12 text-emerald-300 shrink-0">
              <Clock size={18} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
                Live Event Feed
              </h3>
              <p className="text-xs text-[#9e9b93]">Most recent first-party user interactions</p>
            </div>
          </div>

          <span className="text-xs font-semibold tabular-nums text-emerald-300 bg-emerald-500/12 border border-emerald-400/25 px-2.5 py-1 rounded-lg shrink-0">
            Latest {recentEvents.length}
          </span>
        </div>

        <div className="divide-y divide-white/[0.06] max-h-80 overflow-y-auto custom-scrollbar pr-1 tabular-nums flex-1">
          {recentEvents.length === 0 ? (
            <div className="py-8 text-center rounded-xl bg-white/[0.02]">
              <p className="text-xs text-[#9e9b93]">No recent activity.</p>
            </div>
          ) : (
            recentEvents.map((ev, index) => {
              const formattedTime = formatEventTimestamp(ev.createdAt);
              const contextTag = extractSafeContextTag(ev.metadata);

              return (
                <div
                  key={`${ev.eventName}-${ev.createdAt || index}-${index}`}
                  className="py-2.5 first:pt-0.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                    <span className="font-mono text-[#f4f1ea] truncate">{ev.eventName}</span>
                    {contextTag && (
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-[10px] font-mono text-[#9e9b93] shrink-0">
                        {contextTag}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-[#9e9b93] font-mono shrink-0">
                    {formattedTime}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </>
  );

  if (asGridItems) {
    return cards;
  }

  return <div className="grid grid-cols-1 md:grid-cols-2 gap-6">{cards}</div>;
};
