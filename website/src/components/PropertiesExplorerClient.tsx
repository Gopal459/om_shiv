'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  List,
  Loader2,
  Map as MapIcon,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { PublicProperty } from '@/types/website';
import { suggestLocalitiesAndProjects } from '@/lib/alwarLocalities';
import { aiSearchProperties, fetchPublicLiveLocalities, fetchPublicPropertiesPaged, type AISearchResponse } from '@/lib/api';
import { PropertyCard } from '@/components/PropertyCard';
import { AIConversationalSearch } from '@/components/AIConversationalSearch';
import { ZillowSplitMap } from '@/components/ZillowSplitMap';
import { PropertyMapViewModal } from '@/components/PropertyMapViewModal';

interface PropertiesExplorerClientProps {
  initialItems: PublicProperty[];
  initialTotal: number;
  initialPropertyType?: number;
  initialLookingType?: number;
  initialLookingTypes?: number[];
  initialSubcatType?: number;
  initialSubcatTypes?: number[];
  initialCity?: string;
  initialFeatured?: boolean;
  initialPgAudience?: string;
  initialPgGender?: number;
  initialPgRoomType?: number;
  initialPgFoodOption?: number;
  initialSort?: 'featured' | 'newest' | 'price_asc' | 'price_desc';
  initialSearch?: string;
  heading?: string;
}

const PAGE_SIZE = 12;

