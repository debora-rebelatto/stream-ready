import React from 'react';
import { Shield, Palette, Lock } from 'lucide-react';
import type { KpiMetrics } from '../../models';
import { Button } from '../common';
import { AdminKpiGrid } from './AdminKpiGrid';

export interface AdminDashboardBannerProps {
  isUnlocked: boolean;
  kpis: KpiMetrics | null;
  onOpenAdmin: () => void;
  onOpenDesignSystem: () => void;
}

/**
 * Single consolidated admin banner shown at the top of the user dashboard.
 * Adapts cleanly between locked (step-up verification required) and unlocked states
 * without rendering duplicate action banners.
 */
export const AdminDashboardBanner: React.FC<AdminDashboardBannerProps> = ({
  isUnlocked,
  kpis,
  onOpenAdmin,
  onOpenDesignSystem,
}) => {
  return (
    <div className="mb-6 space-y-4">
      <div
        className={`p-4 rounded-2xl bg-[#0e1015] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isUnlocked ? 'border-white/10' : 'border-amber-400/20'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-amber-300 shrink-0">
            {isUnlocked ? (
              <Shield size={18} aria-hidden="true" />
            ) : (
              <Lock size={18} aria-hidden="true" />
            )}
          </div>
          <div>
            <span className="text-xs font-semibold text-[#f4f1ea] block">
              Admin Analytics &amp; Service Adoption
            </span>
            <span className="text-[11px] text-[#9e9b93]">
              {isUnlocked
                ? 'Track conversion funnels, active retention, and platform health.'
                : 'Verify your admin passphrase or authenticator code to display live KPIs and open analytics.'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
          <Button
            variant="outline"
            size="sm"
            onClick={onOpenDesignSystem}
            icon={<Palette size={14} className="text-[#9e9b93]" />}
            className="w-full sm:w-auto font-medium bg-transparent hover:bg-white/[0.06] border-white/12 text-[#d6d3cb] hover:text-[#f4f1ea]"
          >
            Design System
          </Button>
          {isUnlocked ? (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#f4f1ea] hover:bg-white text-[#08090c] text-xs font-semibold active:scale-[0.97] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Shield size={13} aria-hidden="true" />
              <span>Open Admin Dashboard</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 text-xs font-semibold active:scale-[0.97] transition-[transform,background-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Lock size={13} aria-hidden="true" />
              <span>Unlock Admin Analytics</span>
            </button>
          )}
        </div>
      </div>

      {isUnlocked && kpis && <AdminKpiGrid kpis={kpis} />}
    </div>
  );
};
