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
    <section className="max-w-3xl mx-auto px-4">
      <div className="text-center max-w-md mx-auto mb-10">
        <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight mb-2">
          Frequently Asked Questions
        </h2>
        <p className="text-xs text-gray-400">
          Everything you need to know about Good Quality Tracker.
        </p>
      </div>

      <div className="divide-y divide-white/10 rounded-2xl bg-[#141624] border border-white/10 overflow-hidden shadow-xl">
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
            className="group transition-colors"
          >
            <summary className="list-none [&::-webkit-details-marker]:hidden w-full p-4 sm:p-5 flex items-center justify-between gap-4 text-left hover:bg-white/2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-purple-400">
              <span className="text-sm font-semibold text-white">{faq.q}</span>
              <span className="text-gray-400 shrink-0 transition-transform duration-200 group-open:rotate-180">
                <ChevronDown size={18} aria-hidden="true" />
              </span>
            </summary>
            <div className="px-4 sm:px-5 pb-5 text-xs text-gray-300 leading-relaxed">
              {faq.a}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
};
