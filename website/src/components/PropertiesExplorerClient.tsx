'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Map as MapIcon, Plus, RotateCcw, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { PublicProperty } from '@/types/website';
import { aiSearchProperties, fetchPublicPropertiesPaged, type AISearchResponse } from '@/lib/api';
import { PropertyCard } from '@/components/PropertyCard';
import { AIConversationalSearch } from '@/components/AIConversationalSearch';
import { PropertyMapViewModal } from '@/components/PropertyMapViewModal';

interface PropertiesExplorerClientProps {
  initialItems: PublicProperty[];
  initialTotal: number;
  initialPropertyType?: number;
  initialLookingType?: number;
  initialSubcatType?: number;
  initialFeatured?: boolean;
  initialSearch?: string;
}

const PAGE_SIZE = 12;

const PROPERTY_TYPE_OPTIONS = [
  { id: 2, label: 'Buy' },
  { id: 1, label: 'Rent' },
  { id: 3, label: 'PG' },
];

const LOOKING_TYPE_OPTIONS = [
  { id: 1, label: 'Residential' },
  { id: 2, label: 'Commercial' },
  { id: 3, label: 'Agriculture' },
  { id: 4, label: 'Industrial' },
];

interface SubcatOption {
  key: string;
  label: string;
  subcatIds: number[];
}

const SUBCAT_BY_CATEGORY: Record<number, SubcatOption[]> = {
  1: [
    { key: 'res_apt', label: 'Apartment / Flat / Builder Floor', subcatIds: [1, 4] },
    { key: 'res_house', label: 'Independent House', subcatIds: [2] },
    { key: 'res_villa', label: 'Villa', subcatIds: [2] },
    { key: 'res_plot', label: 'Residential Plot / Land', subcatIds: [3, 4] },
  ],
  2: [
    { key: 'com_plots', label: 'Commercial Plots', subcatIds: [7] },
    { key: 'com_shops', label: 'Commercial Shops', subcatIds: [5, 6, 9] },
    { key: 'com_showroom', label: 'Commercial Showroom', subcatIds: [5] },
    { key: 'com_office', label: 'Commercial Office/Space', subcatIds: [5, 6] },
    { key: 'com_land', label: 'Commercial Land', subcatIds: [7] },
  ],
  3: [
    { key: 'agr_land', label: 'Agriculture Land', subcatIds: [8, 3] },
    { key: 'agr_farm', label: 'Farmhouse', subcatIds: [9] },
  ],
  4: [
    { key: 'ind_plot', label: 'Industry Plot', subcatIds: [10, 11] },
    { key: 'ind_factory', label: 'Factory', subcatIds: [13, 10] },
    { key: 'ind_warehouse', label: 'Warehouse / Cold Storage', subcatIds: [10, 11, 12] },
  ],
};

function findInitialSubcatKeys(subcatId?: number): { lookingType?: number; keys: string[] } {
  if (!subcatId) return { keys: [] };
  for (const [ltStr, opts] of Object.entries(SUBCAT_BY_CATEGORY)) {
    const match = opts.find((o) => o.subcatIds.includes(subcatId));
    if (match) return { lookingType: Number(ltStr), keys: [match.key] };
  }
  return { keys: [] };
}

const SALE_TYPE_OPTIONS = [
  { id: 2, label: 'New Property' },
  { id: 1, label: 'Resale' },
];

const FURNISHING_OPTIONS = ['Furnished', 'Semi-Furnished', 'Unfurnished'];

const PG_GENDER_OPTIONS = [
  { id: 1, label: 'Boys' },
  { id: 2, label: 'Girls' },
  { id: 3, label: 'Both' },
];

const PG_ROOM_OPTIONS = [
  { id: 1, label: 'Private' },
  { id: 2, label: 'Sharing' },
  { id: 3, label: 'Both' },
];

const PG_FOOD_OPTIONS = [
  { id: 1, label: 'With Food' },
  { id: 2, label: 'Without Food' },
];

