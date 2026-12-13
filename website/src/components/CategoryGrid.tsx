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
  { label: 'Residential', href: '/properties/residential', icon: Home },
  { label: 'Commercial', href: '/properties/commercial', icon: Building2 },
  { label: 'Plots & Land', href: '/properties/plots-land', icon: MapPinned },
  { label: 'Projects', href: '/projects', icon: Landmark },
  { label: 'PG / Co-Live', href: '/pg', icon: BedDouble },
  { label: 'Shops', href: '/properties/shops-showrooms', icon: Store },
  { label: 'Industrial', href: '/properties/industrial', icon: Factory },
  { label: 'Agri / Farm', href: '/properties/agricultural-land', icon: Trees },
];

export const CategoryGrid: React.FC = () => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
      <div className="grid grid-cols-4 lg:grid-cols-8 gap-2 sm:gap-2.5">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          return (
            <Link
              key={cat.label}
              href={cat.href}
              className="group h-[72px] bg-white rounded-xl border border-slate-200/80 hover:border-[#D7191F]/50 px-1.5 py-2 flex flex-col items-center justify-center text-center shadow-xs hover:shadow-md transition-all"
            >
              <Icon className="w-5 h-5 text-[#D7191F] mb-1 shrink-0" />
              <span className="text-[11px] sm:text-xs font-semibold text-slate-800 group-hover:text-[#D7191F] leading-tight truncate max-w-full">
                {cat.label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
};
