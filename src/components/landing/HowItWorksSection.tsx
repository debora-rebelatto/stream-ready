import React from 'react';

const STEPS = [
  {
    num: '01',
    accent: 'text-purple-400',
    title: 'Connect your Stremio account',
    description:
      'Link your Stremio account in one click. Because player addons are read-only, connecting here installs the addon to your cloud profile and keeps every TV in sync.',
  },
  {
    num: '02',
    accent: 'text-amber-300',
    title: 'Queue upcoming films here',
    description:
      'Search any cinema release or paste an IMDb link on this dashboard. Pick your minimum quality target — 1080p Full HD or 4K Ultra HD.',
  },
  {
    num: '03',
    accent: 'text-emerald-400',
    title: 'Get alerted & press play on TV',
    description:
      'The moment a verified clean release lands, receive an alert on Telegram, Discord, or Email and stream directly from your Stremio Home row.',
  },
];

export const HowItWorksSection: React.FC = () => {
  return (
    <section className="max-w-6xl mx-auto px-4">
      <div className="max-w-xl mb-10">
        <h2 className="text-2xl sm:text-3xl font-semibold text-[#f4f1ea] tracking-[-0.025em] leading-tight mb-2">
          How it works
        </h2>
        <p className="text-sm text-[#9e9b93]">
          No self-hosting, no terminal scripts, and no manual catalog refreshes.
        </p>
      </div>

      <ol className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
        {STEPS.map((step) => (
          <li key={step.num} className="pt-6 border-t border-white/12">
            <div className="flex items-baseline justify-between mb-4">
              <span className="font-editorial text-4xl text-[#f4f1ea]/35 tabular-nums leading-none">
                {step.num}
              </span>
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full bg-current ${step.accent}`}
              />
            </div>
            <h3 className="text-base font-semibold text-[#f4f1ea] mb-2">{step.title}</h3>
            <p className="text-xs sm:text-sm text-[#9e9b93] leading-relaxed">{step.description}</p>
          </li>
        ))}
      </ol>
    </section>
  );
};
