import React from 'react';
import { ChevronDown } from 'lucide-react';

export interface FaqItem {
  q: string;
  a: string;
}

export interface LandingFaqSectionProps {
  faqs: FaqItem[];
  openFaq?: number | null;
  setOpenFaq?: (idx: number | null) => void;
}

export const LandingFaqSection: React.FC<LandingFaqSectionProps> = ({
  faqs,
  openFaq,
  setOpenFaq,
}) => {
  return (
    <section className="max-w-4xl mx-auto px-4">
      <div className="mb-8">
        <h2 className="text-2xl sm:text-3xl font-semibold text-[#f4f1ea] tracking-[-0.025em] leading-tight mb-2">
          Common questions
        </h2>
      </div>

      <div className="divide-y divide-white/10 border-y border-white/10">
        {faqs.map((faq, idx) => (
          <details
            key={idx}
            name="faq"
            open={openFaq === idx}
            onToggle={(e) => {
              if (!setOpenFaq) return;
              const isNowOpen = e.currentTarget.open;
              if (isNowOpen) {
                setOpenFaq(idx);
              } else if (openFaq === idx) {
                setOpenFaq(null);
              }
            }}
            className="group"
          >
            <summary className="list-none [&::-webkit-details-marker]:hidden w-full py-5 flex items-center justify-between gap-4 text-left hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 rounded-lg">
              <span className="text-sm sm:text-base font-medium text-[#f4f1ea]">{faq.q}</span>
              <span className="text-[#9e9b93] shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-open:rotate-180 motion-reduce:transition-none">
                <ChevronDown size={18} aria-hidden="true" />
              </span>
            </summary>
            <div className="pb-5 pr-8 text-xs sm:text-sm text-[#a8a49c] leading-relaxed max-w-3xl">
              {faq.a}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
};
