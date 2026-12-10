import React, { useState } from 'react';
import { ShieldAlert, CheckCircle2, Tv } from 'lucide-react';
import { CURATED_RECOMMENDED_MOVIES } from '../../utils';

type ProjectionMode = 'ready' | 'cam';

const FEATURED_FILM = CURATED_RECOMMENDED_MOVIES[0];

export const ProjectionQualityStage: React.FC = () => {
  const [mode, setMode] = useState<ProjectionMode>('ready');
  const isReady = mode === 'ready';

  return (
    <div className="w-full">
      <div className="rounded-2xl bg-[#0e1015] border border-white/10 overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
        {/* Top Screening Bar */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#0a0c10]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 transition-colors duration-200 ${
                isReady ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span className="font-mono-tech text-[11px] tracking-wide text-[#9e9b93] truncate">
              {isReady ? 'VERIFIED MASTER · STREMIO HOME' : 'FILTERED STREAM · HELD IN QUEUE'}
            </span>
          </div>

          <div
            role="group"
            aria-label="Compare stream quality"
            className="inline-flex items-center p-0.5 rounded-lg bg-white/5 border border-white/10 shrink-0"
          >
            <button
              type="button"
              aria-pressed={!isReady}
              onClick={() => setMode('cam')}
              className={`px-2.5 py-1 rounded-md font-mono-tech text-[11px] font-medium transition-[background-color,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 ${
                !isReady
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                  : 'text-[#9e9b93] hover:text-[#f4f1ea] border border-transparent'
              }`}
            >
              HDCAM
            </button>
            <button
              type="button"
              aria-pressed={isReady}
              onClick={() => setMode('ready')}
              className={`px-2.5 py-1 rounded-md font-mono-tech text-[11px] font-medium transition-[background-color,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/80 ${
                isReady
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'text-[#9e9b93] hover:text-[#f4f1ea] border border-transparent'
              }`}
            >
              4K WEB-DL
            </button>
          </div>
        </div>

        {/* Widescreen Cinema Frame */}
        <div className="relative aspect-16/10 w-full bg-[#08090c] overflow-hidden ring-1 ring-inset ring-white/10">
          <img
            src={FEATURED_FILM.banner || FEATURED_FILM.poster}
            alt={`${FEATURED_FILM.name} (${FEATURED_FILM.year}) cinema preview`}
            width={960}
            height={600}
            className={`w-full h-full object-cover transition-[filter,transform,opacity] duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
              isReady
                ? 'blur-0 scale-100 contrast-105 brightness-95 saturate-105'
                : 'blur-[7px] scale-105 contrast-75 brightness-65 saturate-50'
            }`}
          />

          {/* Subtle Cinema Letterbox Gradient */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-linear-to-t from-[#08090c] via-[#08090c]/30 to-black/25 pointer-events-none"
          />

          {/* Status Stamp */}
          <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-mono-tech text-[11px] font-semibold backdrop-blur-md border transition-colors duration-200 ${
                isReady
                  ? 'bg-emerald-950/80 text-emerald-200 border-emerald-400/35'
                  : 'bg-amber-950/85 text-amber-200 border-amber-400/35'
              }`}
            >
              {isReady ? (
                <>
                  <CheckCircle2 size={13} aria-hidden="true" className="text-emerald-400" />
                  <span>READY · 2160p HDR10</span>
                </>
              ) : (
                <>
                  <ShieldAlert size={13} aria-hidden="true" className="text-amber-400" />
                  <span>BLOCKED · HDCAM / TS</span>
                </>
              )}
            </span>

            <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/65 backdrop-blur-md border border-white/10 font-mono-tech text-[10px] text-[#f4f1ea]/80">
              {isReady ? 'ATMOS 5.1 · 18.4 GB' : '480p CAM · LINE AUDIO'}
            </span>
          </div>

          {/* Film Caption & Sync Readout */}
          <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="font-editorial text-2xl sm:text-3xl text-[#f4f1ea] leading-none truncate">
                {FEATURED_FILM.name}
              </p>
              <p className="font-mono-tech text-[11px] text-[#9e9b93] mt-1.5 tabular-nums">
                {FEATURED_FILM.year} · IMDb {FEATURED_FILM.imdbRating}
              </p>
            </div>

            <div className="text-right shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-medium ${
                  isReady ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                <Tv size={13} aria-hidden="true" />
                <span>{isReady ? 'On your TV now' : 'Waiting for clean release'}</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-center sm:text-right font-mono-tech text-[11px] text-[#9e9b93]/80">
        Toggle above to preview how Good Quality Tracker filters streams before they reach Stremio.
      </p>
    </div>
  );
};
