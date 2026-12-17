import React from 'react';
import { Clock, FileCheck2, ShieldCheck, UserCheck } from 'lucide-react';

const TRUST_ITEMS = [
  {
    icon: ShieldCheck,
    title: 'On-Site Checked',
    desc: 'Alwar team physically checks property & location',
  },
  {
    icon: UserCheck,
    title: 'Direct Connect',
    desc: 'Connect smoothly with property owners & builders',
  },
  {
    icon: FileCheck2,
    title: 'Registry & Patta Support',
    desc: 'Guidance for UIT, RIICO, Society Patta & Registry',
  },
  {
    icon: Clock,
    title: '24-Hour Review',
    desc: 'Listings reviewed and published within 24 hours',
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
