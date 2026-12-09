import React from 'react';
import {
  Building2,
  Headphones,
  LayoutGrid,
  MapPin,
  ShieldCheck,
  Smile,
  Users,
  Zap,
} from 'lucide-react';

const VALUE_PILLARS = [
  {
    title: 'Verified Listings',
    desc: 'Only genuine & updated properties',
    icon: ShieldCheck,
    color: 'text-[#CE0000] bg-[#CE0000]/10',
  },
  {
    title: 'Local Expertise',
    desc: "Deep insights into Alwar's real estate",
    icon: Zap,
    color: 'text-[#E11D2E] bg-[#E11D2E]/10',
  },
  {
    title: 'Wide Options',
    desc: 'Homes, plots, projects & commercial spaces',
    icon: LayoutGrid,
    color: 'text-[#CE0000] bg-[#CE0000]/10',
  },
  {
    title: 'Dedicated Support',
    desc: 'Get help at every step of your property journey',
    icon: Headphones,
    color: 'text-[#E11D2E] bg-[#E11D2E]/10',
  },
];

const STATS = [
  { value: '5,000+', label: 'Property Listings', icon: Building2, color: 'text-[#CE0000]' },
  { value: '2,500+', label: 'Happy Customers', icon: Smile, color: 'text-[#E11D2E]' },
  { value: '100+', label: 'Projects Listed', icon: Users, color: 'text-[#CE0000]' },
  { value: '20+', label: 'Prime Localities', icon: MapPin, color: 'text-[#E11D2E]' },
];

export const WhyChooseSection: React.FC = () => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Propira Brand & Alwar Real Estate Visual */}
        <div className="lg:col-span-4">
          <div className="relative rounded-3xl overflow-hidden shadow-lg border border-slate-200/80 bg-[#F7F7F8]">
            <img
              src="/images/why-choose-propira.jpg"
              alt="Propira.com — Alwar's Trusted Real Estate Platform"
              className="w-full h-64 lg:h-72 object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-transparent to-transparent pointer-events-none" />
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-xl bg-white/95 backdrop-blur-md px-3 py-1.5 shadow-md border border-white/60">
                <img
                  src="/images/logo1.png"
                  alt="Propira — Your Local Property Expert"
                  className="h-6 w-auto object-contain"
                />
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#CE0000] text-white text-[10px] font-bold tracking-wide shadow-sm">
                Alwar&apos;s #1
              </span>
            </div>
          </div>
        </div>

        {/* Right Trust Pillars & Stats */}
        <div className="lg:col-span-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Why Choose <span className="text-[#CE0000]">Propira.com?</span>
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            A local, reliable and easy-to-use platform for all your real estate needs in Alwar.
          </p>

          {/* 4 Pillars */}
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {VALUE_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs font-extrabold text-slate-900">{item.title}</h3>
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4 Stat Counters */}
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {STATS.map((st) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.label}
                  className="bg-white rounded-xl border border-slate-200/80 p-3.5 flex items-center gap-3 shadow-sm"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#F7F7F8] flex items-center justify-center shrink-0">
                    <Icon className={`w-4 h-4 ${st.color}`} />
                  </div>
                  <div>
                    <div className="text-base font-extrabold text-slate-900">{st.value}</div>
                    <div className="text-[11px] font-medium text-slate-500">{st.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
