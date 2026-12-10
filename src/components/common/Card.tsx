import React from 'react';

export type CardVariant =
  | 'default'
  | 'elevated'
  | 'interactive'
  | 'purple'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'blue';

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: CardPadding;
  header?: React.ReactNode;
  footer?: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({
  variant = 'default',
  padding = 'md',
  header,
  footer,
  className = '',
  children,
  ...props
}) => {
  const variantClasses: Record<CardVariant, string> = {
    default: 'bg-[#0e1015] border-white/10',
    elevated: 'bg-[#12151d] border-white/12 shadow-md',
    interactive:
      'bg-[#0e1015] border-white/10 hover:border-white/25 hover:-translate-y-0.5 hover:shadow-xl transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 cursor-pointer',
    purple: 'bg-[#0e1015] border-purple-400/25',
    emerald: 'bg-[#0e1015] border-emerald-400/25',
    amber: 'bg-[#0e1015] border-amber-400/25',
    rose: 'bg-[#0e1015] border-rose-400/25',
    blue: 'bg-[#0e1015] border-blue-400/25',
  };

  const paddingClasses: Record<CardPadding, string> = {
    none: 'p-0',
    sm: 'p-3.5 sm:p-4',
    md: 'p-5 sm:p-6',
    lg: 'p-6 sm:p-8',
  };

  return (
    <div
      className={`border rounded-2xl shadow-sm ${variantClasses[variant]} ${paddingClasses[padding]} ${className}`.trim()}
      {...props}
    >
      {header && <div className="pb-3.5 mb-4 border-b border-white/10">{header}</div>}
      {children}
      {footer && <div className="pt-3.5 mt-4 border-t border-white/10">{footer}</div>}
    </div>
  );
};
