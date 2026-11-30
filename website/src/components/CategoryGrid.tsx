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
} from 'lucide-react';

const CATEGORIES = [
  {
    label: 'Residential Properties',
    href: '/properties?category=1',
    icon: Home,
    color: 'text-[#F04B42]',
  },
  {
    label: 'Commercial Properties',
    href: '/properties?category=2',
    icon: Building2,
    color: 'text-[#291BB0]',
  },
  {
    label: 'Plots & Land',
    href: '/properties?subcat=3',
    icon: MapPinned,
    color: 'text-[#291BB0]',
  },
  {
    label: 'New Projects',
    href: '/projects',
    icon: Landmark,
    color: 'text-[#F04B42]',
  },
  {
    label: 'PG / Co-Living',
    href: '/properties?type=pg',
    icon: BedDouble,
    color: 'text-[#291BB0]',
  },
  {
    label: 'Shops & Showrooms',
    href: '/properties?subcat=6',
    icon: Store,
    color: 'text-[#F04B42]',
  },
  {
    label: 'Industrial & Warehouses',
    href: '/properties?category=4',
    icon: Factory,
    color: 'text-[#291BB0]',
  },
];

export const CategoryGrid: React.FC = () => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-4 relative z-10">
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          return (
            <Link
              key={cat.label}
              href={cat.href}
              className="group bg-white rounded-xl border border-slate-200/80 hover:border-[#291BB0]/40 p-4 flex flex-col items-center text-center shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-300"
            >
              <div className="w-11 h-11 rounded-xl bg-[#F5F6FB] group-hover:bg-[#291BB0]/10 flex items-center justify-center mb-2.5 transition-colors">
                <Icon className={`w-5 h-5 ${cat.color}`} />
              </div>
              <span className="text-xs font-bold text-slate-800 group-hover:text-[#291BB0] leading-snug">
                {cat.label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
};
