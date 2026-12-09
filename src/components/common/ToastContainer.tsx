import React, { useEffect, useRef } from 'react';
import { useToast } from '../../context/useAppContext';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !supportsPopover || typeof el.showPopover !== 'function') return;

    if (toasts.length > 0) {
      if (!el.matches(':popover-open')) {
        el.showPopover();
      }
    } else if (el.matches(':popover-open')) {
      el.hidePopover();
    }
  }, [toasts.length, supportsPopover]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      {...(supportsPopover ? { popover: 'manual' } : {})}
      className={`fixed inset-auto bottom-4 inset-x-3 sm:inset-x-auto sm:bottom-6 sm:right-6 m-0 p-0 border-0 bg-transparent z-50 flex-col items-center sm:items-end gap-2 sm:gap-2.5 sm:max-w-sm sm:w-full pointer-events-none ${
        toasts.length > 0 ? 'flex' : 'hidden'
      }`}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:p-3.5 rounded-lg sm:rounded-xl border shadow-xl backdrop-blur-md transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] animate-in slide-in-from-bottom-3 sm:slide-in-from-right-5 motion-reduce:transition-none motion-reduce:animate-none w-auto max-w-[calc(100vw-1.5rem)] sm:w-full ${
            t.type === 'success'
              ? 'bg-[#151824]/95 border-emerald-500/50 text-emerald-300'
              : t.type === 'error'
                ? 'bg-[#151824]/95 border-red-500/50 text-red-300'
                : 'bg-[#151824]/95 border-purple-500/50 text-purple-200'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            {t.type === 'success' ? (
              <CheckCircle2
                aria-hidden="true"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0"
              />
            ) : t.type === 'error' ? (
              <AlertCircle
                aria-hidden="true"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-red-400 shrink-0"
              />
            ) : (
              <Info
                aria-hidden="true"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-purple-400 shrink-0"
              />
            )}
            <span className="text-[11px] sm:text-xs font-medium leading-snug line-clamp-2">
              {t.message}
            </span>
          </div>

          <button
            type="button"
            onClick={() => removeToast(t.id)}
            aria-label="Dismiss notification"
            className="p-0.5 sm:p-1 text-gray-400 hover:text-white rounded active:scale-[0.96] transition-[transform,color] duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/80"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
};
