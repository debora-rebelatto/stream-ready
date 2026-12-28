import React from 'react';
import { Tv, QrCode, Play, Copy, RefreshCw, ListPlus } from 'lucide-react';
import type { ServiceAdoptionMetrics } from '../../models';

interface ServiceAdoptionCardProps {
  adoption: ServiceAdoptionMetrics;
}

export const ServiceAdoptionCard: React.FC<ServiceAdoptionCardProps> = ({ adoption }) => {
  const { addon, watchedSync, quality, customLists } = adoption;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Stremio Addon Conversion Funnel */}
      <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3 pb-4 border-b border-white/[0.08]">
          <div className="p-2 rounded-xl bg-purple-500/12 text-purple-300 shrink-0">
            <Tv size={18} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
              Stremio Addon Integration Funnel
            </h3>
            <p className="text-xs text-[#9e9b93]">
              Conversion steps from manifest setup to active Stremio catalog sync
            </p>
          </div>
        </div>

        <div className="divide-y divide-white/[0.06] tabular-nums">
          <div className="py-3 first:pt-1 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/12 text-blue-300 shrink-0">
                <Copy size={15} aria-hidden="true" />
              </div>
              <div>
                <span className="text-xs font-semibold text-[#f4f1ea] block">
                  Manifest URL Copied
                </span>
                <span className="text-[11px] text-[#9e9b93]">
                  Users who copied their personal addon URL
                </span>
              </div>
            </div>
            <strong className="text-base font-bold text-blue-300">
              {addon.manifestCopiedCount}
            </strong>
          </div>

          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-purple-500/12 text-purple-300 shrink-0">
                <Play size={15} aria-hidden="true" />
              </div>
              <div>
                <span className="text-xs font-semibold text-[#f4f1ea] block">
                  Direct Install Clicked
                </span>
                <span className="text-[11px] text-[#9e9b93]">
                  Launched via Stremio deep-link button
                </span>
              </div>
            </div>
            <strong className="text-base font-bold text-purple-300">
              {addon.installClickedCount}
            </strong>
          </div>

          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-500/12 text-emerald-300 shrink-0">
                <QrCode size={15} aria-hidden="true" />
              </div>
              <div>
                <span className="text-xs font-semibold text-[#f4f1ea] block">
                  Mobile &amp; TV QR Scanned
                </span>
                <span className="text-[11px] text-[#9e9b93]">
                  Paired through mobile or Smart TV QR code
                </span>
              </div>
            </div>
            <strong className="text-base font-bold text-emerald-300">{addon.qrScannedCount}</strong>
          </div>

          {addon.activeAddonUsers30d !== undefined && (
            <div className="pt-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#f4f1ea]">
                  Active Stremio Addon Users (30d)
                </span>
                <strong className="text-sm font-bold text-amber-300">
                  {addon.activeAddonUsers30d} ({addon.tvUsers30d || 0} on TV)
                </strong>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#9e9b93] font-mono">
                <span>Signed st1 tokens: {addon.migratedTokenUsers30d || 0}</span>
                <span>Legacy z_ tokens: {addon.legacyTokenUsers30d || 0}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Stremio Watched Sync & Settings Adoption */}
      <section className="bg-[#0e1015] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3 pb-4 border-b border-white/[0.08]">
          <div className="p-2 rounded-xl bg-blue-500/12 text-blue-300 shrink-0">
            <RefreshCw size={18} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-semibold text-[#f4f1ea] tracking-[-0.01em]">
              Feature Adoption &amp; Preferences
            </h3>
            <p className="text-xs text-[#9e9b93]">
              Watched sync, quality thresholds, and custom list organization
            </p>
          </div>
        </div>

        <div className="space-y-4 pt-1 tabular-nums">
          <div>
            <div className="flex justify-between text-xs font-medium text-[#f4f1ea] mb-1.5">
              <span>Track Watchlist Movies (Watched Sync)</span>
              <span className="text-purple-300 font-semibold">
                {watchedSync.trackWatchlistPercent}% ({watchedSync.trackWatchlistUsers})
              </span>
            </div>
            <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden">
              <div
                className="bg-purple-500 h-2 rounded-full transition-[width] duration-200"
                style={{ width: `${watchedSync.trackWatchlistPercent}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-[#f4f1ea] mb-1.5">
              <span>Automatic Background Verification (30m)</span>
              <span className="text-emerald-300 font-semibold">
                {watchedSync.autoSyncPercent}% ({watchedSync.autoSyncUsers})
              </span>
            </div>
            <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden">
              <div
                className="bg-emerald-500 h-2 rounded-full transition-[width] duration-200"
                style={{ width: `${watchedSync.autoSyncPercent}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-[#f4f1ea] mb-1.5">
              <span>Import Previously Watched History</span>
              <span className="text-blue-300 font-semibold">
                {watchedSync.syncPreviouslyWatchedPercent}% ({watchedSync.syncPreviouslyWatchedUsers})
              </span>
            </div>
            <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden">
              <div
                className="bg-blue-500 h-2 rounded-full transition-[width] duration-200"
                style={{ width: `${watchedSync.syncPreviouslyWatchedPercent}%` }}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.08]">
            <div className="flex justify-between text-xs font-medium text-[#f4f1ea] mb-1.5">
              <span>Quality Target: 1080p Standard vs 4K UHD</span>
              <span className="text-[#d6d3cb] font-semibold">
                {quality.quality1080pPercent}% / {quality.quality4kPercent}%
              </span>
            </div>
            <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden flex">
              <div
                className="bg-blue-500 h-2 transition-[width] duration-200"
                style={{ width: `${quality.quality1080pPercent}%` }}
                title={`1080p: ${quality.quality1080pUsers} users`}
              />
              <div
                className="bg-purple-500 h-2 transition-[width] duration-200"
                style={{ width: `${quality.quality4kPercent}%` }}
                title={`4K: ${quality.quality4kUsers} users`}
              />
            </div>
            <div className="flex justify-between text-[11px] text-[#9e9b93] mt-1.5">
              <span>1080p ({quality.quality1080pUsers} users)</span>
              <span>4K UHD ({quality.quality4kUsers} users)</span>
            </div>
          </div>

          {customLists && (
            <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-[#d6d3cb]">
                <ListPlus size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
                <span>Custom &amp; Curated List Adoption</span>
              </div>
              <span className="text-[#9e9b93]">
                <strong className="text-[#f4f1ea]">{customLists.usersWithCustomLists}</strong> users
                • <strong className="text-amber-300">{customLists.curatedListAddedEvents}</strong>{' '}
                curated imports
              </span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
