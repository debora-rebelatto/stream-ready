import React from 'react';

export type StatCardTheme = 'neutral' | 'purple' | 'emerald' | 'amber' | 'blue' | 'rose';

export interface StatCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  theme?: StatCardTheme;
  pulseDot?: boolean;
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtitle,
  icon,
  theme = 'neutral',
  pulseDot = false,
  className = '',
}) => {
  const containerClasses: Record<StatCardTheme, string> = {
    neutral: 'bg-[#0e1015] border-white/10',
    purple: 'bg-[#0e1015] border-white/10',
    emerald: 'bg-[#0e1015] border-emerald-400/25',
    amber: 'bg-[#0e1015] border-amber-400/25',
    blue: 'bg-[#0e1015] border-white/10',
    rose: 'bg-[#0e1015] border-rose-400/25',
  };

  const headerColorClasses: Record<StatCardTheme, string> = {
    neutral: 'text-[#9e9b93]',
    purple: 'text-[#9e9b93]',
    emerald: 'text-emerald-400',
    amber: 'text-amber-300',
    blue: 'text-[#9e9b93]',
    rose: 'text-rose-400',
  };

  const valueColorClasses: Record<StatCardTheme, string> = {
    neutral: 'text-[#f4f1ea]',
    purple: 'text-[#f4f1ea]',
    emerald: 'text-emerald-300',
    amber: 'text-amber-200',
    blue: 'text-[#f4f1ea]',
    rose: 'text-rose-300',
  };

  const dotColorClasses: Record<StatCardTheme, string> = {
    neutral: 'bg-gray-400',
    purple: 'bg-purple-400',
    emerald: 'bg-emerald-400',
    amber: 'bg-amber-400',
    blue: 'bg-blue-400',
    rose: 'bg-rose-400',
  };

  return (
    <div
      className={`border rounded-2xl p-4 sm:p-5 shadow-sm ${containerClasses[theme]} ${className}`.trim()}
    >
      <div
        className={`flex items-center gap-2 text-xs font-semibold mb-1.5 ${headerColorClasses[theme]}`}
      >
        {pulseDot && (
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full animate-pulse motion-reduce:animate-none ${dotColorClasses[theme]}`}
          />
        )}
        {icon && <span className="shrink-0">{icon}</span>}
        <span className="truncate">{label}</span>
      </div>
      <div
        className={`text-2xl sm:text-3xl font-black tracking-tight tabular-nums ${valueColorClasses[theme]}`}
      >
        {value}
      </div>
      {subtitle && <div className="text-[11px] text-gray-400 mt-1">{subtitle}</div>}
    </div>
  );
};
