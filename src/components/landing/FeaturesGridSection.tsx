import React from 'react';
import {
  SlidersHorizontal,
  Flame,
  Eye,
  Zap,
  Film,
  Lock,
  Bell,
  Send,
  Mail,
  MessageSquare,
} from 'lucide-react';

const CAPABILITIES = [
  {
    spec: '2160p · ATMOS',
    icon: SlidersHorizontal,
    accent: 'text-emerald-400',
    title: '1080p & 4K Quality Thresholds',
    description:
      'Have an OLED TV or Dolby Atmos receiver? Require 4K UHD globally or per film — alerts wait until true 2160p arrives.',
  },
  {
    spec: '90-DAY STAMP',
    icon: Flame,
    accent: 'text-amber-400',
    title: 'Fresh Release Highlights',
    description:
      'Spot newly available digital masters at a glance. Films turning ready within the last 3 months carry a crisp NEW RELEASE badge.',
  },
  {
    spec: 'HISTORY SYNC',
    icon: Eye,
    accent: 'text-[#f4f1ea]',
    title: 'Auto-Archive upon Watching',
    description:
      'Finished a film? Archive it to your Watched History in one click so your active Stremio TV rows stay clean and current.',
  },
  {
    spec: 'DEBRID + P2P',
    icon: Zap,
    accent: 'text-emerald-400',
    title: 'Debrid & Community Scrapers',
    description:
      'Works seamlessly alongside Torrentio, Real-Debrid, AllDebrid, Premiumize, Torbox, and standard community streams.',
  },
  {
    spec: 'IMDB · CINEMETA',
    icon: Film,
    accent: 'text-amber-400',
    title: 'Instant Title & IMDb Lookup',
    description:
      'Search by movie title with Cinemeta autocomplete, or paste an IMDb URL directly to start tracking in one click.',
  },
  {
    spec: 'AES-256-GCM',
    icon: Lock,
    accent: 'text-purple-400',
    title: 'Encrypted Stremio Sessions',
    description:
      'Your session token is encrypted end-to-end. We never store your Stremio password and never collect personal telemetry.',
  },
];

export const FeaturesGridSection: React.FC = () => {
  return (
    <section className="max-w-6xl mx-auto px-4">
      <div className="max-w-2xl mb-10">
        <h2 className="text-2xl sm:text-3xl font-semibold text-[#f4f1ea] tracking-[-0.025em] leading-tight mb-2">
          Built for home theater standards
        </h2>
        <p className="text-sm text-[#9e9b93] leading-relaxed">
          Precision release filtering, instant alerts, and encrypted cloud sync.
        </p>
      </div>

      {/* Featured Alerts Strip */}
      <div className="p-6 sm:p-7 rounded-2xl bg-[#0e1015] border border-white/10 mb-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
            <Bell size={18} aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
              <h3 className="text-base sm:text-lg font-semibold text-[#f4f1ea]">
                Automated Release Alerts
              </h3>
              <span className="px-2 py-0.5 rounded font-mono-tech text-[10px] font-semibold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                Ready Ping
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#a8a49c] leading-relaxed max-w-2xl">
              Receive a single notification the moment a tracked film clears your 1080p, 4K UHD, or
              Dolby Atmos bar — complete with a direct Stremio link and zero duplicate noise.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/10 font-mono-tech text-[11px] text-[#f4f1ea]/90">
            <Send size={12} aria-hidden="true" className="text-emerald-400" />
            Telegram
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/10 font-mono-tech text-[11px] text-[#f4f1ea]/90">
            <Mail size={12} aria-hidden="true" className="text-amber-300" />
            Email
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/10 font-mono-tech text-[11px] text-[#f4f1ea]/90">
            <MessageSquare size={12} aria-hidden="true" className="text-purple-400" />
            Discord
          </span>
        </div>
      </div>

      {/* Architectural Hairline Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-l border-white/10 rounded-2xl overflow-hidden bg-[#0e1015]">
        {CAPABILITIES.map(({ spec, icon: Icon, accent, title, description }) => (
          <div
            key={title}
            className="p-6 sm:p-7 border-r border-b border-white/10 hover:bg-white/[0.02] transition-colors duration-150"
          >
            <div className="flex items-center justify-between gap-3 mb-5">
              <Icon size={18} aria-hidden="true" className={accent} />
              <span className="font-mono-tech text-[10px] tracking-wider text-[#7c7870]">
                {spec}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] mb-2">{title}</h3>
            <p className="text-xs sm:text-sm text-[#9e9b93] leading-relaxed">{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
};
