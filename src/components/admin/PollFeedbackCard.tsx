import React from 'react';
import { Vote, MessageSquare } from 'lucide-react';
import type { PollFeedbackMetric, PollCustomFeedback } from '../../models';

interface PollFeedbackCardProps {
  totalVotes: number;
  breakdown: PollFeedbackMetric[];
  customFeedback: PollCustomFeedback[];
  asGridItems?: boolean;
}

function formatFeedbackDate(isoDate?: string): string {
  if (!isoDate) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export const PollFeedbackCard: React.FC<PollFeedbackCardProps> = ({
  totalVotes,
  breakdown,
  customFeedback,
  asGridItems = false,
}) => {
  const cards = (
    <>
      {/* Card 3: Community Roadmap Poll */}
      <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col space-y-4">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-500/12 text-amber-300 shrink-0">
              <Vote size={18} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
                Community Roadmap Poll
              </h3>
              <p className="text-xs text-[#9e9b93]">
                User demand for requested platform enhancements
              </p>
            </div>
          </div>

          <span className="text-xs font-semibold tabular-nums text-amber-300 bg-amber-500/12 border border-amber-400/25 px-2.5 py-1 rounded-lg shrink-0">
            {totalVotes} {totalVotes === 1 ? 'Vote' : 'Votes'}
          </span>
        </div>

        <div className="space-y-3.5 pt-0.5 tabular-nums flex-1">
          {breakdown.length === 0 ? (
            <div className="py-8 text-center rounded-xl bg-white/[0.02]">
              <p className="text-xs text-[#9e9b93]">No poll votes recorded yet.</p>
            </div>
          ) : (
            breakdown.map((item) => (
              <div key={item.option} className="space-y-1.5">
                <div className="flex justify-between gap-3 text-xs">
                  <span className="font-medium text-[#f4f1ea]">{item.option}</span>
                  <span className="text-amber-300 font-semibold shrink-0">
                    {item.percentage}% ({item.count})
                  </span>
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-amber-400 h-2 rounded-full transition-[width] duration-200"
                    style={{ width: `${item.percentage}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Card 4: User Suggestions & Ideas */}
      <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 flex flex-col space-y-4">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-500/12 text-blue-300 shrink-0">
              <MessageSquare size={18} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
                User Suggestions &amp; Ideas
              </h3>
              <p className="text-xs text-[#9e9b93]">
                Direct feedback submitted by community members
              </p>
            </div>
          </div>

          <span className="text-xs font-semibold tabular-nums text-blue-300 bg-blue-500/12 border border-blue-400/25 px-2.5 py-1 rounded-lg shrink-0">
            {customFeedback.length} {customFeedback.length === 1 ? 'Idea' : 'Ideas'}
          </span>
        </div>

        <div className="divide-y divide-white/[0.06] max-h-80 overflow-y-auto custom-scrollbar pr-1 flex-1">
          {customFeedback.length === 0 ? (
            <div className="py-8 text-center rounded-xl bg-white/[0.02]">
              <p className="text-xs text-[#9e9b93]">No user written feedback yet.</p>
            </div>
          ) : (
            customFeedback.map((fb, idx) => {
              const formattedDate = formatFeedbackDate(fb.createdAt);
              return (
                <div key={idx} className="py-3 first:pt-0.5 space-y-1.5">
                  <p className="text-xs text-[#f4f1ea] leading-relaxed">
                    &ldquo;{fb.customText}&rdquo;
                  </p>
                  {(fb.option || formattedDate) && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#9e9b93]">
                      {fb.option ? (
                        <span className="truncate">{fb.option}</span>
                      ) : (
                        <span />
                      )}
                      {formattedDate && (
                        <span className="font-mono tabular-nums shrink-0">{formattedDate}</span>
                      )}
                    </div>
                  )}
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
