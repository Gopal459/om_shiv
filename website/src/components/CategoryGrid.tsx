import React from 'react';
import Link from 'next/link';
import {
  BedDouble,
  Building2,
  Factory,
  Home,
  Landmark,
  MapPinned,
  Store,
  Trees,
} from 'lucide-react';

const CATEGORIES = [
  {
    label: 'Residential Properties',
    href: '/properties/residential',
    icon: Home,
    color: 'text-[#E11D2E]',
  },
  {
    label: 'Commercial Properties',
    href: '/properties/commercial',
    icon: Building2,
    color: 'text-[#CE0000]',
  },
  {
    label: 'Plots & Land',
    href: '/properties/plots-land',
    icon: MapPinned,
    color: 'text-[#CE0000]',
  },
  {
    label: 'New Projects',
    href: '/projects',
    icon: Landmark,
    color: 'text-[#E11D2E]',
  },
  {
    label: 'PG / Co-Living',
    href: '/pg',
    icon: BedDouble,
    color: 'text-[#CE0000]',
  },
  {
    label: 'Shops & Showrooms',
    href: '/properties/shops-showrooms',
    icon: Store,
    color: 'text-[#E11D2E]',
  },
  {
    label: 'Industrial & Warehouses',
    href: '/properties/industrial',
    icon: Factory,
    color: 'text-[#CE0000]',
  },
  {
    label: 'Agricultural Land',
    href: '/properties/agricultural-land',
    icon: Trees,
    color: 'text-[#E11D2E]',
  },
];

export const CategoryGrid: React.FC = () => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-4 relative z-10">
      <div className="flex overflow-x-auto scrollbar-hide gap-2.5 pb-1 sm:pb-0 sm:grid sm:grid-cols-4 lg:grid-cols-8 sm:gap-3">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          return (
            <Link
              key={cat.label}
              href={cat.href}
              className="group shrink-0 w-28 sm:w-auto bg-white rounded-xl border border-slate-200/80 hover:border-[#CE0000]/40 p-3 sm:p-4 flex flex-col items-center text-center shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-300"
            >
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#F7F7F8] group-hover:bg-[#CE0000]/10 flex items-center justify-center mb-2 transition-colors">
                <Icon className={`w-4 h-4 sm:w-5 sm:h-5 ${cat.color}`} />
              </div>
              <span className="text-[11px] sm:text-xs font-bold text-slate-800 group-hover:text-[#CE0000] leading-snug">
                {cat.label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
};