const LISTED_BY_OPTIONS = [
  { id: 2, label: 'Owner' },
  { id: 1, label: 'Agent' },
  { id: 3, label: 'Builder' },
];

const BHK_OPTIONS = [
  { id: 1, label: '1 BHK' },
  { id: 2, label: '2 BHK' },
  { id: 3, label: '3 BHK' },
  { id: 4, label: '4+ BHK' },
];

const SALE_BUDGET_PRESETS = [
  { key: 'all', label: 'Any Budget', min: undefined, max: undefined },
  { key: 'u25', label: 'Under ₹ 25 L', min: undefined, max: 2500000 },
  { key: '25-50', label: '₹ 25 L – ₹ 50 L', min: 2500000, max: 5000000 },
  { key: '50-100', label: '₹ 50 L – ₹ 1 Cr', min: 5000000, max: 10000000 },
  { key: '100p', label: '₹ 1 Cr+', min: 10000000, max: undefined },
];

const RENT_BUDGET_PRESETS = [
  { key: 'all', label: 'Any Monthly Rent', min: undefined, max: undefined },
  { key: 'u10k', label: 'Under ₹ 10,000', min: undefined, max: 10000 },
  { key: '10-25k', label: '₹ 10,000 – ₹ 25,000', min: 10000, max: 25000 },
  { key: '25-50k', label: '₹ 25,000 – ₹ 50,000', min: 25000, max: 50000 },
  { key: '50kp', label: '₹ 50,000+', min: 50000, max: undefined },
];

const PG_BUDGET_PRESETS = [
  { key: 'all', label: 'Any PG Rent', min: undefined, max: undefined },
  { key: 'u5k', label: 'Under ₹ 5,000', min: undefined, max: 5000 },
  { key: '5-10k', label: '₹ 5,000 – ₹ 10,000', min: 5000, max: 10000 },
  { key: '10-20k', label: '₹ 10,000 – ₹ 20,000', min: 10000, max: 20000 },
  { key: '20kp', label: '₹ 20,000+', min: 20000, max: undefined },
];

