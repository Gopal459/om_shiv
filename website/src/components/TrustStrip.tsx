import React from 'react';
import { BookMarked, Headphones, SquareCheckBig, ThumbsUp } from 'lucide-react';

const TRUST_ITEMS = [
  {
    icon: SquareCheckBig,
    title: 'Free Assistance',
    desc: 'We will help you to navigate through the tough terrains of legal and documentation.',
  },
  {
    icon: BookMarked,
    title: 'Credibility Assurance',
    desc: 'We work only with genuine prospects and regularly filter the solid ones from spam.',
  },
  {
    icon: ThumbsUp,
    title: 'Time-Saving',
    desc: 'We remove the clutter and bring you to the ones who are genuinely interested to deal with you.',
  },
  {
    icon: Headphones,
    title: 'End-to-end Support',
    desc: 'Anything suspicious or little out-of-the-place, don’t worry, Propira Hai Na!',
  },
];

export const TrustStrip: React.FC = () => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="rounded-2xl border border-slate-200/80 bg-[#F7F7F8] px-4 sm:px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
        {TRUST_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 text-[#D7191F] flex items-center justify-center shrink-0 shadow-xs">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                  {item.title}
                </div>
                <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                  {item.desc}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
