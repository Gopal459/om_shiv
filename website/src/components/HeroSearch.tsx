'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, MapPin, Mic, MicOff, Search, X } from 'lucide-react';
import { useAdvisorVoice } from '@/hooks/useAdvisorVoice';
import { fetchPublicLiveLocalities } from '@/lib/api';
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
  const [liveLocalities, setLiveLocalities] = useState<string[]>([]);
  const [liveProjects, setLiveProjects] = useState<string[]>([]);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicLiveLocalities().then((data) => {
      if (!active) return;
      if (data.localities.length > 0) {
        setLiveLocalities(data.localities.map((l) => l.name));
      }
      if (data.projects.length > 0) {
        setLiveProjects(data.projects.map((p) => p.name));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Close suggestions cleanly on outside tap/click, Escape key, or browser Back
  useEffect(() => {
    if (!showSuggestions) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
        inputRef.current?.blur();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSuggestions(false);
        inputRef.current?.blur();
      }
    };
    const handlePopState = () => {
      setShowSuggestions(false);
      inputRef.current?.blur();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopState);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [showSuggestions]);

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
    <section className="relative overflow-hidden min-h-[280px] sm:min-h-[320px] lg:min-h-[340px] flex items-center bg-[#F7F7F8] border-b border-slate-100">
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
        <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-white/95 via-white/80 to-white/20" />
        <div className="md:hidden absolute inset-0 bg-gradient-to-b from-white/95 via-white/88 to-white/70" />
      </div>

      <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
        <div className="max-w-2xl">
          {/* Single-line H1 26px/700 */}
          <h1 className="text-[26px] leading-tight font-bold text-slate-900 tracking-tight">
            Find property in <span className="text-[#D7191F]">Alwar</span>
          </h1>

          {/* Search Widget */}
          <div
            className={`relative mt-3.5 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/80 shadow-[0_10px_30px_rgba(15,23,42,0.07)] p-3 sm:p-3.5 transition-all duration-200 ${
              isSearching ? 'opacity-90 scale-[0.99]' : ''
            }`}
          >
            {isSearching && (
              <div className="absolute top-0 left-0 right-0 h-1 bg-[#D7191F]/15 overflow-hidden rounded-t-2xl">
                <div className="h-full w-1/2 bg-[#D7191F] animate-pulse" />
              </div>
            )}
            {/* One Tab Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide whitespace-nowrap mb-2.5">
              {SEARCH_TABS.map((t) => {
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`shrink-0 px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#D7191F] text-white shadow-sm'
                        : 'bg-[#F7F7F8] text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* 48px Search Input + Primary Button */}
            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2">
              <div ref={searchBoxRef} className="relative flex-1">
                <div className="h-12 flex items-center gap-2 px-3.5 rounded-xl border border-slate-200 bg-white focus-within:border-[#D7191F] focus-within:ring-2 focus-within:ring-[#D7191F]/15">
                  <MapPin className="w-4 h-4 text-[#D7191F] shrink-0" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onFocus={() => setShowSuggestions(true)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setShowSuggestions(true);
                    }}
                    placeholder={
                      isListening
                        ? 'Listening... speak now'
                        : 'Locality, project or 2 BHK'
                    }
                    className="w-full text-base text-slate-800 placeholder:text-slate-400 focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setQuery('')}
                      className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    disabled={isSearching}
                    title={isListening ? 'Stop voice search' : 'Search by voice'}
                    aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
                    className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                      isListening
                        ? 'bg-[#D7191F] text-white animate-pulse ring-2 ring-[#D7191F]/25'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-[#D7191F]'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                </div>

                {showSuggestions && (() => {
                  const suggestions = suggestLocalitiesAndProjects(
                    query,
                    liveProjects,
                    7,
                    liveLocalities
                  );
                  if (suggestions.length === 0) return null;
                  return (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden text-left">
                      <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-50 border-b border-slate-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Suggestions
                        </span>
                        <button
                          type="button"
                          aria-label="Close suggestions"
                          onClick={() => {
                            setShowSuggestions(false);
                            inputRef.current?.blur();
                          }}
                          className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Close</span>
                        </button>
                      </div>
                      {suggestions.map((item) => (
                        <button
                          key={`${item.kind}-${item.label}`}
                          type="button"
                          onClick={() => {
                            setQuery(item.label);
                            setShowSuggestions(false);
                            if (item.bhk && item.locality && activeTab !== 'projects') {
                              const base = activeTab === 'rent' ? '/rent' : activeTab === 'pg' ? '/pg' : '/buy';
                              triggerNavigation(
                                `${base}?search=${encodeURIComponent(item.locality)}&bhk=${item.bhk}`
                              );
                            } else {
                              triggerSearchFor(item.label);
                            }
                          }}
                          className="w-full px-3.5 py-2.5 text-xs hover:bg-[#F7F7F8] flex items-center justify-between gap-2 text-slate-800 border-b last:border-b-0 border-slate-100 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-semibold truncate">
                            <MapPin className="w-3.5 h-3.5 text-[#D7191F] shrink-0" />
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
                className="btn-primary shrink-0 shadow-sm"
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
              <div className="mt-2 flex items-center justify-between px-3 py-1.5 rounded-lg bg-red-50 text-[11px] font-semibold text-[#D7191F]">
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

            {/* Popular Searches (from live colonies when loaded) */}
            <div className="mt-3 flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide whitespace-nowrap pb-0.5">
              <span className="shrink-0 text-xs font-semibold text-slate-700">Popular:</span>
              {(liveLocalities.length > 0 ? liveLocalities.slice(0, 5) : POPULAR_SEARCHES).map((loc) => (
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
                  className="shrink-0 min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#D7191F] text-xs font-semibold text-slate-800 hover:text-white transition-colors cursor-pointer"
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom-right Location Badge */}
        <div className="hidden lg:flex items-center gap-2 absolute right-8 bottom-6 px-3.5 py-2 rounded-full bg-white/95 shadow-lg border border-slate-100 text-xs font-bold text-slate-800">
          <MapPin className="w-3.5 h-3.5 text-[#D7191F]" />
          Alwar, Rajasthan
        </div>
      </div>
    </section>
  );
};