export const PropertiesExplorerClient: React.FC<PropertiesExplorerClientProps> = ({
  initialItems,
  initialTotal,
  initialPropertyType,
  initialLookingType,
  initialSubcatType,
  initialFeatured,
  initialSearch = '',
}) => {
  const [city, setCity] = useState('Alwar');
  const [locationQuery, setLocationQuery] = useState(initialSearch);
  const [debouncedQuery, setDebouncedQuery] = useState(initialSearch);
  const [propertyType, setPropertyType] = useState<number | undefined>(initialPropertyType);
  const initialSubcatMatch = findInitialSubcatKeys(initialSubcatType);
  const [lookingTypes, setLookingTypes] = useState<number[]>(
    initialLookingType
      ? [initialLookingType]
      : initialSubcatMatch.lookingType
        ? [initialSubcatMatch.lookingType]
        : []
  );
  const [selectedSubcatKeys, setSelectedSubcatKeys] = useState<string[]>(initialSubcatMatch.keys);
  const [transactionType, setTransactionType] = useState<number | undefined>(undefined);
  const [furnishedType, setFurnishedType] = useState<string | undefined>(undefined);
  const [pgGender, setPgGender] = useState<number | undefined>(undefined);
  const [pgRoomType, setPgRoomType] = useState<number | undefined>(undefined);
  const [pgFoodOption, setPgFoodOption] = useState<number | undefined>(undefined);
  const [sourceType, setSourceType] = useState<number | undefined>(undefined);
  const [bhk, setBhk] = useState<number | undefined>(undefined);
  const [budgetKey, setBudgetKey] = useState('all');
  const [featuredOnly, setFeaturedOnly] = useState<boolean>(Boolean(initialFeatured));
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [items, setItems] = useState<PublicProperty[]>(initialItems);
  const [total, setTotal] = useState<number>(initialTotal);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // AI Smart Search & Multi-Turn Context State
  const [aiQuery, setAiQuery] = useState(initialSearch);
  const [aiState, setAiState] = useState<AISearchResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showAdvisor, setShowAdvisor] = useState(Boolean(initialSearch));
  const [showMapView, setShowMapView] = useState(false);
  const skipNextFilterFetchRef = useRef(false);

  const didMountRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const applyAiResponseToGrid = useCallback((res: AISearchResponse) => {
    setAiState(res);
    if (res.ready_for_search || (res.items && res.items.length > 0)) {
      setItems(res.items);
      setTotal(res.total_found);
    }

    // Sync parsed filters into sidebar without double-fetching
    const pf = res.parsed_filters || {};
    skipNextFilterFetchRef.current = true;
    if (pf.listing_type) setPropertyType(Number(pf.listing_type));
    if (pf.category_code) setLookingTypes([Number(pf.category_code)]);
    if (pf.sub_category_code) {
      const m = findInitialSubcatKeys(Number(pf.sub_category_code));
      setSelectedSubcatKeys(m.keys);
    }
    if (pf.bhk) setBhk(Number(pf.bhk));
    if (pf.locality) setLocationQuery(String(pf.locality));

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('Propira_ai_search_ctx', JSON.stringify(pf));
      } catch {}
    }
  }, []);

  const runAiSearch = useCallback(
    async (rawQuery: string, useContext = true) => {
      const q = rawQuery.trim();
      if (!q) return;
      setAiLoading(true);
      let prevFilters: Record<string, any> | null = null;
      if (useContext && typeof window !== 'undefined') {
        try {
          const saved = sessionStorage.getItem('Propira_ai_search_ctx');
          if (saved) prevFilters = JSON.parse(saved);
        } catch {}
      }
      const tabName = propertyType === 1 ? 'rent' : propertyType === 3 ? 'pg' : propertyType === 2 ? 'buy' : undefined;
      const res = await aiSearchProperties({
        query: q,
        tab: tabName,
        previous_filters: prevFilters,
      });
      setAiLoading(false);
      if (!res) return;

      applyAiResponseToGrid(res);
      if (res.clarification_needed) {
        setShowAdvisor(true);
      }
    },
    [propertyType, applyAiResponseToGrid]
  );

  useEffect(() => {
    if (initialSearch && initialSearch.trim().length > 0) {
      runAiSearch(initialSearch, false);
    }
    // Run once on initial mount if search query came from HeroSearch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isPG = propertyType === 3;
  const isRent = propertyType === 1;
  const isBuy = propertyType === 2 || propertyType === undefined;
  const budgetPresets = isPG
    ? PG_BUDGET_PRESETS
    : isRent
      ? RENT_BUDGET_PRESETS
      : SALE_BUDGET_PRESETS;
  const showBhk = !isPG && (lookingTypes.length === 0 || lookingTypes.includes(1));

  useEffect(() => {
    setPropertyType(initialPropertyType);
    const m = findInitialSubcatKeys(initialSubcatType);
    setLookingTypes(
      initialLookingType ? [initialLookingType] : m.lookingType ? [m.lookingType] : []
    );
    setSelectedSubcatKeys(m.keys);
    setFeaturedOnly(Boolean(initialFeatured));
    setLocationQuery(initialSearch);
    setDebouncedQuery(initialSearch);
  }, [initialPropertyType, initialLookingType, initialSubcatType, initialFeatured, initialSearch]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(locationQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [locationQuery]);

  const handlePropertyTypeSwitch = (nextType: number | undefined) => {
    setPropertyType(nextType);
    setBudgetKey('all');
    if (nextType === 3) {
      // PG: clear Sale/Rent/BHK/Category filters
      setLookingTypes([]);
      setSelectedSubcatKeys([]);
      setTransactionType(undefined);
      setFurnishedType(undefined);
      setBhk(undefined);
    } else if (nextType === 1) {
      // Rent: clear Sale & PG filters
      setTransactionType(undefined);
      setPgGender(undefined);
      setPgRoomType(undefined);
      setPgFoodOption(undefined);
    } else {
      // Buy or All: clear Rent & PG filters
      setFurnishedType(undefined);
      setPgGender(undefined);
      setPgRoomType(undefined);
      setPgFoodOption(undefined);
    }
  };

  const buildQuery = useCallback(
    (offset: number) => {
      const budget = budgetPresets.find((b) => b.key === budgetKey);
      const allSubcatOpts = Object.values(SUBCAT_BY_CATEGORY).flat();
      const subcatIds = Array.from(
        new Set(
          selectedSubcatKeys.flatMap(
            (k) => allSubcatOpts.find((o) => o.key === k)?.subcatIds || []
          )
        )
      );
      return {
        property_type: propertyType,
        looking_types: !isPG && lookingTypes.length > 0 ? lookingTypes : undefined,
        looking_subcat_types: !isPG && subcatIds.length > 0 ? subcatIds : undefined,
        transaction_type: isBuy ? transactionType : undefined,
        furnished_type: isRent ? furnishedType : undefined,
        pg_gender: isPG ? pgGender : undefined,
        pg_room_type: isPG ? pgRoomType : undefined,
        pg_food_option: isPG ? pgFoodOption : undefined,
        source_type: sourceType,
        bhk: showBhk ? bhk : undefined,
        min_price: budget?.min,
        max_price: budget?.max,
        city: city || undefined,
        featured: featuredOnly || undefined,
        search: debouncedQuery || undefined,
        limit: PAGE_SIZE,
        offset,
      };
    },
    [
      budgetPresets,
      budgetKey,
      propertyType,
      isPG,
      isBuy,
      isRent,
      showBhk,
      lookingTypes,
      selectedSubcatKeys,
      transactionType,
      furnishedType,
      pgGender,
      pgRoomType,
      pgFoodOption,
      sourceType,
      bhk,
      city,
      featuredOnly,
      debouncedQuery,
    ]
  );

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (skipNextFilterFetchRef.current) {
      skipNextFilterFetchRef.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchPublicPropertiesPaged(buildQuery(0))
      .then((res) => {
        if (!cancelled) {
          setItems(res.items);
          setTotal(res.total);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [buildQuery]);

  const hasMore = items.length < total;
  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchPublicPropertiesPaged(buildQuery(items.length));
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.property_id));
        const next = res.items.filter((p) => !seen.has(p.property_id));
        return [...prev, ...next];
      });
      setTotal(res.total);
    } finally {
      setLoadingMore(false);
    }
  }, [loading, loadingMore, hasMore, buildQuery, items.length]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  const handleResetFilters = () => {
    setCity('Alwar');
    setLocationQuery('');
    setDebouncedQuery('');
    setPropertyType(undefined);
    setLookingTypes([]);
    setSelectedSubcatKeys([]);
    setTransactionType(undefined);
    setFurnishedType(undefined);
    setPgGender(undefined);
    setPgRoomType(undefined);
    setPgFoodOption(undefined);
    setSourceType(undefined);
    setBhk(undefined);
    setBudgetKey('all');
    setFeaturedOnly(false);
  };

  const toggleLookingType = (id: number) => {
    setLookingTypes((prev) => {
      const isRemoving = prev.includes(id);
      if (isRemoving) {
        const childKeys = new Set((SUBCAT_BY_CATEGORY[id] || []).map((o) => o.key));
        setSelectedSubcatKeys((keys) => keys.filter((k) => !childKeys.has(k)));
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const toggleSubcatKey = (key: string) => {
    setSelectedSubcatKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const filterSidebarContent = (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
      <div className="bg-[#E51D24] text-white px-4 py-3 flex items-center justify-between">
        <span className="text-sm font-extrabold tracking-wide">
          Filter {isPG ? '(PG)' : isRent ? '(Rent)' : propertyType === 2 ? '(Buy)' : ''}
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-[11px] font-bold text-white/90 hover:text-white underline cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen(false)}
            aria-label="Close filters"
            className="lg:hidden p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-5 text-xs">
        {/* City */}
        <div>
          <label className="block font-extrabold text-slate-800 mb-1.5">
            City <span className="text-[#E51D24]">*</span>
          </label>
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Any City"
              className="w-full text-xs font-semibold text-slate-800 focus:outline-none bg-transparent"
            />
            {city && (
              <button
                type="button"
                onClick={() => setCity('')}
                aria-label="Clear city"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Location */}
        <div>
          <label className="block font-extrabold text-slate-800 mb-1.5">Location</label>
          <input
            type="text"
            value={locationQuery}
            onChange={(e) => setLocationQuery(e.target.value)}
            placeholder="Type Location (e.g. Tijara Road)"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#CE0000]/20 focus:border-[#CE0000]"
          />
        </div>

        {/* Property Type: Buy / Rent / PG */}
        <div>
          <label className="block font-extrabold text-slate-800 mb-2">Property Type</label>
          <div className="flex flex-wrap gap-2">
            {PROPERTY_TYPE_OPTIONS.map((opt) => {
              const active = propertyType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePropertyTypeSwitch(active ? undefined : opt.id)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Type of Property with Nested Sub-Categories (Only Buy & Rent) */}
        {!isPG && (
          <div className="border-t border-slate-100 pt-4">
            <label className="block font-extrabold text-slate-800 mb-2">Type of Property</label>
            <div className="space-y-2">
              {LOOKING_TYPE_OPTIONS.map((opt) => {
                const checked = lookingTypes.includes(opt.id);
                const childSubcats = SUBCAT_BY_CATEGORY[opt.id] || [];
                return (
                  <div key={opt.id}>
                    <label className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleLookingType(opt.id)}
                        className="rounded border-slate-300 text-[#CE0000]"
                      />
                      <span className="font-semibold text-slate-700">{opt.label}</span>
                    </label>
                    {checked && childSubcats.length > 0 && (
                      <div className="pl-3 pt-2 pb-1 flex flex-wrap gap-1.5">
                        {childSubcats.map((sc) => {
                          const active = selectedSubcatKeys.includes(sc.key);
                          return (
                            <button
                              key={sc.key}
                              type="button"
                              onClick={() => toggleSubcatKey(sc.key)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                                  : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                              }`}
                            >
                              {active ? <Check className="w-3 h-3 shrink-0" /> : <Plus className="w-3 h-3 shrink-0" />}
                              <span>{sc.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* BHK (Only Residential Buy/Rent) */}
        {showBhk && (
          <div className="border-t border-slate-100 pt-4">
            <label className="block font-extrabold text-slate-800 mb-2">BHK Configuration</label>
            <div className="flex flex-wrap gap-1.5">
              {BHK_OPTIONS.map((opt) => {
                const active = bhk === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBhk(active ? undefined : opt.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      active
                        ? 'bg-[#CE0000] border-[#CE0000] text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* BUY ONLY: Sale Type */}
        {isBuy && (
          <div className="border-t border-slate-100 pt-4">
            <label className="block font-extrabold text-slate-800 mb-2">Sale Type</label>
            <div className="flex flex-wrap gap-2">
              {SALE_TYPE_OPTIONS.map((opt) => {
                const active = transactionType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTransactionType(active ? undefined : opt.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      active
                        ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* RENT ONLY: Furnishing */}
        {isRent && (
          <div className="border-t border-slate-100 pt-4">
            <label className="block font-extrabold text-slate-800 mb-2">Furnishing</label>
            <div className="flex flex-wrap gap-2">
              {FURNISHING_OPTIONS.map((f) => {
                const active = furnishedType === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFurnishedType(active ? undefined : f)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      active
                        ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                    {f}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* PG ONLY: Gender, Room Type, Food Option */}
        {isPG && (
          <>
            <div className="border-t border-slate-100 pt-4">
              <label className="block font-extrabold text-slate-800 mb-2">Available For</label>
              <div className="flex flex-wrap gap-2">
                {PG_GENDER_OPTIONS.map((opt) => {
                  const active = pgGender === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPgGender(active ? undefined : opt.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        active
                          ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <label className="block font-extrabold text-slate-800 mb-2">Room Type</label>
              <div className="flex flex-wrap gap-2">
                {PG_ROOM_OPTIONS.map((opt) => {
                  const active = pgRoomType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPgRoomType(active ? undefined : opt.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        active
                          ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <label className="block font-extrabold text-slate-800 mb-2">Food Option</label>
              <div className="flex flex-wrap gap-2">
                {PG_FOOD_OPTIONS.map((opt) => {
                  const active = pgFoodOption === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPgFoodOption(active ? undefined : opt.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        active
                          ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Listed By */}
        <div className="border-t border-slate-100 pt-4">
          <label className="block font-extrabold text-slate-800 mb-2">Listed By</label>
          <div className="flex flex-wrap gap-2">
            {(isPG ? LISTED_BY_OPTIONS.filter((o) => o.id !== 3) : LISTED_BY_OPTIONS).map((opt) => {
              const active = sourceType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSourceType(active ? undefined : opt.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    active
                      ? 'bg-[#CE0000]/10 border-[#CE0000] text-[#CE0000]'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {active ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Budget */}
        <div className="border-t border-slate-100 pt-4">
          <label className="block font-extrabold text-slate-800 mb-2">
            {isPG || isRent ? 'Monthly Rent Budget' : 'Budget'}
          </label>
          <select
            value={budgetKey}
            onChange={(e) => setBudgetKey(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
          >
            {budgetPresets.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="lg:hidden mb-4 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-600">
          Showing {items.length} of {total} properties
        </span>
        <button
          type="button"
          onClick={() => setMobileFiltersOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 shadow-xs"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#E51D24]" />
          {mobileFiltersOpen ? 'Hide Filters' : 'Filters'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside
          className={`lg:col-span-3 lg:sticky lg:top-24 ${
            mobileFiltersOpen
              ? 'fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex flex-col justify-end lg:static lg:bg-transparent lg:block'
              : 'hidden lg:block'
          }`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileFiltersOpen(false);
          }}
        >
          <div className="max-h-[85vh] overflow-y-auto rounded-t-3xl lg:rounded-none lg:max-h-none lg:overflow-visible bg-white lg:bg-transparent">
            {filterSidebarContent}
            {mobileFiltersOpen && (
              <div className="lg:hidden sticky bottom-0 bg-white border-t border-slate-200 p-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#CE0000] text-white text-xs font-extrabold cursor-pointer"
                >
                  Show {total} Properties
                </button>
              </div>
            )}
          </div>
        </aside>

        <div className="lg:col-span-9 space-y-5">
          {/* AI Smart Search Bar (Supports Hinglish / Multi-Turn Follow-ups) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAiSearch(aiQuery, true);
            }}
            className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-xs flex flex-col sm:flex-row gap-2.5"
          >
            <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7F7F8] border border-slate-200/70 focus-within:bg-white focus-within:border-[#CE0000]">
              <Sparkles className="w-4 h-4 text-[#E11D2E] shrink-0" />
              <input
                type="text"
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
                placeholder='Ask AI: e.g. "2 BHK flat in Tijara Road under 50 lakh" or "aur sasta dikhao"'
                className="w-full text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 bg-transparent focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="submit"
                disabled={aiLoading}
                className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-5 py-2 sm:py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-[11px] sm:text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Search className="w-3.5 h-3.5 shrink-0" />}
                <span>{aiLoading ? 'Searching...' : 'AI Search'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAdvisor((prev) => !prev)}
                className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl border text-[11px] sm:text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                  showAdvisor
                    ? 'border-purple-600 bg-purple-50 text-purple-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                <span>AI Advisor</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMapView(true)}
                className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-amber-400 hover:bg-slate-900 hover:text-amber-300 text-[11px] sm:text-xs font-bold cursor-pointer transition whitespace-nowrap"
              >
                <MapIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Map View</span>
              </button>
            </div>
          </form>

          <PropertyMapViewModal
            isOpen={showMapView}
            onClose={() => setShowMapView(false)}
            properties={items}
            initialPropertyType={propertyType}
          />

          {/* Conversational AI Property Advisor */}
          {showAdvisor && (
            <AIConversationalSearch
              initialQuery={initialSearch}
              initialResponse={aiState}
              activeTab={propertyType === 1 ? 'rent' : propertyType === 3 ? 'pg' : propertyType === 2 ? 'buy' : undefined}
              onResultsUpdate={applyAiResponseToGrid}
              onClose={() => setShowAdvisor(false)}
            />
          )}

          {/* AI Insight / Relaxation / Clarification Banner */}
          {aiState && (
            <div className="bg-indigo-50/80 border border-indigo-200/80 rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#CE0000]">
                  <Sparkles className="w-4 h-4 text-[#E11D2E]" />
                  <span>{aiState.response_text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAiState(null);
                    setAiQuery('');
                    if (typeof window !== 'undefined') sessionStorage.removeItem('Propira_ai_search_ctx');
                    handleResetFilters();
                  }}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Clear AI Context
                </button>
              </div>

              {aiState.clarification_needed && aiState.clarifying_question && (
                <div className="pt-1 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    {aiState.clarifying_question}
                  </p>
                  {aiState.suggested_chips && aiState.suggested_chips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {aiState.suggested_chips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => {
                            setAiQuery(chip);
                            runAiSearch(chip, true);
                          }}
                          className="px-3 py-1 rounded-full bg-white border border-indigo-200 text-[11px] font-bold text-[#CE0000] hover:bg-[#CE0000] hover:text-white transition-colors cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="hidden lg:flex items-center justify-between bg-white rounded-2xl border border-slate-200/80 px-5 py-3 shadow-xs">
            <span className="text-xs font-bold text-slate-600">
              Showing <strong className="text-slate-900">{items.length}</strong> of{' '}
              <strong className="text-slate-900">{total}</strong> verified properties
            </span>
            {loading && (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#CE0000]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Updating results...
              </span>
            )}
          </div>

          {(loading || aiLoading) && items.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm"
                >
                  <div className="h-48 skeleton-shimmer" />
                  <div className="p-4 space-y-3">
                    <div className="h-5 w-28 rounded-md skeleton-shimmer" />
                    <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                    <div className="h-3 w-1/2 rounded-md skeleton-shimmer" />
                    <div className="pt-3 border-t border-slate-100 flex gap-2">
                      <div className="h-3 w-16 rounded skeleton-shimmer" />
                      <div className="h-3 w-16 rounded skeleton-shimmer" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="animate-fade-up bg-white rounded-2xl border border-slate-200 p-14 text-center shadow-sm">
              <p className="text-base font-extrabold text-slate-900">
                No results matching your search!
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Try removing some of the filters to get matching property results.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 mt-4 px-5 py-2.5 rounded-lg bg-[#E51D24] hover:bg-[#c9161d] text-white text-xs font-extrabold cursor-pointer transition-transform hover:scale-105 active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset filters
              </button>
            </div>
          ) : (
            <>
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 transition-opacity duration-200 ${
                  loading || aiLoading ? 'opacity-60' : 'opacity-100'
                }`}
              >
                {items.map((prop, idx) => (
                  <div
                    key={prop.property_id}
                    className="animate-fade-up"
                    style={{ animationDelay: `${Math.min(idx, 8) * 45}ms` }}
                  >
                    <PropertyCard property={prop} />
                  </div>
                ))}
              </div>

              <div ref={sentinelRef} className="py-4 text-center">
                {loadingMore ? (
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[#CE0000]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading more properties...
                  </span>
                ) : hasMore ? (
                  <button
                    type="button"
                    onClick={loadMore}
                    className="px-5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Load More Properties
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-400">
                    All {total} matching properties loaded
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
