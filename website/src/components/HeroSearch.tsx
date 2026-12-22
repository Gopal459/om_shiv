'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Check,
  ChevronDown,
  Loader2,
  Map as MapIcon,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useAdvisorVoice } from '@/hooks/useAdvisorVoice';
import {
  fetchAddressAutocomplete,
  fetchPublicLiveLocalities,
  fetchPublicProperties,
  type AddressAutocompleteSuggestion,
} from '@/lib/api';
import { suggestLocalitiesAndProjects } from '@/lib/alwarLocalities';
import { PropertyMapViewModal } from '@/components/PropertyMapViewModal';
import type { PublicProperty } from '@/types/website';

const SEARCH_TABS = [
  { key: 'buy', label: 'Buy' },
  { key: 'rent', label: 'Rent / PG' },
  { key: 'projects', label: 'Projects' },
] as const;

export type HeroSearchTab = 'buy' | 'rent' | 'projects';

const CITY_OPTIONS = [
  'Alwar',
  'Bhiwadi',
  'Neemrana',
  'Tapukara',
  'Tijara',
  'Behror',
  'RIICO Industrial Area',
  'Matsya Industrial Area',
];

interface PropertyTypeOption {
  key: string;
  label: string;
  category?: number;
  subcat?: number;
  pgGender?: number;
  pgRoom?: number;
  projectKeyword?: string;
}

const PROPERTY_TYPE_GROUPS: { group: string; items: PropertyTypeOption[] }[] = [
  {
    group: 'Residential',
    items: [
      { key: 'res_all', label: 'All Residential', category: 1 },
      { key: 'res_apt', label: 'Apartment / Flat', category: 1, subcat: 1 },
      { key: 'res_house', label: 'Independent House / Villa', category: 1, subcat: 2 },
      { key: 'res_plot', label: 'Residential Plot / Land', category: 1, subcat: 3 },
    ],
  },
  {
    group: 'Commercial',
    items: [
      { key: 'com_all', label: 'All Commercial', category: 2 },
      { key: 'com_shop', label: 'Commercial Shop / Showroom', category: 2, subcat: 5 },
      { key: 'com_office', label: 'Commercial Office / Space', category: 2, subcat: 6 },
      { key: 'com_plot', label: 'Commercial Plot / Land', category: 2, subcat: 7 },
    ],
  },
  {
    group: 'Agriculture',
    items: [
      { key: 'agr_land', label: 'Agriculture Land', category: 3, subcat: 8 },
      { key: 'agr_farm', label: 'Farmhouse', category: 3, subcat: 9 },
    ],
  },
  {
    group: 'Industrial',
    items: [
      { key: 'ind_plot', label: 'Industrial Plot', category: 4, subcat: 10 },
      { key: 'ind_warehouse', label: 'Warehouse / Cold Storage', category: 4, subcat: 12 },
      { key: 'ind_factory', label: 'Factory', category: 4, subcat: 13 },
    ],
  },
];

const PROJECT_TYPE_OPTIONS: PropertyTypeOption[] = [
  { key: 'proj_res', label: 'Residential Township', projectKeyword: 'Residential' },
  { key: 'proj_com', label: 'Commercial Project', projectKeyword: 'Commercial' },
  { key: 'proj_plot', label: 'Plotted Development', projectKeyword: 'Plot' },
];

const ALL_PROPERTY_SUBCAT_ITEMS: PropertyTypeOption[] = PROPERTY_TYPE_GROUPS.flatMap((g) =>
  g.items.filter((item) => item.subcat != null)
);

interface HeroSearchProps {
  activeTab?: HeroSearchTab;
  onTabChange?: (tab: HeroSearchTab) => void;
  initialMapProperties?: PublicProperty[];
}

