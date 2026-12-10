import React from 'react';
import { X, Check } from 'lucide-react';

const BEFORE_ITEMS = [
  {
    title: 'Dozens of unwatchable CAM links',
    detail:
      'You hit play on a new cinema title only to discover every source is a shaky phone recording with echoed theater audio.',
  },
  {
    title: 'Manual weekly checking',
    detail:
      'Repeatedly searching forums, Reddit, and Stremio catalogs just to ask whether a clean digital copy has finally dropped.',
  },
  {
    title: 'Spoiled movie nights',
    detail:
      'Lights dimmed, couch ready, only to abandon the film five minutes in because of washed-out colors and muddy sound.',
  },
];

const AFTER_ITEMS = [
  {
    spec: 'ANTI-CAM FILTER',
    title: 'Verified release intelligence',
    detail:
      'Strict source filtering isolates HDCAM, Telesync, and TC tags so low-grade recordings never clutter your ready row.',
  },
  {
    spec: '30-MIN CLOUD POLL',
    title: 'Automated 24/7 monitoring',
    detail:
      'Our background engine checks stream providers every 30 minutes with zero battery or bandwidth impact on your devices.',
  },
  {
    spec: 'TV HOME SYNC',
    title: 'Instant Smart TV promotion',
    detail:
      'The moment clean 1080p or 4K UHD arrives, the film appears on your Stremio home screen with a NEW RELEASE stamp.',
  },
];

export const QualityComparisonSection: React.FC = () => {
  return (
    <section className="max-w-6xl mx-auto px-4">
      <div className="max-w-2xl mb-12">
        <h2 className="text-3xl sm:text-4xl font-semibold text-[#f4f1ea] tracking-[-0.025em] leading-tight mb-3">
          The quality dilemma,{' '}
          <span className="font-editorial italic font-normal text-[1.08em]">settled.</span>
        </h2>
        <p className="text-sm sm:text-base text-[#9e9b93] leading-relaxed">
          Stop guessing whether a release is actually watchable. Compare manual searching against
          automated quality gating.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 border-y border-white/10 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
        {/* Manual / Before */}
        <div className="py-8 lg:pr-10">
          <div className="flex items-center justify-between gap-2 pb-5 border-b border-white/10">
            <span className="font-mono-tech text-xs font-semibold uppercase tracking-wider text-amber-300/90">
              Without Tracker
            </span>
            <span className="font-mono-tech text-[11px] text-[#7c7870]">MANUAL SEARCH</span>
          </div>

          <ul className="divide-y divide-white/[0.07]">
            {BEFORE_ITEMS.map((item) => (
              <li key={item.title} className="py-5 flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 w-5 h-5 rounded-full bg-amber-500/10 border border-amber-400/25 flex items-center justify-center text-amber-300 shrink-0"
                >
                  <X size={12} />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[#f4f1ea]/90 mb-1">{item.title}</h3>
                  <p className="text-xs sm:text-sm text-[#9e9b93] leading-relaxed">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Automated / After */}
        <div className="py-8 lg:pl-10 bg-emerald-950/[0.08] lg:-mx-4 lg:px-10">
          <div className="flex items-center justify-between gap-2 pb-5 border-b border-emerald-400/20">
            <span className="font-mono-tech text-xs font-semibold uppercase tracking-wider text-emerald-300">
              With Good Quality Tracker
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 font-mono-tech text-[10px] font-semibold text-emerald-300">
              AUTOMATED
            </span>
          </div>

          <ul className="divide-y divide-white/[0.07]">
            {AFTER_ITEMS.map((item) => (
              <li key={item.title} className="py-5 flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 w-5 h-5 rounded-full bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-emerald-300 shrink-0"
                >
                  <Check size={12} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <h3 className="text-sm font-semibold text-[#f4f1ea]">{item.title}</h3>
                    <span className="font-mono-tech text-[10px] text-emerald-300/80">
                      {item.spec}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#a8a49c] leading-relaxed">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
