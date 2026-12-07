'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Compass, Loader2, MapPin, Search } from 'lucide-react';

const SEARCH_TABS = [
  { key: 'buy', label: 'Buy' },
  { key: 'rent', label: 'Rent' },
  { key: 'pg', label: 'PG / Co-Living' },
  { key: 'projects', label: 'Projects' },
] as const;

const POPULAR_SEARCHES = [
  'Tapukara',
  'RIICO',
  'Neemrana',
  'Matsya Industrial Area',
  'Bhiwadi',
];

export const HeroSearch: React.FC = () => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'buy' | 'rent' | 'pg' | 'projects'>('buy');
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  const triggerNavigation = (targetUrl: string) => {
    if (isSearching) return;
    setIsSearching(true);
    setTimeout(() => {
      router.push(targetUrl);
    }, 180);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSearching) return;
    const trimmed = query.trim();
    if (activeTab === 'projects') {
      triggerNavigation(trimmed ? `/projects?search=${encodeURIComponent(trimmed)}` : '/projects');
      return;
    }
    const base = activeTab === 'rent' ? '/rent' : activeTab === 'pg' ? '/pg' : '/buy';
    triggerNavigation(trimmed ? `${base}?search=${encodeURIComponent(trimmed)}&ai=1` : base);
  };

  return (
    <section className="relative overflow-hidden min-h-[560px] lg:min-h-[640px] flex items-center bg-[#F5F6FB] border-b border-slate-100">
      {/* Full-bleed Heritage Backdrop Image */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src="/images/hero-alwar-palace.jpg"
          alt="Alwar City Palace and Heritage Architecture"
          onError={(e) => {
            e.currentTarget.src = '/images/hero-alwar-palace.svg';
          }}
          className="w-full h-full object-cover object-right md:object-center"
        />
        {/* Crisp left-only readability gradient — keeps palace & lake vibrant */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(248,249,254,0.96) 0%, rgba(248,249,254,0.88) 34%, rgba(248,249,254,0.42) 56%, rgba(248,249,254,0.05) 78%, rgba(248,249,254,0) 100%)',
          }}
        />
        {/* Soft bottom edge blend into CategoryGrid */}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white/80 to-transparent" />
      </div>

      <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
        <div className="max-w-2xl">
          {/* Trust Pill */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#291BB0]/15 shadow-sm text-xs font-semibold text-slate-700 mb-4">
            <Compass className="w-3.5 h-3.5 text-[#291BB0]" />
            Alwar&apos;s Trusted Property Platform
          </div>

          {/* Headline */}
          <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-extrabold text-slate-900 leading-[1.15] tracking-tight">
            Find, Buy, Rent &amp; Invest
            <br />
            Properties in <span className="text-[#F04B42]">Alwar</span>
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-xl">
            Homes, plots, commercial spaces and verified projects — all in one place.
          </p>

          {/* Search Widget */}
          <div
            className={`relative mt-6 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-[0_14px_40px_rgba(41,27,176,0.08)] p-4 transition-all duration-200 ${
              isSearching ? 'opacity-90 scale-[0.99]' : ''
            }`}
          >
            {isSearching && (
              <div className="absolute top-0 left-0 right-0 h-1 bg-[#291BB0]/15 overflow-hidden rounded-t-2xl">
                <div className="h-full w-1/2 bg-gradient-to-r from-[#291BB0] to-[#F04B42] animate-pulse" />
              </div>
            )}
            {/* 4 Tabs */}
            <div className="flex flex-wrap gap-2 mb-3">
              {SEARCH_TABS.map((t) => {
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#291BB0] text-white shadow-sm'
                        : 'bg-[#F5F6FB] text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus-within:border-[#291BB0] focus-within:ring-2 focus-within:ring-[#291BB0]/15">
                <MapPin className="w-4 h-4 text-[#F04B42] shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Describe what you want (e.g. 3 BHK apartment in Jaipur under ₹80 lakh)..."
                  className="w-full text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-bold shadow-sm hover:shadow-md transition-all cursor-pointer disabled:opacity-75"
              >
                {isSearching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                {isSearching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {/* Popular Searches */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500">Popular Searches:</span>
              {POPULAR_SEARCHES.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => {
                    const slug = loc
                      .toLowerCase()
                      .trim()
                      .replace(/&/g, 'and')
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-+|-+$/g, '');
                    setQuery(loc);
                    triggerNavigation(`/properties/location/${slug}`);
                  }}
                  className="px-2.5 py-1 rounded-md bg-[#F5F6FB] hover:bg-[#291BB0]/10 text-[11px] font-semibold text-[#291BB0] transition-colors cursor-pointer"
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom-right Location Badge */}
        <div className="hidden lg:flex items-center gap-2 absolute right-8 bottom-6 px-3.5 py-2 rounded-full bg-white/95 shadow-lg border border-slate-100 text-xs font-bold text-slate-800">
          <MapPin className="w-3.5 h-3.5 text-[#F04B42]" />
          Alwar, Rajasthan
        </div>
      </div>
    </section>
  );
};