const PROPERTY_TYPE_OPTIONS = [
  { id: 2, label: 'For Sale' },
  { id: 1, label: 'For Rent' },
  { id: 3, label: 'PG / Co-Living' },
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
    { key: 'res_plot', label: 'Residential Plot / Land', subcatIds: [3] },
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

function findInitialSubcatKeys(
  subcatIdsInput?: number | number[],
  preferredLookingTypes?: number[]
): { lookingType?: number; lookingTypes: number[]; keys: string[] } {
  const ids = Array.isArray(subcatIdsInput)
    ? subcatIdsInput.filter((n) => Number.isFinite(n) && n > 0)
    : subcatIdsInput && subcatIdsInput > 0
      ? [subcatIdsInput]
      : [];
  if (ids.length === 0) return { lookingTypes: [], keys: [] };

  const entries = Object.entries(SUBCAT_BY_CATEGORY);
  const preferredEntries =
    preferredLookingTypes && preferredLookingTypes.length > 0
      ? [
          ...entries.filter(([ltStr]) => preferredLookingTypes.includes(Number(ltStr))),
          ...entries.filter(([ltStr]) => !preferredLookingTypes.includes(Number(ltStr))),
        ]
      : entries;

  const matchedKeys: string[] = [];
  const matchedLts = new Set<number>();

  for (const id of ids) {
    let foundLt: number | undefined;
    let foundKey: string | undefined;
    // Prefer exact single-id match, then primary id match, then any includes match
    for (const [ltStr, opts] of preferredEntries) {
      const exact = opts.find((o) => o.subcatIds.length === 1 && o.subcatIds[0] === id);
      if (exact) {
        foundLt = Number(ltStr);
        foundKey = exact.key;
        break;
      }
    }
    if (!foundKey) {
      for (const [ltStr, opts] of preferredEntries) {
        const primary = opts.find((o) => o.subcatIds[0] === id);
        if (primary) {
          foundLt = Number(ltStr);
          foundKey = primary.key;
          break;
        }
      }
    }
    if (!foundKey) {
      for (const [ltStr, opts] of preferredEntries) {
        const anyMatch = opts.find((o) => o.subcatIds.includes(id));
        if (anyMatch) {
          foundLt = Number(ltStr);
          foundKey = anyMatch.key;
          break;
        }
      }
    }
    if (foundKey && !matchedKeys.includes(foundKey)) {
      matchedKeys.push(foundKey);
    }
    if (foundLt != null) {
      matchedLts.add(foundLt);
    }
  }

  const ltArr = Array.from(matchedLts);
  return { lookingType: ltArr[0], lookingTypes: ltArr, keys: matchedKeys };
}

function parseCsvIds(raw: string | null): number[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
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

function formatCompactInr(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '';
  if (val >= 10000000) {
    const cr = val / 10000000;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/\.?0+$/, '')} Cr`;
  }
  if (val >= 100000) {
    const l = val / 100000;
    return `₹${Number.isInteger(l) ? l : l.toFixed(1).replace(/\.0$/, '')} L`;
  }
  return `₹${val.toLocaleString('en-IN')}`;
}

const SORT_OPTIONS: { value: 'featured' | 'newest' | 'price_asc' | 'price_desc'; label: string }[] = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest', label: 'Newest First' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

type DropdownKey = 'ptype' | 'price' | 'bhk' | 'category' | null;

export const PropertiesExplorerClient: React.FC<PropertiesExplorerClientProps> = ({
  initialItems,
  initialTotal,
  initialPropertyType,
  initialLookingType,
  initialLookingTypes,
  initialSubcatType,
  initialSubcatTypes,
  initialCity = '',
  initialFeatured,
  initialPgAudience,
  initialPgGender,
  initialPgRoomType,
  initialPgFoodOption,
  initialSort,
  initialSearch = '',
  heading = 'Properties in Alwar',
}) => {
  const [city, setCity] = useState(initialCity);
  const [locationQuery, setLocationQuery] = useState(initialSearch);
  const [showLocSuggest, setShowLocSuggest] = useState(false);
  const [liveLocalities, setLiveLocalities] = useState<string[]>([]);
  const [liveProjects, setLiveProjects] = useState<string[]>([]);
  const [debouncedQuery, setDebouncedQuery] = useState(initialSearch);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [propertyType, setPropertyType] = useState<number | undefined>(initialPropertyType);
  const resolvedInitialLts =
    initialLookingTypes && initialLookingTypes.length > 0
      ? initialLookingTypes
      : initialLookingType
        ? [initialLookingType]
        : [];
  const resolvedInitialSubcats =
    initialSubcatTypes && initialSubcatTypes.length > 0
      ? initialSubcatTypes
      : initialSubcatType
        ? [initialSubcatType]
        : [];
  const initialSubcatMatch = findInitialSubcatKeys(resolvedInitialSubcats, resolvedInitialLts);
  const [lookingTypes, setLookingTypes] = useState<number[]>(
    resolvedInitialLts.length > 0
      ? resolvedInitialLts
      : initialSubcatMatch.lookingTypes
  );
  const [selectedSubcatKeys, setSelectedSubcatKeys] = useState<string[]>(initialSubcatMatch.keys);
  const [transactionType, setTransactionType] = useState<number | undefined>(undefined);
  const [furnishedType, setFurnishedType] = useState<string | undefined>(undefined);
  const [pgGender, setPgGender] = useState<number | undefined>(initialPgGender);
  const [pgRoomType, setPgRoomType] = useState<number | undefined>(initialPgRoomType);
  const [pgFoodOption, setPgFoodOption] = useState<number | undefined>(initialPgFoodOption);
  const [pgAudience, setPgAudience] = useState<string | undefined>(initialPgAudience);
  const [sourceType, setSourceType] = useState<number | undefined>(undefined);
  const [bhk, setBhk] = useState<number | undefined>(undefined);
  const [budgetKey, setBudgetKey] = useState('all');
  const [customMinPrice, setCustomMinPrice] = useState('');
  const [customMaxPrice, setCustomMaxPrice] = useState('');
  const [debouncedMinPrice, setDebouncedMinPrice] = useState('');
  const [debouncedMaxPrice, setDebouncedMaxPrice] = useState('');
  const [featuredOnly, setFeaturedOnly] = useState<boolean>(Boolean(initialFeatured));
  const [sortBy, setSortBy] = useState<'featured' | 'newest' | 'price_asc' | 'price_desc'>(
    initialSort || 'featured'
  );

  const [openDropdown, setOpenDropdown] = useState<DropdownKey>(null);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [showSortSheet, setShowSortSheet] = useState(false);
  const [hoveredPropertyId, setHoveredPropertyId] = useState<number | null>(null);
  const [showMapView, setShowMapView] = useState(false);

  // Auto-open Map View when navigated from HeroSearch "Map View" button (?view=map)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'map') {
      setShowMapView(true);
      setMobileView('map');
    }
  }, []);

  const [items, setItems] = useState<PublicProperty[]>(initialItems);
  const [total, setTotal] = useState<number>(initialTotal);
  const [nearestItems, setNearestItems] = useState<PublicProperty[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // AI Smart Search & Multi-Turn Context State
  const [aiQuery, setAiQuery] = useState(initialSearch);
  const [aiState, setAiState] = useState<AISearchResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showAdvisor, setShowAdvisor] = useState(false);
  const skipNextFilterFetchRef = useRef(false);

  const didMountRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const filterBarRef = useRef<HTMLDivElement | null>(null);

  // Load live Alwar localities & projects (only colonies with >= 1 live listing)
  useEffect(() => {
    let active = true;
    fetchPublicLiveLocalities().then((data) => {
      if (!active) return;
      if (data.localities.length > 0) setLiveLocalities(data.localities.map((l) => l.name));
      if (data.projects.length > 0) setLiveProjects(data.projects.map((p) => p.name));
    });
    return () => {
      active = false;
    };
  }, []);

  // Close top filter dropdowns and search suggestions on outside click/tap, Escape, or Back
  useEffect(() => {
    const onDocClick = (e: MouseEvent | TouchEvent) => {
      if (filterBarRef.current && !filterBarRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowLocSuggest(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setShowLocSuggest(false);
        setShowFilterSheet(false);
        setShowSortSheet(false);
        searchInputRef.current?.blur();
      }
    };
    const onPopState = () => {
      setShowLocSuggest(false);
      setOpenDropdown(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('touchstart', onDocClick, { passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onPopState);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('touchstart', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const applyAiResponseToGrid = useCallback((res: AISearchResponse) => {
    setAiState(res);
    if (res.ready_for_search || (res.items && res.items.length > 0)) {
      setItems(res.items);
      setTotal(res.total_found);
    }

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
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('ai') === '1' && initialSearch && initialSearch.trim().length > 0) {
      runAiSearch(initialSearch, false);
    }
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
    const lts =
      initialLookingTypes && initialLookingTypes.length > 0
        ? initialLookingTypes
        : initialLookingType
          ? [initialLookingType]
          : [];
    const scs =
      initialSubcatTypes && initialSubcatTypes.length > 0
        ? initialSubcatTypes
        : initialSubcatType
          ? [initialSubcatType]
          : [];
    const m = findInitialSubcatKeys(scs, lts);
    setLookingTypes(lts.length > 0 ? lts : m.lookingTypes);
    setSelectedSubcatKeys(m.keys);
    setCity(initialCity);
    setFeaturedOnly(Boolean(initialFeatured));
    setSortBy(initialSort || 'featured');
    setLocationQuery(initialSearch);
    setDebouncedQuery(initialSearch);
  }, [initialPropertyType, initialLookingType, initialLookingTypes, initialSubcatType, initialSubcatTypes, initialCity, initialFeatured, initialSort, initialSearch]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const cityParam = sp.get('city');
    if (cityParam) setCity(cityParam);
    const categoryParams = parseCsvIds(sp.get('category'));
    if (categoryParams.length > 0) setLookingTypes(categoryParams);
    const subcatParams = parseCsvIds(sp.get('subcat'));
    if (subcatParams.length > 0) {
      const m = findInitialSubcatKeys(subcatParams, categoryParams);
      if (m.lookingTypes.length > 0 && categoryParams.length === 0) setLookingTypes(m.lookingTypes);
      if (m.keys.length > 0) setSelectedSubcatKeys(m.keys);
    }
    const bhkParam = Number(sp.get('bhk'));
    if (bhkParam > 0) setBhk(bhkParam);
    const budgetParam = sp.get('budget');
    if (budgetParam) setBudgetKey(budgetParam);
    const minPriceParam = sp.get('min_price');
    const maxPriceParam = sp.get('max_price');
    if ((minPriceParam && Number(minPriceParam) > 0) || (maxPriceParam && Number(maxPriceParam) > 0)) {
      setBudgetKey('custom');
      if (minPriceParam && Number(minPriceParam) > 0) {
        setCustomMinPrice(minPriceParam);
        setDebouncedMinPrice(minPriceParam);
      }
      if (maxPriceParam && Number(maxPriceParam) > 0) {
        setCustomMaxPrice(maxPriceParam);
        setDebouncedMaxPrice(maxPriceParam);
      }
    }
    const srcParam = Number(sp.get('source'));
    if (srcParam > 0) setSourceType(srcParam);
    const txParam = Number(sp.get('tx'));
    if (txParam > 0) setTransactionType(txParam);
    const furnParam = sp.get('furnished');
    if (furnParam) setFurnishedType(furnParam);
    const pgGenderParam = Number(sp.get('pg_gender') || sp.get('gender'));
    if (pgGenderParam > 0) setPgGender(pgGenderParam);
    const pgRoomParam = Number(sp.get('pg_room') || sp.get('room'));
    if (pgRoomParam > 0) setPgRoomType(pgRoomParam);
    const pgFoodParam = Number(sp.get('pg_food') || sp.get('food'));
    if (pgFoodParam > 0) setPgFoodOption(pgFoodParam);
    const sortParam = sp.get('sort');
    if (sortParam === 'newest' || sortParam === 'price_asc' || sortParam === 'price_desc' || sortParam === 'featured') {
      setSortBy(sortParam);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(locationQuery.trim()), 350);
    return () => clearTimeout(t);
  }, [locationQuery]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedMinPrice(customMinPrice.trim());
      setDebouncedMaxPrice(customMaxPrice.trim());
    }, 350);
    return () => clearTimeout(t);
  }, [customMinPrice, customMaxPrice]);

  const handlePropertyTypeSwitch = (nextType: number | undefined) => {
    setPropertyType(nextType);
    setBudgetKey('all');
    setCustomMinPrice('');
    setCustomMaxPrice('');
    setDebouncedMinPrice('');
    setDebouncedMaxPrice('');
    if (nextType === 3) {
      setLookingTypes([]);
      setSelectedSubcatKeys([]);
      setTransactionType(undefined);
      setFurnishedType(undefined);
      setBhk(undefined);
    } else if (nextType === 1) {
      setTransactionType(undefined);
      setPgGender(undefined);
      setPgRoomType(undefined);
      setPgFoodOption(undefined);
    } else {
      setFurnishedType(undefined);
      setPgGender(undefined);
      setPgRoomType(undefined);
      setPgFoodOption(undefined);
    }
  };

  const buildQuery = useCallback(
    (offset: number) => {
      const budget = budgetKey === 'custom' ? undefined : budgetPresets.find((b) => b.key === budgetKey);
      const parsedMin = budgetKey === 'custom' && Number(debouncedMinPrice) > 0 ? Number(debouncedMinPrice) : budget?.min;
      const parsedMax = budgetKey === 'custom' && Number(debouncedMaxPrice) > 0 ? Number(debouncedMaxPrice) : budget?.max;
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
        pg_audience: isPG ? pgAudience : undefined,
        source_type: sourceType,
        bhk: showBhk ? bhk : undefined,
        min_price: parsedMin,
        max_price: parsedMax,
        city: city || undefined,
        featured: featuredOnly || undefined,
        sort: sortBy,
        search: debouncedQuery || undefined,
        limit: PAGE_SIZE,
        offset,
      };
    },
    [
      budgetPresets,
      budgetKey,
      debouncedMinPrice,
      debouncedMaxPrice,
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
      pgAudience,
      sourceType,
      bhk,
      city,
      featuredOnly,
      sortBy,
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
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams();
      if (propertyType === 2) qs.set('type', 'buy');
      else if (propertyType === 1) qs.set('type', 'rent');
      else if (propertyType === 3) qs.set('type', 'pg');
      if (lookingTypes.length > 0) qs.set('category', lookingTypes.join(','));
      if (selectedSubcatKeys.length > 0) {
        const allSubcatOpts = Object.values(SUBCAT_BY_CATEGORY).flat();
        const subIds = Array.from(
          new Set(
            selectedSubcatKeys.flatMap(
              (k) => allSubcatOpts.find((o) => o.key === k)?.subcatIds || []
            )
          )
        );
        if (subIds.length > 0) qs.set('subcat', subIds.join(','));
      }
      if (city) qs.set('city', city);
      if (bhk) qs.set('bhk', String(bhk));
      if (budgetKey === 'custom') {
        if (Number(debouncedMinPrice) > 0) qs.set('min_price', debouncedMinPrice);
        if (Number(debouncedMaxPrice) > 0) qs.set('max_price', debouncedMaxPrice);
      } else if (budgetKey && budgetKey !== 'all') {
        qs.set('budget', budgetKey);
      }
      if (sourceType) qs.set('source', String(sourceType));
      if (transactionType) qs.set('tx', String(transactionType));
      if (furnishedType) qs.set('furnished', furnishedType);
      if (isPG && pgGender) qs.set('pg_gender', String(pgGender));
      if (isPG && pgRoomType) qs.set('pg_room', String(pgRoomType));
      if (isPG && pgFoodOption) qs.set('pg_food', String(pgFoodOption));
      if (featuredOnly) qs.set('featured', '1');
      if (debouncedQuery) qs.set('search', debouncedQuery);
      if (sortBy && sortBy !== 'featured') qs.set('sort', sortBy);
      const qStr = qs.toString();
      const nextUrl = qStr ? `${window.location.pathname}?${qStr}` : window.location.pathname;
      window.history.replaceState(null, '', nextUrl);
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

  useEffect(() => {
    if (loading || aiLoading || items.length > 0) {
      if (items.length > 0 && nearestItems.length > 0) setNearestItems([]);
      return;
    }
    let cancelled = false;
    fetchPublicPropertiesPaged({
      property_type: propertyType,
      limit: 4,
      offset: 0,
    })
      .then((res) => {
        if (!cancelled) setNearestItems(res.items || []);
      })
      .catch(() => {
        if (!cancelled) setNearestItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [items.length, loading, aiLoading, propertyType]);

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
    setPgAudience(undefined);
    setSourceType(undefined);
    setBhk(undefined);
    setBudgetKey('all');
    setCustomMinPrice('');
    setCustomMaxPrice('');
    setDebouncedMinPrice('');
    setDebouncedMaxPrice('');
    setFeaturedOnly(false);
    setSortBy('featured');
    setOpenDropdown(null);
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

  const extraFilterCount =
    (sourceType ? 1 : 0) +
    (transactionType ? 1 : 0) +
    (furnishedType ? 1 : 0) +
    (pgGender ? 1 : 0) +
    (pgRoomType ? 1 : 0) +
    (pgFoodOption ? 1 : 0) +
    (featuredOnly ? 1 : 0) +
    (city && city !== 'Alwar' ? 1 : 0);

  const hasCustomBudget =
    budgetKey === 'custom' && (Number(debouncedMinPrice) > 0 || Number(debouncedMaxPrice) > 0);
  const customPriceLabel = (() => {
    const minN = Number(debouncedMinPrice);
    const maxN = Number(debouncedMaxPrice);
    if (minN > 0 && maxN > 0) return `${formatCompactInr(minN)} – ${formatCompactInr(maxN)}`;
    if (minN > 0) return `Min ${formatCompactInr(minN)}`;
    if (maxN > 0) return `Up to ${formatCompactInr(maxN)}`;
    return 'Price';
  })();

  const ptypeLabel =
    PROPERTY_TYPE_OPTIONS.find((o) => o.id === propertyType)?.label || 'Buy / Rent';
  const priceLabel =
    budgetKey === 'custom'
      ? customPriceLabel
      : budgetKey === 'all'
        ? 'Price'
        : budgetPresets.find((b) => b.key === budgetKey)?.label || 'Price';
  const bhkLabel = bhk ? (bhk >= 4 ? '4+ BHK' : `${bhk} BHK`) : 'BHK';
  const catLabel =
    lookingTypes.length === 1
      ? LOOKING_TYPE_OPTIONS.find((o) => o.id === lookingTypes[0])?.label || 'Property Type'
      : lookingTypes.length > 1
        ? `${lookingTypes.length} Types`
        : 'Property Type';

  const hasAnyFilter = Boolean(
    propertyType ||
      lookingTypes.length > 0 ||
      selectedSubcatKeys.length > 0 ||
      bhk ||
      (budgetKey !== 'all' && (budgetKey !== 'custom' || hasCustomBudget)) ||
      debouncedQuery ||
      extraFilterCount > 0
  );

  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (propertyType) {
    activeChips.push({
      key: 'ptype',
      label: ptypeLabel,
      onRemove: () => handlePropertyTypeSwitch(undefined),
    });
  }
  for (const lt of lookingTypes) {
    const lLabel = LOOKING_TYPE_OPTIONS.find((o) => o.id === lt)?.label;
    if (lLabel) {
      activeChips.push({
        key: `lt-${lt}`,
        label: lLabel,
        onRemove: () => setLookingTypes((prev) => prev.filter((x) => x !== lt)),
      });
    }
  }
  const allSubcats = Object.values(SUBCAT_BY_CATEGORY).flat();
  for (const sk of selectedSubcatKeys) {
    const found = allSubcats.find((s) => s.key === sk);
    if (found) {
      activeChips.push({
        key: `sub-${sk}`,
        label: found.label,
        onRemove: () => setSelectedSubcatKeys((prev) => prev.filter((x) => x !== sk)),
      });
    }
  }
  if (bhk) {
    activeChips.push({
      key: 'bhk',
      label: bhk >= 4 ? '4+ BHK' : `${bhk} BHK`,
      onRemove: () => setBhk(undefined),
    });
  }
  if (budgetKey !== 'all' && (budgetKey !== 'custom' || hasCustomBudget)) {
    activeChips.push({
      key: 'budget',
      label: priceLabel,
      onRemove: () => {
        setBudgetKey('all');
        setCustomMinPrice('');
        setCustomMaxPrice('');
        setDebouncedMinPrice('');
        setDebouncedMaxPrice('');
      },
    });
  }
  if (debouncedQuery) {
    activeChips.push({
      key: 'search',
      label: `Location: ${debouncedQuery}`,
      onRemove: () => {
        setLocationQuery('');
        setDebouncedQuery('');
      },
    });
  }
  if (sourceType) {
    const sLabel = LISTED_BY_OPTIONS.find((o) => o.id === sourceType)?.label;
    if (sLabel) {
      activeChips.push({
        key: 'source',
        label: `By ${sLabel}`,
        onRemove: () => setSourceType(undefined),
      });
    }
  }
  if (transactionType) {
    const tLabel = SALE_TYPE_OPTIONS.find((o) => o.id === transactionType)?.label;
    if (tLabel) {
      activeChips.push({
        key: 'tx',
        label: tLabel,
        onRemove: () => setTransactionType(undefined),
      });
    }
  }
  if (furnishedType) {
    activeChips.push({
      key: 'furnished',
      label: furnishedType,
      onRemove: () => setFurnishedType(undefined),
    });
  }
  if (featuredOnly) {
    activeChips.push({
      key: 'featured',
      label: 'Featured Only',
      onRemove: () => setFeaturedOnly(false),
    });
  }
  if (isPG && pgGender) {
    const gLabel = PG_GENDER_OPTIONS.find((o) => o.id === pgGender)?.label || 'PG Gender';
    activeChips.push({
      key: 'pg_gender',
      label: `PG: ${gLabel}`,
      onRemove: () => setPgGender(undefined),
    });
  }
  if (isPG && pgRoomType) {
    const rLabel = PG_ROOM_OPTIONS.find((o) => o.id === pgRoomType)?.label || 'Room Type';
    activeChips.push({
      key: 'pg_room',
      label: rLabel,
      onRemove: () => setPgRoomType(undefined),
    });
  }
  if (isPG && pgFoodOption) {
    const fLabel = PG_FOOD_OPTIONS.find((o) => o.id === pgFoodOption)?.label || 'Food';
    activeChips.push({
      key: 'pg_food',
      label: fLabel,
      onRemove: () => setPgFoodOption(undefined),
    });
  }

  return (
    <div className="w-full pb-16 lg:pb-0">
      {/* TOP STICKY BAR: Mobile = clean Search + single AI button; Desktop = single-row filter bar */}
      <div
        ref={filterBarRef}
        className="sticky top-14 sm:top-20 z-30 bg-white border-b border-slate-200 shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
      >
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2 lg:py-2.5 flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* Search Input (Visible on both Mobile & Desktop; Mobile includes single compact AI button) */}
          <div ref={searchBoxRef} className="flex items-center gap-2 lg:w-[340px] xl:w-[390px] shrink-0 relative">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={locationQuery}
                onFocus={() => setShowLocSuggest(true)}
                onChange={(e) => {
                  setLocationQuery(e.target.value);
                  setShowLocSuggest(true);
                }}
                placeholder="Locality, project, or BHK..."
                className="w-full pl-9 pr-8 py-2.5 lg:py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#D7191F] focus:ring-2 focus:ring-[#D7191F]/15"
              />
              {locationQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setLocationQuery('');
                    setDebouncedQuery('');
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Autocomplete Suggestions (Live Alwar Colonies Only + BHK Phrases) */}
              {showLocSuggest &&
                (() => {
                  const sugg = suggestLocalitiesAndProjects(
                    locationQuery,
                    liveProjects,
                    6,
                    liveLocalities
                  );
                  if (sugg.length === 0) return null;
                  return (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
                      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 border-b border-slate-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Suggestions
                        </span>
                        <button
                          type="button"
                          aria-label="Close suggestions"
                          onClick={() => {
                            setShowLocSuggest(false);
                            searchInputRef.current?.blur();
                          }}
                          className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Close</span>
                        </button>
                      </div>
                      {sugg.map((item) => (
                        <button
                          key={`${item.kind}-${item.label}`}
                          type="button"
                          onClick={() => {
                            if (item.bhk && item.locality) {
                              setBhk(item.bhk);
                              setLocationQuery(item.locality);
                              setDebouncedQuery(item.locality);
                            } else if (item.bhk && !item.locality) {
                              setBhk(item.bhk);
                              setLocationQuery('');
                              setDebouncedQuery('');
                            } else {
                              setLocationQuery(item.label);
                              setDebouncedQuery(item.label);
                            }
                            setShowLocSuggest(false);
                            searchInputRef.current?.blur();
                          }}
                          className="w-full px-3 py-2.5 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2 border-b last:border-b-0 border-slate-100 cursor-pointer"
                        >
                          <span className="font-semibold text-slate-800 truncate">{item.label}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                            {item.kind}
                          </span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
            </div>

            {/* Single compact AI button on Mobile (no duplicate AI button anywhere else on mobile) */}
            <button
              type="button"
              aria-label="Toggle AI Property Search"
              onClick={() => setShowAdvisor((v) => !v)}
              className={`lg:hidden inline-flex items-center justify-center gap-1 min-h-[42px] px-3 rounded-xl text-xs font-extrabold cursor-pointer shrink-0 transition ${
                showAdvisor ? 'bg-[#D7191F] text-white' : 'bg-[#D7191F]/10 text-[#D7191F]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI</span>
            </button>
          </div>

          {/* Desktop Single-Row Filter Bar (Mobile uses bottom Sort / Filter / Map bar + single Filter Sheet) */}
          <div className="hidden lg:flex items-center gap-2 flex-1">
            {/* 1. Buy / Rent / PG */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown((d) => (d === 'ptype' ? null : 'ptype'))}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                  propertyType
                    ? 'border-[#D7191F] bg-[#D7191F]/5 text-[#D7191F]'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                }`}
              >
                <span>{ptypeLabel}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {openDropdown === 'ptype' && (
                <div className="fixed lg:absolute left-3 right-3 lg:left-0 lg:right-auto top-[148px] lg:top-full lg:mt-1.5 w-auto lg:w-52 bg-white rounded-2xl border border-slate-200 shadow-2xl p-2 z-50 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      handlePropertyTypeSwitch(undefined);
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                      propertyType === undefined ? 'bg-[#D7191F]/10 text-[#D7191F]' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span>All (Buy, Rent, PG)</span>
                    {propertyType === undefined && <Check className="w-3.5 h-3.5" />}
                  </button>
                  {PROPERTY_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        handlePropertyTypeSwitch(opt.id);
                        setOpenDropdown(null);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                        propertyType === opt.id ? 'bg-[#D7191F]/10 text-[#D7191F]' : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {propertyType === opt.id && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Price */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setOpenDropdown((d) => (d === 'price' ? null : 'price'))}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                  budgetKey !== 'all'
                    ? 'border-[#D7191F] bg-[#D7191F]/5 text-[#D7191F]'
                    : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                }`}
              >
                <span>{priceLabel}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {openDropdown === 'price' && (
                <div className="absolute left-0 top-full mt-1.5 w-72 bg-white rounded-2xl border border-slate-200 shadow-2xl p-3 z-50 space-y-2">
                  <div className="space-y-1">
                    {budgetPresets.map((b) => (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => {
                          setBudgetKey(b.key);
                          setCustomMinPrice('');
                          setCustomMaxPrice('');
                          setDebouncedMinPrice('');
                          setDebouncedMaxPrice('');
                          setOpenDropdown(null);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer ${
                          budgetKey === b.key ? 'bg-[#D7191F]/10 text-[#D7191F]' : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span>{b.label}</span>
                        {budgetKey === b.key && <Check className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100">
                    <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1.5">
                      Custom Range (₹)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder={isBuy ? 'Min e.g. 2000000' : 'Min ₹'}
                        value={customMinPrice}
                        onChange={(e) => {
                          setCustomMinPrice(e.target.value);
                          setBudgetKey('custom');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#D7191F]"
                      />
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder={isBuy ? 'Max e.g. 6000000' : 'Max ₹'}
                        value={customMaxPrice}
                        onChange={(e) => {
                          setCustomMaxPrice(e.target.value);
                          setBudgetKey('custom');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#D7191F]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 3. BHK */}
            {showBhk && (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenDropdown((d) => (d === 'bhk' ? null : 'bhk'))}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                    bhk
                      ? 'border-[#D7191F] bg-[#D7191F]/5 text-[#D7191F]'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                  }`}
                >
                  <span>{bhkLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {openDropdown === 'bhk' && (
                  <div className="fixed lg:absolute left-3 right-3 lg:left-0 lg:right-auto top-[148px] lg:top-full lg:mt-1.5 w-auto lg:w-56 bg-white rounded-2xl border border-slate-200 shadow-2xl p-3 z-50">
                    <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-2">
                      Bedrooms (BHK)
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setBhk(undefined);
                          setOpenDropdown(null);
                        }}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                          bhk === undefined
                            ? 'border-[#D7191F] bg-[#D7191F] text-white'
                            : 'border-slate-200 text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        Any
                      </button>
                      {BHK_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setBhk(bhk === opt.id ? undefined : opt.id);
                            setOpenDropdown(null);
                          }}
                          className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                            bhk === opt.id
                              ? 'border-[#D7191F] bg-[#D7191F] text-white'
                              : 'border-slate-200 text-slate-700 hover:border-slate-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 4. Property Type */}
            {!isPG && (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenDropdown((d) => (d === 'category' ? null : 'category'))}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                    lookingTypes.length > 0 || selectedSubcatKeys.length > 0
                      ? 'border-[#D7191F] bg-[#D7191F]/5 text-[#D7191F]'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                  }`}
                >
                  <span>{catLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {openDropdown === 'category' && (
                  <div className="fixed lg:absolute left-3 right-3 lg:left-0 lg:right-auto top-[148px] lg:top-full lg:mt-1.5 w-auto lg:w-72 max-h-[65vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl p-3 z-50 space-y-2.5">
                    <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                      Property Category
                    </p>
                    <div className="space-y-1.5">
                      {LOOKING_TYPE_OPTIONS.map((lt) => {
                        const checked = lookingTypes.includes(lt.id);
                        const subOpts = SUBCAT_BY_CATEGORY[lt.id] || [];
                        return (
                          <div key={lt.id} className="space-y-1">
                            <button
                              type="button"
                              onClick={() => toggleLookingType(lt.id)}
                              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 text-left cursor-pointer"
                            >
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center ${
                                  checked
                                    ? 'bg-[#D7191F] border-[#D7191F] text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                              <span className="text-xs font-bold text-slate-800">{lt.label}</span>
                            </button>
                            {checked && subOpts.length > 0 && (
                              <div className="pl-6 space-y-1">
                                {subOpts.map((sub) => {
                                  const subChecked = selectedSubcatKeys.includes(sub.key);
                                  return (
                                    <button
                                      key={sub.key}
                                      type="button"
                                      onClick={() => toggleSubcatKey(sub.key)}
                                      className="w-full flex items-center gap-2 py-1 text-left cursor-pointer"
                                    >
                                      <span
                                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                                          subChecked
                                            ? 'bg-[#D7191F] border-[#D7191F] text-white'
                                            : 'border-slate-300 bg-white'
                                        }`}
                                      >
                                        {subChecked && <Check className="w-2.5 h-2.5" />}
                                      </span>
                                      <span className="text-[11px] font-semibold text-slate-700">
                                        {sub.label}
                                      </span>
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
              </div>
            )}

            {/* 5. All Filters (opens Single Unified Filter Sheet) */}
            <button
              type="button"
              onClick={() => {
                setOpenDropdown(null);
                setShowFilterSheet(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition whitespace-nowrap shrink-0 ${
                extraFilterCount > 0 || activeChips.length > 0
                  ? 'border-[#D7191F] bg-[#D7191F]/5 text-[#D7191F]'
                  : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>All Filters{activeChips.length > 0 ? ` (${activeChips.length})` : ''}</span>
            </button>

            {/* 6. AI Search Toggle (Desktop) */}
            <button
              type="button"
              aria-label="Toggle AI Property Search"
              onClick={() => setShowAdvisor((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition shrink-0 whitespace-nowrap ${
                showAdvisor
                  ? 'bg-[#D7191F] text-white'
                  : 'bg-[#D7191F]/10 text-[#D7191F] hover:bg-[#D7191F]/15'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Search</span>
            </button>

            {/* 7. Fullscreen 3D Map View Modal (Desktop) */}
            <button
              type="button"
              aria-label="Open Map View"
              onClick={() => setShowMapView(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 hover:border-amber-400 hover:bg-slate-900 hover:text-amber-300 text-xs font-bold cursor-pointer transition shrink-0 whitespace-nowrap"
            >
              <MapIcon className="w-3.5 h-3.5 text-amber-500" />
              <span>Map View</span>
            </button>

            {hasAnyFilter && (
              <button
                type="button"
                aria-label="Reset all filters"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-[#D7191F] hover:bg-slate-100 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* SPLIT VIEW: LEFT MAP + RIGHT PROPERTY LIST */}
      <div className="max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-12 lg:items-start">
        {/* LEFT: ZILLOW-STYLE STICKY MAP (Desktop always visible; Mobile visible when toggled) */}
        <div
          className={`lg:col-span-6 lg:block lg:sticky lg:top-[136px] lg:h-[calc(100vh-136px)] border-r border-slate-200 ${
            mobileView === 'map' ? 'block h-[68vh] min-h-[420px]' : 'hidden'
          }`}
        >
          <ZillowSplitMap
            properties={items}
            total={total}
            hoveredPropertyId={hoveredPropertyId}
            isVisible={mobileView === 'map'}
            selectedArea={debouncedQuery || (city && city.toLowerCase() !== 'all' ? city : '')}
            onSelectArea={(area) => {
              setCity('');
              setLocationQuery(area || '');
              setDebouncedQuery(area || '');
            }}
          />
        </div>

        {/* RIGHT: RESULTS LIST */}
        <div
          className={`lg:col-span-6 p-4 sm:p-5 space-y-4 ${
            mobileView === 'map' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Results Header + Sort */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-extrabold text-slate-900 leading-snug break-words">
                {heading}
              </h1>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 mt-0.5 flex items-center gap-1.5">
                <span className="truncate">
                  Showing <strong className="text-slate-900">{items.length}</strong> of{' '}
                  <strong className="text-slate-900">{total}</strong> results
                </span>
                {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D7191F] shrink-0" />}
              </p>
            </div>

            <div className="hidden lg:flex items-center gap-1.5 shrink-0">
              <label htmlFor="prop-sort" className="text-xs font-bold text-slate-500">
                Sort:
              </label>
              <select
                id="prop-sort"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'featured' | 'newest' | 'price_asc' | 'price_desc')
                }
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-[#D7191F] cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Active Filter Chips */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#D7191F]/10 hover:bg-[#D7191F]/20 text-[#D7191F] text-[11px] font-bold transition-colors cursor-pointer"
                >
                  <span>{chip.label}</span>
                  <X className="w-3 h-3 shrink-0" />
                </button>
              ))}
              {activeChips.length > 1 && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-2.5 py-1 rounded-full bg-slate-200/70 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
          )}

          {/* AI Conversational Advisor (opens on AI button click) */}
          {showAdvisor && (
            <AIConversationalSearch
              initialQuery={initialSearch}
              initialResponse={aiState}
              activeTab={propertyType === 1 ? 'rent' : propertyType === 3 ? 'pg' : propertyType === 2 ? 'buy' : undefined}
              onResultsUpdate={applyAiResponseToGrid}
              onClose={() => setShowAdvisor(false)}
            />
          )}

          {/* Compact AI Context Bar (only when advisor panel is closed — avoids T7 duplicate text) */}
          {aiState && !showAdvisor && (
            <div className="bg-red-50 border border-red-200 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#D7191F]">
                <Sparkles className="w-4 h-4 text-[#D7191F] shrink-0" />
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
                className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer shrink-0"
              >
                Clear AI
              </button>
            </div>
          )}

          {/* 2-Column Property Grid */}
          {(loading || aiLoading) && items.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm"
                >
                  <div className="h-44 skeleton-shimmer" />
                  <div className="p-4 space-y-3">
                    <div className="h-5 w-28 rounded-md skeleton-shimmer" />
                    <div className="h-4 w-3/4 rounded-md skeleton-shimmer" />
                    <div className="h-3 w-1/2 rounded-md skeleton-shimmer" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="space-y-5">
              <div className="animate-fade-up bg-white rounded-2xl border border-slate-200 p-8 text-center shadow-sm">
                <p className="text-base font-extrabold text-slate-900">
                  {debouncedQuery
                    ? `No exact matches in "${debouncedQuery}" right now`
                    : 'No exact matches for these filters'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {nearestItems.length > 0
                    ? 'Here are the closest available properties in Alwar, or reset your filters to see all listings.'
                    : 'Try removing some filters to see more matching properties.'}
                </p>
                <button
                  type="button"
                  aria-label="Reset all filters"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 mt-4 px-5 py-2.5 rounded-lg bg-[#D7191F] hover:bg-[#b8141a] text-white text-xs font-extrabold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset filters
                </button>
              </div>

              {nearestItems.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Nearest Available Matches in Alwar
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {nearestItems.map((prop) => (
                      <PropertyCard key={`near-${prop.property_id}`} property={prop} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 gap-4 transition-opacity duration-200 ${
                  loading || aiLoading ? 'opacity-60' : 'opacity-100'
                }`}
              >
                {items.map((prop, idx) => (
                  <div
                    key={prop.property_id}
                    onMouseEnter={() => setHoveredPropertyId(prop.property_id)}
                    onMouseLeave={() => setHoveredPropertyId(null)}
                    className="animate-fade-up"
                    style={{ animationDelay: `${Math.min(idx, 8) * 40}ms` }}
                  >
                    <PropertyCard property={prop} />
                  </div>
                ))}
              </div>

              <div ref={sentinelRef} className="py-4 text-center">
                {loadingMore ? (
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[#D7191F]">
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

      {/* MOBILE FIXED BOTTOM BAR: Sort | Filter | Map (replaces scattered bars & floating Map pill) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]">
        <div className="grid grid-cols-3 divide-x divide-slate-200">
          <button
            type="button"
            onClick={() => setShowSortSheet(true)}
            className={`min-h-[52px] inline-flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer transition ${
              sortBy !== 'featured' ? 'text-[#D7191F]' : 'text-slate-800'
            }`}
          >
            <ArrowUpDown className="w-4 h-4 shrink-0" />
            <span>Sort</span>
            {sortBy !== 'featured' && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#D7191F]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowFilterSheet(true)}
            className={`min-h-[52px] inline-flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer transition ${
              activeChips.length > 0 ? 'text-[#D7191F]' : 'text-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>Filter</span>
            {activeChips.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#D7191F] text-white text-[10px] font-extrabold leading-none">
                {activeChips.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileView((v) => (v === 'list' ? 'map' : 'list'))}
            className={`min-h-[52px] inline-flex items-center justify-center gap-1.5 text-xs font-extrabold cursor-pointer transition ${
              mobileView === 'map' ? 'bg-slate-900 text-white' : 'text-slate-800'
            }`}
          >
            {mobileView === 'list' ? (
              <>
                <MapIcon className="w-4 h-4 shrink-0 text-[#D7191F]" />
                <span>Map</span>
              </>
            ) : (
              <>
                <List className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>List</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* MOBILE SORT BOTTOM SHEET */}
      {showSortSheet && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end justify-center"
          onClick={() => setShowSortSheet(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-t-3xl p-5 pb-7 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">Sort Properties</h2>
              <button
                type="button"
                aria-label="Close sort sheet"
                onClick={() => setShowSortSheet(false)}
                className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {SORT_OPTIONS.map((opt) => {
                const active = sortBy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setSortBy(opt.value);
                      setShowSortSheet(false);
                    }}
                    className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-between cursor-pointer transition ${
                      active
                        ? 'bg-[#D7191F]/10 text-[#D7191F]'
                        : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="w-4 h-4" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SINGLE UNIFIED FILTER SHEET (Mobile Bottom Sheet + Desktop Modal) */}
      {showFilterSheet && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end lg:items-center justify-center"
          onClick={() => setShowFilterSheet(false)}
        >
          <div
            className="w-full lg:max-w-xl bg-white rounded-t-3xl lg:rounded-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Filters</h2>
                <p className="text-[11px] font-semibold text-slate-500">
                  {total} matching {total === 1 ? 'property' : 'properties'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {hasAnyFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-extrabold text-[#D7191F] hover:underline cursor-pointer"
                  >
                    Reset All
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setShowFilterSheet(false)}
                  className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Filter Sections */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {/* 1. Purpose */}
              <div>
                <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                  Looking To
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePropertyTypeSwitch(undefined)}
                    className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      propertyType === undefined
                        ? 'border-[#D7191F] bg-[#D7191F] text-white'
                        : 'border-slate-200 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    All
                  </button>
                  {PROPERTY_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handlePropertyTypeSwitch(opt.id)}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        propertyType === opt.id
                          ? 'border-[#D7191F] bg-[#D7191F] text-white'
                          : 'border-slate-200 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Budget / Price (Presets + Custom Min/Max) */}
              <div>
                <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                  Budget / Price
                </p>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {budgetPresets.map((b) => (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => {
                        setBudgetKey(b.key);
                        setCustomMinPrice('');
                        setCustomMaxPrice('');
                        setDebouncedMinPrice('');
                        setDebouncedMaxPrice('');
                      }}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        budgetKey === b.key
                          ? 'border-[#D7191F] bg-[#D7191F] text-white'
                          : 'border-slate-200 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Min Price (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder={isBuy ? 'e.g. 2000000' : 'e.g. 5000'}
                      value={customMinPrice}
                      onChange={(e) => {
                        setCustomMinPrice(e.target.value);
                        setBudgetKey('custom');
                      }}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#D7191F]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Max Price (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      placeholder={isBuy ? 'e.g. 6000000' : 'e.g. 25000'}
                      value={customMaxPrice}
                      onChange={(e) => {
                        setCustomMaxPrice(e.target.value);
                        setBudgetKey('custom');
                      }}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#D7191F]"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Property Category & Subtype */}
              {!isPG && (
                <div>
                  <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                    Property Type
                  </p>
                  <div className="space-y-2">
                    {LOOKING_TYPE_OPTIONS.map((lt) => {
                      const checked = lookingTypes.includes(lt.id);
                      const subOpts = SUBCAT_BY_CATEGORY[lt.id] || [];
                      return (
                        <div key={lt.id} className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => toggleLookingType(lt.id)}
                            className={`w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left cursor-pointer ${
                              checked
                                ? 'border-[#D7191F] bg-[#D7191F]/5 text-[#D7191F]'
                                : 'border-slate-200 text-slate-800 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-[#D7191F] border-[#D7191F] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="text-xs font-bold">{lt.label}</span>
                          </button>
                          {checked && subOpts.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pl-4">
                              {subOpts.map((sub) => {
                                const subChecked = selectedSubcatKeys.includes(sub.key);
                                return (
                                  <button
                                    key={sub.key}
                                    type="button"
                                    onClick={() => toggleSubcatKey(sub.key)}
                                    className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                                      subChecked
                                        ? 'border-[#D7191F] bg-[#D7191F] text-white'
                                        : 'border-slate-200 bg-white text-slate-700'
                                    }`}
                                  >
                                    {sub.label}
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

              {/* 4. Bedrooms (BHK) */}
              {showBhk && (
                <div>
                  <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                    Bedrooms (BHK)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBhk(undefined)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        bhk === undefined
                          ? 'border-[#D7191F] bg-[#D7191F] text-white'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      Any
                    </button>
                    {BHK_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setBhk(bhk === opt.id ? undefined : opt.id)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                          bhk === opt.id
                            ? 'border-[#D7191F] bg-[#D7191F] text-white'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. PG Options */}
              {isPG && (
                <div className="space-y-4">
                  <div>
                    <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                      Available For
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {PG_GENDER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPgGender(pgGender === opt.id ? undefined : opt.id)}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                            pgGender === opt.id
                              ? 'border-[#D7191F] bg-[#D7191F] text-white'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                      Room Type
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {PG_ROOM_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPgRoomType(pgRoomType === opt.id ? undefined : opt.id)}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                            pgRoomType === opt.id
                              ? 'border-[#D7191F] bg-[#D7191F] text-white'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                      Food
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {PG_FOOD_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setPgFoodOption(pgFoodOption === opt.id ? undefined : opt.id)
                          }
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                            pgFoodOption === opt.id
                              ? 'border-[#D7191F] bg-[#D7191F] text-white'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 6. Listed By */}
              <div>
                <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                  Listed By
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {LISTED_BY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSourceType(sourceType === opt.id ? undefined : opt.id)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        sourceType === opt.id
                          ? 'border-[#D7191F] bg-[#D7191F] text-white'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 7. Sale Type */}
              {isBuy && (
                <div>
                  <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                    Sale Type
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {SALE_TYPE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setTransactionType(transactionType === opt.id ? undefined : opt.id)
                        }
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                          transactionType === opt.id
                            ? 'border-[#D7191F] bg-[#D7191F] text-white'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 8. Furnishing */}
              {isRent && (
                <div>
                  <p className="text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-2">
                    Furnishing
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {FURNISHING_OPTIONS.map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFurnishedType(furnishedType === f ? undefined : f)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                          furnishedType === f
                            ? 'border-[#D7191F] bg-[#D7191F] text-white'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 9. City & Featured */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                    City
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Alwar"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#D7191F]"
                  />
                </div>
                <label className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 cursor-pointer self-end min-h-[42px]">
                  <span className="text-xs font-bold text-slate-800">Featured Only</span>
                  <input
                    type="checkbox"
                    checked={featuredOnly}
                    onChange={(e) => setFeaturedOnly(e.target.checked)}
                    className="w-4 h-4 accent-[#D7191F]"
                  />
                </label>
              </div>
            </div>

            {/* Sticky Sheet Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[46px] px-5 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setShowFilterSheet(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#D7191F] hover:bg-[#b8141a] text-white text-sm font-extrabold cursor-pointer transition"
              >
                Show {total} {total === 1 ? 'property' : 'properties'}
              </button>
            </div>
          </div>
        </div>
      )}

      <PropertyMapViewModal
        isOpen={showMapView}
        onClose={() => {
          setShowMapView(false);
          if (typeof window !== 'undefined' && window.location.search.includes('view=map')) {
            const url = new URL(window.location.href);
            url.searchParams.delete('view');
            window.history.replaceState({}, '', url.toString());
          }
        }}
        properties={items}
        initialPropertyType={propertyType}
      />
    </div>
  );
};
