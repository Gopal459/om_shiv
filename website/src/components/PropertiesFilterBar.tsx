'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MapPin, Search, X } from 'lucide-react';

interface PropertiesFilterBarProps {
  initialSearch?: string;
  activeType?: string;
  activeCategory?: string;
  activeSubcat?: string;
}

const FILTER_PILLS = [
  { label: 'All', href: '/properties', key: 'all' },
  { label: 'Buy', href: '/properties?type=buy', key: 'type:buy' },
  { label: 'Rent', href: '/properties?type=rent', key: 'type:rent' },
  { label: 'PG / Co-Living', href: '/properties?type=pg', key: 'type:pg' },
  { label: 'Plots & Land', href: '/properties?subcat=3', key: 'subcat:3' },
  { label: 'Commercial', href: '/properties?category=2', key: 'cat:2' },
  { label: 'Industrial', href: '/properties?category=4', key: 'cat:4' },
];

const QUICK_LOCALITIES = ['Tapukara', 'RIICO', 'Neemrana', 'Scheme No. 3', 'Tijara Road', 'Bhiwadi'];

export const PropertiesFilterBar: React.FC<PropertiesFilterBarProps> = ({
  initialSearch = '',
  activeType,
  activeCategory,
  activeSubcat,
}) => {
  const router = useRouter();
  const [query, setQuery] = useState(initialSearch);

  const currentKey = activeType
    ? `type:${activeType}`
    : activeSubcat
      ? `subcat:${activeSubcat}`
      : activeCategory
        ? `cat:${activeCategory}`
        : 'all';

  const submitSearch = (nextSearch: string) => {
    const qs = new URLSearchParams();
    if (activeType) qs.set('type', activeType);
    if (activeCategory) qs.set('category', activeCategory);
    if (activeSubcat) qs.set('subcat', activeSubcat);
    if (nextSearch.trim()) qs.set('search', nextSearch.trim());
    const qStr = qs.toString();
    router.push(qStr ? `/properties?${qStr}` : '/properties');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitSearch(query);
  };

  return (
    <div className="space-y-4">
      {/* Search Bar */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <div className="flex-1 flex items-center gap-2.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-[#F5F6FB] focus-within:bg-white focus-within:border-[#291BB0] focus-within:ring-2 focus-within:ring-[#291BB0]/15 transition-all">
          <MapPin className="w-4 h-4 text-[#F04B42] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by location, project, property name or ID..."
            className="w-full text-sm text-slate-800 placeholder:text-slate-400 bg-transparent focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                submitSearch('');
              }}
              aria-label="Clear search"
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
        >
          <Search className="w-4 h-4" />
          Search
        </button>
      </form>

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
                    ? 'bg-[#291BB0] text-white shadow-sm'
                    : 'bg-[#F5F6FB] hover:bg-[#291BB0]/10 text-slate-700 hover:text-[#291BB0]'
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
                setQuery(loc);
                submitSearch(loc);
              }}
              className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-[#291BB0]/10 text-[11px] font-semibold text-[#291BB0] transition-colors cursor-pointer"
            >
              {loc}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
