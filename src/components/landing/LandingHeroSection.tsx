import React from 'react';
import { ArrowRight, Play, Check } from 'lucide-react';
import { ProjectionQualityStage } from './ProjectionQualityStage';

export interface LandingHeroSectionProps {
  installUrl: string;
  onOpenLogin: () => void;
  onInstallClick: (e: React.MouseEvent) => void;
  onCopy: () => void;
  onOpenQrModal: () => void;
}

export const LandingHeroSection: React.FC<LandingHeroSectionProps> = ({
  installUrl,
  onOpenLogin,
  onInstallClick,
}) => {
  return (
    <section className="max-w-6xl mx-auto pt-4 sm:pt-10 px-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Editorial Left Column */}
        <div className="lg:col-span-6 text-left">
          <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold text-[#f4f1ea] tracking-[-0.03em] leading-[1.06] mb-6">
            Watch new cinema the way it was{' '}
            <span className="font-editorial italic font-normal text-[#f4f1ea] tracking-[-0.01em] text-[1.12em]">
              meant to be seen.
            </span>
          </h1>

          <p className="text-base sm:text-lg text-[#a8a49c] max-w-xl leading-relaxed mb-8">
            Track upcoming films and let our cloud engine monitor release sources 24/7. Shaky CAM
            recordings stay blocked; verified{' '}
            <strong className="text-[#f4f1ea] font-medium">1080p FHD &amp; 4K UHD</strong> releases
            land straight on your Smart TV home screen.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-5">
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#f4f1ea] hover:bg-white text-[#08090c] font-semibold text-sm active:scale-[0.97] motion-reduce:active:scale-100 transition-[transform,background-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#08090c]"
            >
              <span>Connect Stremio &amp; Start Tracking</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>

            <a
              href={installUrl || '#'}
              onClick={onInstallClick}
              className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/12 hover:border-white/25 text-[#f4f1ea] font-medium text-sm active:scale-[0.97] motion-reduce:active:scale-100 transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/80"
            >
              <Play size={13} fill="currentColor" aria-hidden="true" className="text-purple-400" />
              <span>Install Addon</span>
            </a>
          </div>

          <p className="text-xs text-[#8f8b83] leading-relaxed max-w-lg mb-8">
            Stremio addons are read-only inside the player — connect your Stremio account once here
            to add movies and auto-sync across every TV and device.
          </p>

          <div className="pt-6 border-t border-white/10 flex flex-wrap items-center gap-x-6 gap-y-2.5 font-mono-tech text-[11px] text-[#9e9b93]">
            <span className="inline-flex items-center gap-1.5">
              <Check size={13} aria-hidden="true" className="text-emerald-400" />
              <span>100% Free &amp; Open Source</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check size={13} aria-hidden="true" className="text-emerald-400" />
              <span>Zero Ads or Telemetry</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check size={13} aria-hidden="true" className="text-emerald-400" />
              <span>Smart TV &amp; Debrid Ready</span>
            </span>
          </div>
        </div>

        {/* Interactive Screening Stage */}
        <div className="lg:col-span-6">
          <ProjectionQualityStage />
        </div>
      </div>
    </section>
  );
};