export const HeroSearch: React.FC<HeroSearchProps> = ({
  activeTab: controlledTab,
  onTabChange,
  initialMapProperties = [],
}) => {
  const router = useRouter();
  const [internalTab, setInternalTab] = useState<HeroSearchTab>('buy');
  const activeTab = controlledTab ?? internalTab;
  const [showMapModal, setShowMapModal] = useState(false);
  const [mapProperties, setMapProperties] = useState<PublicProperty[]>(initialMapProperties);
  const mapLoadedAllRef = useRef(false);

  // Toggle between structured Filter Search (default) and simple AI Search textbox
  const [isAiMode, setIsAiMode] = useState(false);

  // Filter mode states
  const [selectedCity, setSelectedCity] = useState('Alwar');
  const [selectedTypeKeys, setSelectedTypeKeys] = useState<string[]>([]);
  const [selectedProjectType, setSelectedProjectType] = useState<PropertyTypeOption | null>(null);
  const [locationQuery, setLocationQuery] = useState('');
  const [openDropdown, setOpenDropdown] = useState<'city' | 'type' | 'location' | null>(null);

  // AI mode states
  const [aiQuery, setAiQuery] = useState('');
  const [showAiSuggestions, setShowAiSuggestions] = useState(false);

  const [isSearching, setIsSearching] = useState(false);
  const [liveLocalities, setLiveLocalities] = useState<string[]>([]);
  const [liveProjects, setLiveProjects] = useState<string[]>([]);

  // Google Maps Places autocomplete state for Locality / Landmark input
  const [mapSuggestions, setMapSuggestions] = useState<AddressAutocompleteSuggestion[]>([]);
  const [mapProvider, setMapProvider] = useState<'google' | 'nominatim' | 'none'>('none');
  const [mapLoading, setMapLoading] = useState(false);

  const widgetRef = useRef<HTMLDivElement | null>(null);
  const locationInputRef = useRef<HTMLInputElement | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);

  const setActiveTab = (next: HeroSearchTab) => {
    setInternalTab(next);
    setSelectedTypeKeys([]);
    setSelectedProjectType(null);
    setOpenDropdown(null);
    onTabChange?.(next);
  };

  const togglePropertyTypeOption = (group: { group: string; items: PropertyTypeOption[] }, opt: PropertyTypeOption) => {
    const groupSubcatKeys = group.items
      .filter((item) => item.subcat != null)
      .map((item) => item.key);

    if (opt.subcat == null) {
      // "All <Category>" option: toggle all subcategories in this group
      setSelectedTypeKeys((prev) => {
        const allSelected =
          groupSubcatKeys.length > 0 && groupSubcatKeys.every((k) => prev.includes(k));
        if (allSelected) {
          return prev.filter((k) => !groupSubcatKeys.includes(k));
        }
        const next = new Set(prev);
        for (const k of groupSubcatKeys) next.add(k);
        return Array.from(next);
      });
      return;
    }

    setSelectedTypeKeys((prev) =>
      prev.includes(opt.key) ? prev.filter((k) => k !== opt.key) : [...prev, opt.key]
    );
  };

  const togglePropertyGroupAll = (group: { group: string; items: PropertyTypeOption[] }) => {
    const groupSubcatKeys = group.items
      .filter((item) => item.subcat != null)
      .map((item) => item.key);
    setSelectedTypeKeys((prev) => {
      const allSelected =
        groupSubcatKeys.length > 0 && groupSubcatKeys.every((k) => prev.includes(k));
      if (allSelected) {
        return prev.filter((k) => !groupSubcatKeys.includes(k));
      }
      const next = new Set(prev);
      for (const k of groupSubcatKeys) next.add(k);
      return Array.from(next);
    });
  };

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

  // Debounced Google Maps Places autocomplete when user types in Locality / Landmark
  useEffect(() => {
    const trimmed = locationQuery.trim();
    if (trimmed.length < 2) {
      setMapSuggestions([]);
      setMapProvider('none');
      setMapLoading(false);
      return;
    }

    const controller = new AbortController();
    setMapLoading(true);
    const timer = setTimeout(() => {
      fetchAddressAutocomplete(trimmed, selectedCity, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setMapSuggestions(res.suggestions);
          setMapProvider(res.provider);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setMapSuggestions([]);
          setMapProvider('none');
        })
        .finally(() => {
          if (!controller.signal.aborted) setMapLoading(false);
        });
    }, 260);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [locationQuery, selectedCity]);

  // Close dropdowns / suggestions cleanly on outside click, Escape, or browser Back
  useEffect(() => {
    if (!openDropdown && !showAiSuggestions) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (widgetRef.current && !widgetRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
        setShowAiSuggestions(false);
        locationInputRef.current?.blur();
        aiInputRef.current?.blur();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setShowAiSuggestions(false);
        locationInputRef.current?.blur();
        aiInputRef.current?.blur();
      }
    };
    const handlePopState = () => {
      setOpenDropdown(null);
      setShowAiSuggestions(false);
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
  }, [openDropdown, showAiSuggestions]);

  const triggerNavigation = (targetUrl: string) => {
    if (isSearching) return;
    setIsSearching(true);
    setOpenDropdown(null);
    setShowAiSuggestions(false);
    setTimeout(() => {
      router.push(targetUrl);
    }, 180);
  };

  // AI Search submission (existing simple textbox behavior)
  const triggerAiSearchFor = (rawText: string) => {
    if (isSearching) return;
    const trimmed = rawText.trim();
    if (activeTab === 'projects') {
      triggerNavigation(trimmed ? `/projects?search=${encodeURIComponent(trimmed)}` : '/projects');
      return;
    }
    const base = activeTab === 'rent' ? '/rent' : '/buy';
    triggerNavigation(trimmed ? `${base}?search=${encodeURIComponent(trimmed)}&ai=1` : base);
  };

  // Filter Search submission (City + Property Type + Location/Landmark)
  const handleFilterSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSearching) return;

    const trimmedLoc = locationQuery.trim();
    const qs = new URLSearchParams();

    if (activeTab === 'projects') {
      const parts = [trimmedLoc, selectedCity, selectedProjectType?.projectKeyword].filter(Boolean);
      const combined = parts.join(' ').trim();
      triggerNavigation(combined ? `/projects?search=${encodeURIComponent(combined)}` : '/projects');
      return;
    }

    const base = activeTab === 'rent' ? '/rent' : '/buy';

    if (selectedCity) qs.set('city', selectedCity);
    if (selectedTypeKeys.length > 0) {
      const selectedItems = ALL_PROPERTY_SUBCAT_ITEMS.filter((item) =>
        selectedTypeKeys.includes(item.key)
      );
      const categories = Array.from(
        new Set(selectedItems.map((item) => item.category).filter((c): c is number => c != null))
      );
      const subcats = Array.from(
        new Set(selectedItems.map((item) => item.subcat).filter((s): s is number => s != null))
      );

      // If every selected category has all of its subcategories selected, filter by category only
      // so category-level listings without a specific subcategory are also included.
      const allSelectedGroupsComplete = PROPERTY_TYPE_GROUPS.every((grp) => {
        const grpSubcats = grp.items.filter((i) => i.subcat != null);
        const selectedInGrp = grpSubcats.filter((i) => selectedTypeKeys.includes(i.key));
        return selectedInGrp.length === 0 || selectedInGrp.length === grpSubcats.length;
      });

      if (categories.length > 0) {
        qs.set('category', categories.join(','));
      }
      if (!allSelectedGroupsComplete && subcats.length > 0) {
        qs.set('subcat', subcats.join(','));
      }
    }
    if (trimmedLoc) qs.set('search', trimmedLoc);

    const queryStr = qs.toString();
    triggerNavigation(queryStr ? `${base}?${queryStr}` : base);
  };

  const triggerAiSearchRef = useRef<(t: string) => void>(() => {});
  triggerAiSearchRef.current = triggerAiSearchFor;

  const { isListening, voiceError, setVoiceError, toggleVoiceInput } = useAdvisorVoice({
    onTranscriptReady: (spoken) => {
      setAiQuery(spoken);
      triggerAiSearchRef.current(spoken);
    },
    onInterimTranscript: (interim) => {
      if (interim) setAiQuery(interim);
    },
  });

  const handleAiSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerAiSearchFor(aiQuery);
  };

  const displayCity = selectedCity || 'Alwar';
  const headingPrefix =
    activeTab === 'rent'
      ? 'Properties for Rent / PG in'
      : activeTab === 'projects'
        ? 'Trending Projects in'
        : 'Properties to Buy in';

  const propertyTypeSummary = (() => {
    if (activeTab === 'projects') {
      return {
        label: selectedProjectType ? selectedProjectType.label : 'Select Type',
        badge: null as string | null,
        hasSelection: Boolean(selectedProjectType),
      };
    }
    if (selectedTypeKeys.length === 0) {
      return { label: 'Select Type', badge: null as string | null, hasSelection: false };
    }
    // Check if exactly one group is fully selected and no items from other groups
    const fullGroups = PROPERTY_TYPE_GROUPS.filter((grp) => {
      const subItems = grp.items.filter((i) => i.subcat != null);
      return subItems.length > 0 && subItems.every((i) => selectedTypeKeys.includes(i.key));
    });
    if (fullGroups.length === 1) {
      const subCount = fullGroups[0].items.filter((i) => i.subcat != null).length;
      if (selectedTypeKeys.length === subCount) {
        const allOpt = fullGroups[0].items.find((i) => i.subcat == null);
        return {
          label: allOpt ? allOpt.label : `All ${fullGroups[0].group}`,
          badge: null as string | null,
          hasSelection: true,
        };
      }
    }
    const selectedItems = ALL_PROPERTY_SUBCAT_ITEMS.filter((i) =>
      selectedTypeKeys.includes(i.key)
    );
    if (selectedItems.length === 1) {
      return { label: selectedItems[0].label, badge: null as string | null, hasSelection: true };
    }
    return {
      label: selectedItems[0]?.label || 'Selected',
      badge: `+${selectedItems.length - 1}`,
      hasSelection: true,
    };
  })();

  return (
    <section className="relative z-20 min-h-[260px] sm:min-h-[345px] lg:min-h-[370px] flex items-center bg-[#F7F7F8] border-b border-slate-100">
      {/* Full-bleed Heritage Backdrop Image */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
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
        <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-white/95 via-white/82 to-white/25" />
        <div className="md:hidden absolute inset-0 bg-gradient-to-b from-white/95 via-white/90 to-white/75" />
      </div>

      <div className="relative w-full max-w-7xl mx-auto px-3.5 sm:px-6 py-5 sm:py-9">
        <div className="max-w-4xl">
          {/* Editorial Eyebrow + Heading */}
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 rounded-full bg-white/90 border border-slate-200/80 shadow-xs mb-2 sm:mb-2.5">
            <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-[#D7191F]" />
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-700">
              Your Local Property Expert
            </span>
          </div>

          <h1 className="text-[24px] sm:text-[34px] leading-tight font-bold text-slate-900 tracking-tight">
            {headingPrefix}{' '}
            <span className="text-[#D7191F] font-extrabold">{displayCity}</span>
          </h1>

          {/* Elevated Frosted-Glass Search Card */}
          <div
            ref={widgetRef}
            className={`relative z-20 mt-3 sm:mt-4 bg-white/92 backdrop-blur-xl rounded-2xl border border-white shadow-[0_22px_50px_-12px_rgba(15,23,42,0.18),0_0_0_1px_rgba(15,23,42,0.06)] p-3 sm:p-4 transition-all duration-200 ${
              isSearching ? 'opacity-90 scale-[0.995]' : ''
            }`}
          >
            {isSearching && (
              <div className="absolute top-0 left-0 right-0 h-1 bg-[#D7191F]/15 overflow-hidden rounded-t-2xl">
                <div className="h-full w-1/2 bg-[#D7191F] animate-pulse" />
              </div>
            )}

            {/* Top Row: Mobile-safe 4-col Tabs + Full-width/Pill AI Search Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-2.5 mb-2.5 sm:mb-3">
              <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/70 w-full sm:w-auto">
                {SEARCH_TABS.map((t) => {
                  const isActive = activeTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setActiveTab(t.key)}
                      className={`inline-flex items-center justify-center min-h-[34px] sm:min-h-[36px] px-1.5 sm:px-5 py-1.5 rounded-lg text-[11px] sm:text-[13px] font-bold tracking-tight sm:tracking-wide transition-all cursor-pointer truncate ${
                        isActive
                          ? 'bg-gradient-to-r from-[#D7191F] to-[#B91218] text-white shadow-[0_4px_12px_rgba(215,25,31,0.3)]'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => triggerNavigation('/list-property')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[34px] sm:min-h-[36px] px-1.5 sm:px-4 py-1.5 rounded-lg text-[11px] sm:text-[13px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 transition-all cursor-pointer"
                >
                  <span>Sell</span>
                  <span className="hidden sm:inline-block text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-200/70 text-amber-900">
                    Free
                  </span>
                </button>
              </div>

              {/* Separate Premium AI Search Toggle + Map View Buttons */}
              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsAiMode((prev) => {
                      const next = !prev;
                      setOpenDropdown(null);
                      setShowAiSuggestions(false);
                      if (next) {
                        setTimeout(() => aiInputRef.current?.focus(), 60);
                      }
                      return next;
                    });
                  }}
                  aria-pressed={isAiMode}
                  title={isAiMode ? 'Switch back to Filter Search' : 'Switch to AI Smart Search'}
                  className={`flex-1 sm:flex-none shrink-0 inline-flex items-center justify-center gap-2 min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold tracking-wide transition-all cursor-pointer ${
                    isAiMode
                      ? 'bg-gradient-to-r from-[#D7191F] via-rose-600 to-amber-500 text-white shadow-[0_6px_18px_rgba(215,25,31,0.32)] hover:brightness-105'
                      : 'bg-slate-900 hover:bg-slate-800 text-white shadow-[0_6px_16px_rgba(15,23,42,0.2)] ring-1 ring-slate-700/60'
                  }`}
                >
                  {isAiMode ? (
                    <span className="inline-flex items-center gap-2">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Filter Search</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>AI Search</span>
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenDropdown(null);
                    setShowAiSuggestions(false);
                    setShowMapModal(true);
                    if (!mapLoadedAllRef.current) {
                      mapLoadedAllRef.current = true;
                      void fetchPublicProperties({ limit: 80, sort: 'newest' })
                        .then((live) => {
                          if (live && live.length > 0) {
                            setMapProperties(live);
                          }
                        })
                        .catch(() => {});
                    }
                  }}
                  title="Explore properties on interactive 3D Map View"
                  aria-label="Open Map View"
                  className="flex-1 sm:flex-none shrink-0 inline-flex items-center justify-center gap-2 min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold tracking-wide border border-slate-200 bg-white text-slate-800 hover:border-amber-400 hover:bg-amber-50/60 shadow-xs transition-all cursor-pointer"
                >
                  <MapIcon className="w-3.5 h-3.5 text-amber-500" />
                  <span>Map View</span>
                </button>
              </div>
            </div>

            {/* MODE 1: Structured Filter Search Bar (Default — Hidden when AI Search is active) */}
            {!isAiMode ? (
              <form
                onSubmit={handleFilterSearch}
                className="flex flex-col md:flex-row items-stretch bg-white rounded-xl border border-slate-200/90 shadow-[0_4px_20px_rgba(15,23,42,0.05)] focus-within:border-[#D7191F]/40 focus-within:shadow-[0_8px_28px_rgba(215,25,31,0.08)] transition-all"
              >
                {/* Mobile 2-column row for City + Property Type; seamless inline on md+ */}
                <div className="grid grid-cols-2 md:contents border-b md:border-b-0 border-slate-100">
                  {/* 1. City Segment */}
                  <div className="relative md:w-[195px] lg:w-[215px] border-r border-slate-100 shrink-0 min-w-0">
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'city' ? null : 'city')}
                      className={`w-full h-[54px] sm:h-[58px] px-2.5 sm:px-3.5 flex items-center justify-between gap-1.5 sm:gap-2.5 text-left rounded-tl-xl md:rounded-l-xl transition-colors cursor-pointer ${
                        openDropdown === 'city' ? 'bg-red-50/40' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                        <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-red-50 text-[#D7191F] flex items-center justify-center shrink-0">
                          <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-none mb-1">
                            City
                          </div>
                          <div
                            className={`text-xs sm:text-[13px] truncate leading-tight ${
                              selectedCity
                                ? 'text-slate-900 font-bold'
                                : 'text-slate-600 font-semibold'
                            }`}
                          >
                            {selectedCity || 'All Cities'}
                          </div>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                          openDropdown === 'city' ? 'rotate-180 text-[#D7191F]' : ''
                        }`}
                      />
                    </button>

                    {openDropdown === 'city' && (
                      <div className="absolute left-0 w-[calc(100vw-3rem)] max-w-[270px] md:w-60 top-full mt-2 z-40 bg-white rounded-xl border border-slate-200/90 shadow-[0_18px_40px_rgba(15,23,42,0.14)] overflow-hidden text-left">
                      <div className="px-3.5 py-2 bg-slate-50/80 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Select City / Region
                      </div>
                      <div className="max-h-64 overflow-y-auto py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCity('');
                            setOpenDropdown(null);
                          }}
                          className={`w-full px-3.5 py-2.5 text-xs flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer ${
                            !selectedCity
                              ? 'font-bold text-[#D7191F] bg-red-50/50'
                              : 'text-slate-700 font-medium'
                          }`}
                        >
                          <span>All Cities</span>
                          {!selectedCity && <Check className="w-3.5 h-3.5" />}
                        </button>
                        {CITY_OPTIONS.map((c) => {
                          const isSelected = selectedCity === c;
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => {
                                setSelectedCity(c);
                                setOpenDropdown(null);
                              }}
                              className={`w-full px-3.5 py-2.5 text-xs flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'font-bold text-[#D7191F] bg-red-50/50'
                                  : 'text-slate-700 font-medium'
                              }`}
                            >
                              <span>{c}</span>
                              {isSelected && <Check className="w-3.5 h-3.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                  {/* 2. Property Type Segment */}
                  <div className="relative md:w-[225px] lg:w-[245px] md:border-r border-slate-100 shrink-0 min-w-0">
                    <button
                      type="button"
                      onClick={() => setOpenDropdown(openDropdown === 'type' ? null : 'type')}
                      className={`w-full h-[54px] sm:h-[58px] px-2.5 sm:px-3.5 flex items-center justify-between gap-1.5 sm:gap-2.5 text-left rounded-tr-xl md:rounded-none transition-colors cursor-pointer ${
                        openDropdown === 'type' ? 'bg-red-50/40' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                        <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-none mb-1">
                            Property Type
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <div
                              className={`text-xs sm:text-[13px] truncate leading-tight ${
                                propertyTypeSummary.hasSelection
                                  ? 'text-slate-900 font-bold'
                                  : 'text-slate-600 font-semibold'
                              }`}
                            >
                              {propertyTypeSummary.label}
                            </div>
                            {propertyTypeSummary.badge && (
                              <span className="shrink-0 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-red-50 text-[#D7191F] leading-none">
                                {propertyTypeSummary.badge}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                          openDropdown === 'type' ? 'rotate-180 text-[#D7191F]' : ''
                        }`}
                      />
                    </button>

                    {openDropdown === 'type' && (
                      <div className="absolute right-0 md:left-0 md:right-auto w-[calc(100vw-3rem)] max-w-[300px] md:w-72 top-full mt-2 z-40 bg-white rounded-xl border border-slate-200/90 shadow-[0_18px_40px_rgba(15,23,42,0.14)] overflow-hidden text-left">
                        <div className="max-h-76 overflow-y-auto py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTypeKeys([]);
                              setSelectedProjectType(null);
                              if (activeTab === 'projects') {
                                setOpenDropdown(null);
                              }
                            }}
                            className={`w-full px-3.5 py-2.5 text-xs flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer ${
                              !propertyTypeSummary.hasSelection
                                ? 'font-bold text-[#D7191F] bg-red-50/50'
                                : 'text-slate-700 font-medium'
                            }`}
                          >
                            <span>All Property Types</span>
                            {!propertyTypeSummary.hasSelection && <Check className="w-3.5 h-3.5" />}
                          </button>

                          {activeTab === 'projects' ? (
                            PROJECT_TYPE_OPTIONS.map((opt) => {
                              const isSelected = selectedProjectType?.key === opt.key;
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={() => {
                                    setSelectedProjectType(opt);
                                    setOpenDropdown(null);
                                  }}
                                  className={`w-full px-3.5 py-2.5 text-xs flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'font-bold text-[#D7191F] bg-red-50/50'
                                      : 'text-slate-700 font-medium'
                                  }`}
                                >
                                  <span>{opt.label}</span>
                                  {isSelected && <Check className="w-3.5 h-3.5" />}
                                </button>
                              );
                            })
                          ) : (
                            PROPERTY_TYPE_GROUPS.map((grp) => {
                              const grpSubcatKeys = grp.items
                                .filter((i) => i.subcat != null)
                                .map((i) => i.key);
                              const allGroupSelected =
                                grpSubcatKeys.length > 0 &&
                                grpSubcatKeys.every((k) => selectedTypeKeys.includes(k));
                              const hasAllItem = grp.items.some((i) => i.subcat == null);

                              return (
                                <div
                                  key={grp.group}
                                  className="border-t border-slate-100 pt-1.5 mt-1 first:border-t-0 first:mt-0"
                                >
                                  <div className="px-3.5 py-1 flex items-center justify-between">
                                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                      {grp.group}
                                    </span>
                                    {!hasAllItem && (
                                      <button
                                        type="button"
                                        onClick={() => togglePropertyGroupAll(grp)}
                                        className={`text-[10px] font-bold transition-colors cursor-pointer ${
                                          allGroupSelected
                                            ? 'text-[#D7191F]'
                                            : 'text-slate-400 hover:text-[#D7191F]'
                                        }`}
                                      >
                                        {allGroupSelected ? 'Unselect All' : 'Select All'}
                                      </button>
                                    )}
                                  </div>
                                  {grp.items.map((opt) => {
                                    const isAllOption = opt.subcat == null;
                                    const isSelected = isAllOption
                                      ? allGroupSelected
                                      : selectedTypeKeys.includes(opt.key);
                                    return (
                                      <button
                                        key={opt.key}
                                        type="button"
                                        onClick={() => togglePropertyTypeOption(grp, opt)}
                                        className={`w-full px-3.5 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors cursor-pointer ${
                                          isSelected
                                            ? 'font-bold text-[#D7191F] bg-red-50/50'
                                            : 'text-slate-700 font-medium'
                                        }`}
                                      >
                                        <span className="flex items-center gap-2.5 min-w-0">
                                          <span
                                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                              isSelected
                                                ? 'bg-[#D7191F] border-[#D7191F] text-white'
                                                : 'border-slate-300 bg-white'
                                            }`}
                                          >
                                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                          </span>
                                          <span className="truncate">{opt.label}</span>
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })
                          )}
                        </div>
                        {activeTab !== 'projects' && (
                          <div className="px-3.5 py-2 bg-slate-50/90 border-t border-slate-100 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedTypeKeys([])}
                              disabled={selectedTypeKeys.length === 0}
                              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                            >
                              Clear{selectedTypeKeys.length > 0 ? ` (${selectedTypeKeys.length})` : ''}
                            </button>
                            <button
                              type="button"
                              onClick={() => setOpenDropdown(null)}
                              className="px-3 py-1 rounded-lg bg-[#D7191F] hover:bg-[#B91218] text-white text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              Done
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Locality / Landmark Input */}
                <div className="relative flex-1 min-w-0 border-b md:border-b-0 border-slate-100">
                  <div className="h-[52px] sm:h-[58px] px-3 sm:px-3.5 flex items-center gap-2.5">
                    <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                      <Navigation className="w-3.5 h-3.5" />
                    </span>
                    <div className="flex-1 min-w-0">
                      
                      <input
                        id="hero-locality-input"
                        ref={locationInputRef}
                        type="text"
                        value={locationQuery}
                        onFocus={() => setOpenDropdown('location')}
                        onChange={(e) => {
                          setLocationQuery(e.target.value);
                          setOpenDropdown('location');
                        }}
                        placeholder="Type location or landmark..."
                        className="w-full text-[13px] font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none bg-transparent leading-tight"
                      />
                    </div>
                    {mapLoading && (
                      <Loader2 className="w-4 h-4 text-[#D7191F] animate-spin shrink-0" />
                    )}
                    {locationQuery && (
                      <button
                        type="button"
                        aria-label="Clear location"
                        onClick={() => {
                          setLocationQuery('');
                          setMapSuggestions([]);
                        }}
                        className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {openDropdown === 'location' && (() => {
                    const hasQuery = locationQuery.trim().length >= 2;
                    const showMapResults = hasQuery && (mapSuggestions.length > 0 || mapLoading);
                    const fallbackSuggestions = !showMapResults
                      ? suggestLocalitiesAndProjects(
                          locationQuery,
                          liveProjects,
                          7,
                          liveLocalities
                        )
                      : [];

                    if (!showMapResults && fallbackSuggestions.length === 0) return null;

                    return (
                      <div className="absolute left-0 right-0 top-full mt-2 z-40 bg-white rounded-xl border border-slate-200/90 shadow-[0_18px_40px_rgba(15,23,42,0.14)] overflow-hidden text-left">
                        <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50/80 border-b border-slate-100">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {showMapResults
                              ? mapProvider === 'google'
                                ? 'Google Maps Addresses'
                                : 'Address Suggestions'
                              : 'Popular Localities & Landmarks'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenDropdown(null);
                              locationInputRef.current?.blur();
                            }}
                            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Close</span>
                          </button>
                        </div>

                        {mapLoading && mapSuggestions.length === 0 ? (
                          <div className="px-3.5 py-4 flex items-center gap-2 text-xs text-slate-500 font-medium">
                            <Loader2 className="w-3.5 h-3.5 text-[#D7191F] animate-spin" />
                            <span>Searching addresses...</span>
                          </div>
                        ) : showMapResults ? (
                          <div className="max-h-68 overflow-y-auto">
                            {mapSuggestions.map((item, idx) => {
                              const primary =
                                item.main_text || item.description.split(',')[0]?.trim() || item.description;
                              const secondary =
                                item.secondary_text ||
                                item.description
                                  .split(',')
                                  .slice(1)
                                  .join(',')
                                  .trim();
                              return (
                                <button
                                  key={item.place_id || `${item.description}-${idx}`}
                                  type="button"
                                  onClick={() => {
                                    setLocationQuery(primary);
                                    setOpenDropdown(null);
                                  }}
                                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 text-slate-800 border-b last:border-b-0 border-slate-100 transition-colors cursor-pointer"
                                >
                                  <MapPin className="w-4 h-4 text-[#D7191F] shrink-0 mt-0.5" />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-bold text-slate-900 truncate">
                                      {primary}
                                    </div>
                                    {secondary && (
                                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                        {secondary}
                                      </div>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="max-h-64 overflow-y-auto">
                            {fallbackSuggestions.map((item) => (
                              <button
                                key={`${item.kind}-${item.label}`}
                                type="button"
                                onClick={() => {
                                  setLocationQuery(item.locality || item.label);
                                  setOpenDropdown(null);
                                }}
                                className="w-full px-3.5 py-2.5 text-xs hover:bg-slate-50 flex items-center justify-between gap-2 text-slate-800 border-b last:border-b-0 border-slate-100 transition-colors cursor-pointer"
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
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* 4. Elevated Red CTA Search Button */}
                <div className="p-1.5 flex items-center shrink-0">
                  <button
                    type="submit"
                    disabled={isSearching}
                    className="w-full md:w-[138px] lg:w-[148px] h-11 md:h-[46px] rounded-xl bg-gradient-to-r from-[#D7191F] to-[#B91218] hover:from-[#C4141A] hover:to-[#9E0E13] disabled:opacity-70 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(215,25,31,0.3)] hover:shadow-[0_8px_22px_rgba(215,25,31,0.4)] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {isSearching ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>{isSearching ? 'Searching...' : 'Search'}</span>
                  </button>
                </div>
              </form>
            ) : (
              /* MODE 2: Simple AI Search Textbox (existing search bar revealed on AI Search click) */
              <div>
                <form
                  onSubmit={handleAiSearchSubmit}
                  className="flex flex-col sm:flex-row items-stretch gap-2 p-1.5 rounded-xl bg-white border border-[#D7191F]/35 ring-4 ring-[#D7191F]/8 shadow-[0_8px_24px_rgba(215,25,31,0.08)]"
                >
                  <div className="relative flex-1">
                    <div className="h-12 flex items-center gap-2.5 px-3">
                      <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#D7191F]/10 to-amber-500/15 text-[#D7191F] flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </span>
                      <input
                        ref={aiInputRef}
                        type="text"
                        value={aiQuery}
                        onFocus={() => setShowAiSuggestions(true)}
                        onChange={(e) => {
                          setAiQuery(e.target.value);
                          setShowAiSuggestions(true);
                        }}
                        placeholder={
                          isListening ? 'Listening...' : 'Alwar, Scheme 2 or 2 BHK'
                        }
                        className="w-full text-sm sm:text-[15px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
                      />
                      {aiQuery && (
                        <button
                          type="button"
                          aria-label="Clear search"
                          onClick={() => setAiQuery('')}
                          className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={toggleVoiceInput}
                        disabled={isSearching}
                        title={isListening ? 'Stop voice search' : 'Search by voice'}
                        aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
                        className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer ${
                          isListening
                            ? 'bg-[#D7191F] text-white animate-pulse ring-2 ring-[#D7191F]/25'
                            : 'text-slate-500 hover:bg-slate-100 hover:text-[#D7191F]'
                        }`}
                      >
                        {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </button>
                    </div>

                    {showAiSuggestions && (() => {
                      const suggestions = suggestLocalitiesAndProjects(
                        aiQuery,
                        liveProjects,
                        7,
                        liveLocalities
                      );
                      if (suggestions.length === 0) return null;
                      return (
                        <div className="absolute left-0 right-0 top-full mt-2.5 z-40 bg-white rounded-xl border border-slate-200/90 shadow-[0_18px_40px_rgba(15,23,42,0.14)] overflow-hidden text-left">
                          <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50/80 border-b border-slate-100">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              AI Search Suggestions
                            </span>
                            <button
                              type="button"
                              aria-label="Close suggestions"
                              onClick={() => {
                                setShowAiSuggestions(false);
                                aiInputRef.current?.blur();
                              }}
                              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>Close</span>
                            </button>
                          </div>
                          <div className="max-h-72 overflow-y-auto">
                            {suggestions.map((item) => (
                              <button
                                key={`${item.kind}-${item.label}`}
                                type="button"
                                onClick={() => {
                                  setAiQuery(item.label);
                                  setShowAiSuggestions(false);
                                  if (item.bhk && item.locality && activeTab !== 'projects') {
                                    const base = activeTab === 'rent' ? '/rent' : '/buy';
                                    triggerNavigation(
                                      `${base}?search=${encodeURIComponent(item.locality)}&bhk=${item.bhk}`
                                    );
                                  } else {
                                    triggerAiSearchFor(item.label);
                                  }
                                }}
                                className="w-full px-3.5 py-2.5 text-xs hover:bg-slate-50 flex items-center justify-between gap-2 text-slate-800 border-b last:border-b-0 border-slate-100 transition-colors cursor-pointer"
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
                        </div>
                      );
                    })()}
                  </div>

                  <button
                    type="submit"
                    disabled={isSearching}
                    className="h-12 px-6 rounded-xl bg-gradient-to-r from-[#D7191F] to-[#B91218] hover:from-[#C4141A] hover:to-[#9E0E13] disabled:opacity-70 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(215,25,31,0.3)] hover:shadow-[0_8px_22px_rgba(215,25,31,0.4)] active:scale-[0.98] transition-all cursor-pointer shrink-0 sm:min-w-[140px]"
                  >
                    {isSearching ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>{isSearching ? 'Searching...' : 'Search'}</span>
                  </button>
                </form>

                {(isListening || voiceError) && (
                  <div className="mt-2.5 flex items-center justify-between px-3.5 py-2 rounded-xl bg-red-50 border border-red-100 text-xs font-semibold text-[#D7191F]">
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
              </div>
            )}
          </div>
        </div>

        {/* Bottom-right Location Badge */}
        <div className="hidden lg:flex items-center gap-2 absolute right-8 bottom-6 px-3.5 py-2 rounded-full bg-white/95 backdrop-blur-md shadow-lg border border-slate-100 text-xs font-bold text-slate-800">
          <MapPin className="w-3.5 h-3.5 text-[#D7191F]" />
          Alwar, Rajasthan
        </div>
      </div>

      {/* Direct Fullscreen 3D Map View Modal right from Homepage */}
      <PropertyMapViewModal
        isOpen={showMapModal}
        onClose={() => setShowMapModal(false)}
        properties={mapProperties}
        initialPropertyType={
          activeTab === 'rent' ? 1 : activeTab === 'buy' ? 2 : undefined
        }
      />
    </section>
  );
};
