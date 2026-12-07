'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { slugifySegment } from '@/lib/seoRoutes';

interface PropertiesFilterBarProps {
  initialSearch?: string;
  activeType?: string;
  activeCategory?: string;
  activeSubcat?: string;
  basePath?: string;
}

const FILTER_PILLS = [
  { label: 'All', href: '/properties', key: 'all' },
  { label: 'Buy', href: '/buy', key: 'type:buy' },
  { label: 'Rent', href: '/rent', key: 'type:rent' },
  { label: 'PG / Co-Living', href: '/pg', key: 'type:pg' },
  { label: 'Plots & Land', href: '/properties/plots-land', key: 'subcat:3' },
  { label: 'Commercial', href: '/properties/commercial', key: 'cat:2' },
  { label: 'Industrial', href: '/properties/industrial', key: 'cat:4' },
];

const QUICK_LOCALITIES = ['Tapukara', 'RIICO', 'Neemrana', 'Scheme No. 3', 'Tijara Road', 'Bhiwadi'];

export const PropertiesFilterBar: React.FC<PropertiesFilterBarProps> = ({
  initialSearch = '',
  activeType,
  activeCategory,
  activeSubcat,
  basePath = '/properties',
}) => {
  const router = useRouter();

  const currentKey = activeType
    ? `type:${activeType}`
    : activeSubcat
      ? `subcat:${activeSubcat}`
      : activeCategory
        ? `cat:${activeCategory}`
        : 'all';

  const submitSearch = (nextSearch: string) => {
    const trimmed = nextSearch.trim();
    if (!trimmed) {
      router.push(basePath.startsWith('/properties/location/') ? '/properties' : basePath);
      return;
    }
    if (!activeType && !activeCategory && !activeSubcat) {
      router.push(`/properties/location/${slugifySegment(trimmed)}`);
      return;
    }
    const qs = new URLSearchParams({ search: trimmed });
    router.push(`${basePath}?${qs.toString()}`);
  };

  return (
    <div>
      {/* Filter Pills + Quick Localities */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTER_PILLS.map((pill) => {
            const isActive = currentKey === pill.key;
            return (
              <Link
                key={pill.label}
                href={pill.href}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  isActive
                    ? 'bg-[#CE0000] text-white shadow-sm'
                    : 'bg-[#F7F7F8] hover:bg-[#CE0000]/10 text-slate-700 hover:text-[#CE0000]'
                }`}
              >
                {pill.label}
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Popular:</span>
          {QUICK_LOCALITIES.map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => {
                submitSearch(loc);
              }}
              className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-[#CE0000]/10 text-[11px] font-semibold text-[#CE0000] transition-colors cursor-pointer"
            >
              {loc}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
