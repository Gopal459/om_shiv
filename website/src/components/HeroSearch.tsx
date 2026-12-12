'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Compass, Loader2, MapPin, Mic, MicOff, Search } from 'lucide-react';
import { useAdvisorVoice } from '@/hooks/useAdvisorVoice';
import { suggestLocalitiesAndProjects } from '@/lib/alwarLocalities';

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
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  const triggerNavigation = (targetUrl: string) => {
    if (isSearching) return;
    setIsSearching(true);
    setTimeout(() => {
      router.push(targetUrl);
    }, 180);
  };

  const triggerSearchFor = (rawText: string) => {
    if (isSearching) return;
    const trimmed = rawText.trim();
    if (activeTab === 'projects') {
      triggerNavigation(trimmed ? `/projects?search=${encodeURIComponent(trimmed)}` : '/projects');
      return;
    }
    const base = activeTab === 'rent' ? '/rent' : activeTab === 'pg' ? '/pg' : '/buy';
    triggerNavigation(trimmed ? `${base}?search=${encodeURIComponent(trimmed)}&ai=1` : base);
  };

  const triggerSearchRef = useRef<(t: string) => void>(() => {});
  triggerSearchRef.current = triggerSearchFor;

  const { isListening, voiceError, setVoiceError, toggleVoiceInput } = useAdvisorVoice({
    onTranscriptReady: (spoken) => {
      setQuery(spoken);
      triggerSearchRef.current(spoken);
    },
    onInterimTranscript: (interim) => {
      if (interim) setQuery(interim);
    },
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSearchFor(query);
  };

  return (
    <section className="relative overflow-hidden min-h-[410px] sm:min-h-[540px] lg:min-h-[620px] flex items-center bg-[#F7F7F8] border-b border-slate-100">
      {/* Full-bleed Heritage Backdrop Image */}
      <div className="absolute inset-0 pointer-events-none">
        <img
          src="/images/hero-alwar-palace.webp"
          alt="Alwar City Palace and Heritage Architecture"
          fetchPriority="high"
          decoding="async"
          onError={(e) => {
            e.currentTarget.src = '/images/hero-alwar-palace.svg';
          }}
          className="w-full h-full object-cover object-right md:object-center"
        />
        {/* Crisp left-only readability gradient — keeps palace & lake vibrant while making subtitle legible */}
        <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-white/95 via-white/80 to-white/20" />
        <div className="md:hidden absolute inset-0 bg-gradient-to-b from-white/95 via-white/85 to-white/60" />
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

      <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-10 sm:pt-14 sm:pb-20 lg:pt-20 lg:pb-24">
        <div className="max-w-2xl">
          {/* Trust Pill */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#CE0000]/15 shadow-sm text-[11px] sm:text-xs font-semibold text-slate-700 mb-3 sm:mb-4">
            <Compass className="w-3.5 h-3.5 text-[#CE0000]" />
            Alwar&apos;s Trusted Property Platform
          </div>

          {/* Headline */}
          <h1 className="text-2xl sm:text-4xl lg:text-[44px] font-extrabold text-slate-900 leading-[1.15] tracking-tight">
            Find, Buy, Rent &amp; Invest
            <br />
            Properties in <span className="text-[#E11D2E]">Alwar</span>
          </h1>
          <p className="mt-2 sm:mt-3 text-xs sm:text-base text-slate-700 max-w-xl">
            Homes, plots, commercial spaces and verified projects — all in one place.
          </p>

          {/* Search Widget */}
          <div
            className={`relative mt-6 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-[0_14px_40px_rgba(41,27,176,0.08)] p-4 transition-all duration-200 ${
              isSearching ? 'opacity-90 scale-[0.99]' : ''
            }`}
          >
            {isSearching && (
              <div className="absolute top-0 left-0 right-0 h-1 bg-[#CE0000]/15 overflow-hidden rounded-t-2xl">
                <div className="h-full w-1/2 bg-gradient-to-r from-[#CE0000] to-[#E11D2E] animate-pulse" />
              </div>
            )}
            {/* 4 Tabs */}
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide whitespace-nowrap mb-3">
              {SEARCH_TABS.map((t) => {
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`shrink-0 px-3 sm:px-4 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#CE0000] text-white shadow-sm'
                        : 'bg-[#F7F7F8] text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white focus-within:border-[#CE0000] focus-within:ring-2 focus-within:ring-[#CE0000]/15">
                  <MapPin className="w-4 h-4 text-[#E11D2E] shrink-0" />
                  <input
                    type="text"
                    value={query}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setShowSuggestions(true);
                    }}
                    placeholder={
                      isListening
                        ? 'Listening... speak your property requirement'
                        : 'Search Alwar colony, Scheme 1-10, Aravali Vihar, Kala Kuan...'
                    }
                    className="w-full text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    disabled={isSearching}
                    title={isListening ? 'Stop voice search' : 'Search by voice'}
                    aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
                    className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                      isListening
                        ? 'bg-[#CE0000] text-white animate-pulse ring-2 ring-[#CE0000]/25'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-[#CE0000]'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                </div>

                {showSuggestions && (() => {
                  const suggestions = suggestLocalitiesAndProjects(query, [
                    'Shreeji Residency',
                    'Aravalli Greens',
                    'Royal Heritage Villa',
                    'Ashiana Imperial',
                    'Tapukara Heritage Enclave',
                    'Alwar Trade Center',
                  ]);
                  if (suggestions.length === 0) return null;
                  return (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden text-left">
                      {suggestions.map((item) => (
                        <button
                          key={`${item.kind}-${item.label}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setQuery(item.label);
                            setShowSuggestions(false);
                          }}
                          className="w-full px-3.5 py-2 text-xs hover:bg-[#F7F7F8] flex items-center justify-between gap-2 text-slate-800 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-semibold truncate">
                            <MapPin className="w-3.5 h-3.5 text-[#CE0000] shrink-0" />
                            {item.label}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 shrink-0">
                            {item.kind}
                          </span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#E11D2E] hover:bg-[#B80000] text-white text-sm font-bold shadow-sm hover:shadow-md transition-all cursor-pointer disabled:opacity-75"
              >
                {isSearching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                {isSearching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {(isListening || voiceError) && (
              <div className="mt-2 flex items-center justify-between px-3 py-1.5 rounded-lg bg-red-50 text-[11px] font-semibold text-[#CE0000]">
                <span>{isListening ? 'Listening... Speak now' : voiceError}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (isListening) toggleVoiceInput();
                    setVoiceError(null);
                  }}
                  className="underline cursor-pointer"
                >
                  {isListening ? 'Stop' : 'Dismiss'}
                </button>
              </div>
            )}

            {/* Popular Searches */}
            <div className="mt-3 flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide whitespace-nowrap pb-0.5">
              <span className="shrink-0 text-[11px] font-semibold text-slate-500">Popular:</span>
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
                  className="shrink-0 px-2.5 py-1 rounded-md bg-[#F7F7F8] hover:bg-[#CE0000]/10 text-[11px] font-semibold text-[#CE0000] transition-colors cursor-pointer"
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom-right Location Badge */}
        <div className="hidden lg:flex items-center gap-2 absolute right-8 bottom-6 px-3.5 py-2 rounded-full bg-white/95 shadow-lg border border-slate-100 text-xs font-bold text-slate-800">
          <MapPin className="w-3.5 h-3.5 text-[#E11D2E]" />
          Alwar, Rajasthan
        </div>
      </div>
    </section>
  );
};
