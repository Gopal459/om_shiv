'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type * as MapLibreGL from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Building2,
  Compass,
  Eye,
  EyeOff,
  Home,
  Layers,
  List,
  MapPin,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Store,
  Sun,
  Trees,
  X,
} from 'lucide-react';
import type { PublicProperty } from '@/types/website';

interface PropertyMapViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  properties: PublicProperty[];
  initialPropertyType?: number;
}

const ALWAR_CENTER: [number, number] = [76.6346, 27.553];

const LOCALITY_COORDS: Record<string, [number, number]> = {
  'tijara road': [76.665, 27.585],
  tijara: [76.665, 27.585],
  tapukara: [76.835, 28.11],
  bhiwadi: [76.845, 28.21],
  neemrana: [76.385, 27.988],
  riico: [76.68, 27.54],
  'matsya industrial area': [76.69, 27.53],
  mia: [76.69, 27.53],
  'scheme no. 3': [76.625, 27.558],
  'scheme 3': [76.625, 27.558],
  'scheme no. 2': [76.622, 27.552],
  'scheme no. 10': [76.618, 27.565],
  'alwar bypass': [76.652, 27.572],
  mannaka: [76.648, 27.595],
  bhagwanpura: [76.61, 27.542],
  behror: [76.28, 27.89],
  jaipur: [75.7873, 26.9124],
  alwar: [76.6346, 27.553],
};

function getPropertyCoords(prop: PublicProperty): [number, number] {
  const haystack = `${prop.location || ''} ${prop.sublocality_address || ''} ${prop.nearby_area || ''} ${prop.project_name || ''}`.toLowerCase();
  let base: [number, number] = ALWAR_CENTER;
  for (const [key, coords] of Object.entries(LOCALITY_COORDS)) {
    if (haystack.includes(key)) {
      base = coords;
      break;
    }
  }
  // Deterministic micro-offset by property_id so nearby pins spread visibly
  const seed = prop.property_id || 1;
  const angle = ((seed * 137.5) % 360) * (Math.PI / 180);
  const radius = 0.004 + ((seed % 7) * 0.0018);
  return [
    Number((base[0] + Math.cos(angle) * radius).toFixed(5)),
    Number((base[1] + Math.sin(angle) * radius).toFixed(5)),
  ];
}

function formatPriceINR(amount?: number | null): string {
  if (!amount || amount <= 0) return 'Price on Request';
  if (amount >= 10_000_000) {
    return `₹${(amount / 10_000_000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  }
  if (amount >= 100_000) {
    return `₹${(amount / 100_000).toFixed(2).replace(/\.?0+$/, '')} L`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

const TYPE_CARDS = [
  { id: 'apartment', label: 'Apartments', icon: Building2, subcat: 1, looking: 1 },
  { id: 'villa', label: 'Villas', icon: Home, subcat: 2, looking: 1 },
  { id: 'plot', label: 'Plots', icon: Trees, subcat: 3, looking: 1 },
  { id: 'commercial', label: 'Commercial', icon: Store, subcat: undefined, looking: 2 },
];

const AMENITY_FILTERS = [
  { id: 'parking', label: 'Parking' },
  { id: 'lift', label: 'Lift' },
  { id: 'park', label: 'Park' },
  { id: 'security', label: 'Security' },
  { id: 'furnished', label: 'Furnished' },
  { id: 'gated', label: 'Gated' },
];

export function PropertyMapViewModal({
  isOpen,
  onClose,
  properties,
  initialPropertyType,
}: PropertyMapViewModalProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreGL.Map | null>(null);
  const mapModuleRef = useRef<typeof MapLibreGL | null>(null);
  const markersRef = useRef<MapLibreGL.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);

  const [hidePanels, setHidePanels] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<'filters' | 'list' | null>(null);
  const [is3D, setIs3D] = useState(true);
  const [isDark, setIsDark] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [listingType, setListingType] = useState<number | undefined>(initialPropertyType);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [selectedBhk, setSelectedBhk] = useState<number | null>(null);
  const [maxBudget, setMaxBudget] = useState<number>(50_000_000);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [selectedProperty, setSelectedProperty] = useState<PublicProperty | null>(null);

  useEffect(() => {
    setListingType(initialPropertyType);
  }, [initialPropertyType]);

  const filteredProperties = useMemo(() => {
    return properties.filter((p) => {
      if (listingType && p.property_type !== listingType) return false;
      if (selectedType) {
        const card = TYPE_CARDS.find((c) => c.id === selectedType);
        if (card) {
          if (card.looking && p.looking_type !== card.looking) return false;
          if (card.subcat && p.looking_subcat_type !== card.subcat) return false;
        }
      }
      if (selectedBhk !== null) {
        if (selectedBhk >= 5) {
          if ((p.noof_bhk || 0) < 5) return false;
        } else if (p.noof_bhk !== selectedBhk) {
          return false;
        }
      }
      if (maxBudget < 50_000_000 && (p.expected_price || 0) > maxBudget) return false;
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hay = `${p.title} ${p.location || ''} ${p.sublocality_address || ''} ${p.project_name || ''} ${p.propertyid_no || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      for (const am of selectedAmenities) {
        if (am === 'parking' && !p.feature_ownparking) return false;
        if (am === 'lift' && !p.feature_lift) return false;
        if (am === 'park' && !p.feature_park) return false;
        if (am === 'security' && !p.feature_security) return false;
        if (am === 'furnished' && !p.feature_furnished) return false;
        if (am === 'gated' && !p.feature_gatedcomm) return false;
      }
      return true;
    });
  }, [properties, listingType, selectedType, selectedBhk, maxBudget, searchText, selectedAmenities]);

  // Initialize MapLibre GL client-only once modal opens
  useEffect(() => {
    if (!isOpen || !mapContainerRef.current) return;
    let cancelled = false;
    let resizeTimer: number | undefined;

    (async () => {
      const mod = await import('maplibre-gl');
      if (cancelled || !mapContainerRef.current) return;
      const maplibregl = ((mod as any).default || mod) as typeof MapLibreGL;
      mapModuleRef.current = maplibregl;

      const darkRasterStyle: MapLibreGL.StyleSpecification = {
        version: 8,
        sources: {
          'osm-tiles': {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
          },
        },
        layers: [
          {
            id: 'osm-dark-layer',
            type: 'raster',
            source: 'osm-tiles',
            minzoom: 0,
            maxzoom: 19,
          },
        ],
      };

      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: darkRasterStyle,
        center: ALWAR_CENTER,
        zoom: 12.1,
        pitch: is3D ? 50 : 0,
        bearing: is3D ? -14 : 0,
        attributionControl: false,
      });

      map.on('load', () => {
        map.resize();
        setMapReady(true);
      });
      resizeTimer = window.setTimeout(() => {
        map.resize();
        setMapReady(true);
      }, 220);

      mapRef.current = map;
    })();

    return () => {
      cancelled = true;
      setMapReady(false);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [isOpen]);

  // Render glowing gold HTML markers on the map
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = mapModuleRef.current;
    if (!map || !maplibregl || !isOpen || !mapReady) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    filteredProperties.forEach((prop) => {
      const coords = getPropertyCoords(prop);
      const isSelected = selectedProperty?.property_id === prop.property_id;

      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'group relative flex flex-col items-center cursor-pointer focus:outline-none';
      const fillTop = isSelected ? '#fff6d6' : '#f3d388';
      const fillLeft = isSelected ? '#e8c474' : '#d4aa4f';
      const fillRight = isSelected ? '#b98b2c' : '#9c7322';
      el.innerHTML = `
        <span style="
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          width: ${isSelected ? '48px' : '40px'};
          height: ${isSelected ? '48px' : '40px'};
          border-radius: 9999px;
          background: radial-gradient(circle, rgba(212, 175, 55, ${isSelected ? '0.45' : '0.26'}) 0%, rgba(212, 175, 55, 0) 72%);
          transition: transform 0.2s ease;
        ">
          <svg width="${isSelected ? '34' : '28'}" height="${isSelected ? '34' : '28'}" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 8px rgba(0,0,0,0.75));">
            <!-- Back shorter tower -->
            <polygon points="10,12 16,9 22,12 16,15" fill="${fillTop}" />
            <polygon points="10,12 16,15 16,27 10,24" fill="${fillLeft}" />
            <polygon points="16,15 22,12 22,24 16,27" fill="${fillRight}" />
            <!-- Front taller main tower -->
            <polygon points="16,7 24,11 16,15 8,11" fill="${fillTop}" />
            <polygon points="8,11 16,15 16,30 8,26" fill="${fillLeft}" />
            <polygon points="16,15 24,11 24,26 16,30" fill="${fillRight}" />
            <!-- Side accent block -->
            <polygon points="22,16 28,19 22,22 16,19" fill="${fillTop}" />
            <polygon points="16,19 22,22 22,30 16,27" fill="${fillLeft}" />
            <polygon points="22,22 28,19 28,27 22,30" fill="${fillRight}" />
          </svg>
        </span>
        <span style="
          margin-top: -2px;
          padding: 2px 7px;
          border-radius: 9999px;
          background: rgba(11, 13, 18, 0.92);
          border: 1px solid rgba(232, 196, 116, ${isSelected ? '0.85' : '0.4'});
          color: ${isSelected ? '#fff3c4' : '#f3d999'};
          font-size: 10px;
          font-weight: 700;
          white-space: nowrap;
          box-shadow: 0 2px 8px rgba(0,0,0,0.6);
        ">${formatPriceINR(prop.expected_price)}</span>
      `;

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setSelectedProperty(prop);
        map.flyTo({ center: coords, zoom: 14.2, speed: 0.9 });
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(coords)
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [isOpen, mapReady, filteredProperties, selectedProperty]);

  // Sync 2D/3D pitch
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: is3D ? 50 : 0, bearing: is3D ? -14 : 0, duration: 500 });
  }, [is3D]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleResetFilters = () => {
    setSearchText('');
    setListingType(undefined);
    setSelectedType(null);
    setSelectedBhk(null);
    setMaxBudget(50_000_000);
    setSelectedAmenities([]);
    setSelectedProperty(null);
    mapRef.current?.flyTo({ center: ALWAR_CENTER, zoom: 12.1, pitch: is3D ? 50 : 0 });
  };

  const handleFocusProperty = (prop: PublicProperty) => {
    setSelectedProperty(prop);
    mapRef.current?.flyTo({ center: getPropertyCoords(prop), zoom: 14.3, speed: 0.9 });
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[9999] overflow-hidden transition-colors ${
        isDark ? 'bg-[#0b0d12] text-slate-100' : 'Propira-light bg-slate-100 text-slate-900'
      }`}
    >
      {/* Dark-mode styling for OSM canvas & Light-mode panel theme overrides */}
      <style jsx global>{`
        .Propira-dark-canvas .maplibregl-canvas {
          filter: invert(93%) hue-rotate(180deg) brightness(86%) contrast(96%) saturate(55%);
        }
        .Propira-light aside,
        .Propira-light .Propira-panel {
          background-color: rgba(255, 255, 255, 0.94) !important;
          border-color: rgba(226, 232, 240, 0.95) !important;
          color: #0f172a !important;
        }
        .Propira-light aside h2,
        .Propira-light aside h3,
        .Propira-light aside .text-white,
        .Propira-light .Propira-panel .text-white {
          color: #0f172a !important;
        }
        .Propira-light aside .text-slate-300,
        .Propira-light aside .text-slate-400,
        .Propira-light .Propira-panel .text-slate-300,
        .Propira-light .Propira-panel .text-slate-400 {
          color: #475569 !important;
        }
        .Propira-light aside .text-amber-200,
        .Propira-light aside .text-amber-300,
        .Propira-light aside .text-amber-300\\/80,
        .Propira-light .Propira-panel .text-amber-200,
        .Propira-light .Propira-panel .text-amber-300 {
          color: #b45309 !important;
        }
        .Propira-light aside .bg-white\\/5,
        .Propira-light aside input {
          background-color: #f8fafc !important;
          border-color: #e2e8f0 !important;
          color: #0f172a !important;
        }
      `}</style>
      {/* Full-screen MapLibre Canvas */}
      <div
        ref={mapContainerRef}
        className={`absolute inset-0 h-full w-full ${isDark ? 'Propira-dark-canvas' : ''}`}
      />

      {/* Top Center Floating Pill Bar */}
      <div className="pointer-events-none absolute top-4 left-0 right-0 z-20 flex justify-center px-4">
        <div className="Propira-panel pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-full border border-amber-200/15 bg-[#101218]/90 px-2.5 py-1.5 backdrop-blur-xl shadow-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-200">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            {filteredProperties.length} Live Pins
          </span>
          <button
            type="button"
            onClick={() => setIs3D((v) => !v)}
            className="rounded-full px-3 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            {is3D ? '3D View' : '2D View'}
          </button>
          <button
            type="button"
            onClick={() => setIsDark((v) => !v)}
            title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            {isDark ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-[#D7191F]" />}
            {isDark ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => setHidePanels((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            {hidePanels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {hidePanels ? 'Show panels' : 'Hide panels'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-3.5 py-1 text-xs font-bold text-slate-950 hover:bg-amber-200 transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Exit Map
          </button>
        </div>
      </div>

      {/* Mobile Drawer Backdrop */}
      {mobileDrawer && (
        <div
          onClick={() => setMobileDrawer(null)}
          className="lg:hidden fixed inset-0 z-30 bg-slate-950/55 backdrop-blur-[1px]"
          aria-hidden="true"
        />
      )}

      {/* Left Floating Filter Panel (Desktop sidebar + Mobile Left Slide-over Modal) */}
      {(!hidePanels || mobileDrawer === 'filters') && (
        <aside
          className={`flex-col overflow-y-auto rounded-2xl border border-amber-200/15 bg-[#101218]/95 md:bg-[#101218]/90 p-5 backdrop-blur-xl shadow-2xl ${
            mobileDrawer === 'filters'
              ? 'fixed inset-y-3 left-3 z-40 flex w-[calc(100vw-2.5rem)] max-w-[330px] md:absolute md:top-16 md:bottom-4 md:left-4 md:z-20 md:w-[320px]'
              : 'hidden md:flex md:absolute md:top-16 md:bottom-4 md:left-4 md:z-20 md:w-[320px]'
          }`}
        >
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold tracking-[0.2em] text-amber-300/80 uppercase">
                Propira • ALWAR
              </p>
              <h2 className="mt-1 text-2xl font-serif font-semibold tracking-tight text-white">
                Find the home that fits.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setMobileDrawer(null)}
              aria-label="Close filters"
              className="md:hidden rounded-lg border border-white/15 bg-white/10 p-1.5 text-slate-200 hover:bg-white/20 cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search input */}
          <div className="relative mb-3.5">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search a society, locality or project..."
              className="w-full rounded-xl border border-white/10 bg-white/5 py-2 pr-3 pl-9 text-xs text-white placeholder:text-slate-400 focus:border-amber-300/60 focus:outline-none"
            />
          </div>

          {/* Buy / Rent / PG toggle */}
          <div className="mb-4 flex items-center gap-1.5">
            {[
              { id: undefined, label: 'All' },
              { id: 2, label: 'Buy' },
              { id: 1, label: 'Rent' },
              { id: 3, label: 'PG' },
            ].map((tab) => {
              const active = listingType === tab.id;
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => setListingType(tab.id)}
                  className={`flex-1 rounded-full py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TYPE 4-card grid */}
          <div className="mb-4">
            <p className="mb-2 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              TYPE
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {TYPE_CARDS.map((card) => {
                const Icon = card.icon;
                const active = selectedType === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setSelectedType(active ? null : card.id)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2 text-[10px] font-medium transition cursor-pointer ${
                      active
                        ? 'border-amber-300/70 bg-amber-300/15 text-amber-200'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{card.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* BHK pills */}
          <div className="mb-4">
            <p className="mb-2 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              BHK
            </p>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5].map((b) => {
                const active = selectedBhk === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setSelectedBhk(active ? null : b)}
                    className={`flex-1 rounded-full border py-1.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'border-amber-300 bg-amber-300/20 text-amber-200'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {b === 5 ? '5+' : b}
                  </button>
                );
              })}
            </div>
          </div>

          {/* BUDGET slider */}
          <div className="mb-4">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                BUDGET
              </span>
              <span className="text-xs font-semibold text-amber-200">
                {maxBudget >= 50_000_000 ? 'Any' : `Up to ${formatPriceINR(maxBudget)}`}
              </span>
            </div>
            <input
              type="range"
              min={500_000}
              max={50_000_000}
              step={500_000}
              value={maxBudget}
              onChange={(e) => setMaxBudget(Number(e.target.value))}
              className="w-full accent-amber-300 cursor-pointer"
            />
          </div>

          {/* AMENITIES */}
          <div>
            <p className="mb-2 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              AMENITIES
            </p>
            <div className="flex flex-wrap gap-1.5">
              {AMENITY_FILTERS.map((am) => {
                const active = selectedAmenities.includes(am.id);
                return (
                  <button
                    key={am.id}
                    type="button"
                    onClick={() =>
                      setSelectedAmenities((prev) =>
                        active ? prev.filter((x) => x !== am.id) : [...prev, am.id]
                      )
                    }
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? 'border-amber-300/70 bg-amber-300/20 text-amber-200'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {am.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile Apply / Show Matching button inside Left Filter Modal */}
          <div className="mt-5 pt-3 border-t border-white/10 md:hidden">
            <button
              type="button"
              onClick={() => setMobileDrawer(null)}
              className="w-full rounded-xl bg-amber-300 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-200 transition cursor-pointer"
            >
              Show {filteredProperties.length} Matching {filteredProperties.length === 1 ? 'Property' : 'Properties'}
            </button>
          </div>
        </aside>
      )}

      {/* Right Floating Property Log / Rich Detail Drawer (Desktop sidebar + Mobile Right Slide-over Modal) */}
      {(!hidePanels || mobileDrawer === 'list') && (
        <aside
          className={`flex-col overflow-hidden rounded-2xl border border-amber-200/15 bg-[#101218]/95 lg:bg-[#101218]/92 backdrop-blur-xl shadow-2xl ${
            mobileDrawer === 'list'
              ? 'fixed inset-y-3 right-3 z-40 flex w-[calc(100vw-2.5rem)] max-w-[340px] lg:absolute lg:top-16 lg:bottom-4 lg:right-4 lg:z-20 lg:w-[340px]'
              : 'hidden lg:flex lg:absolute lg:top-16 lg:bottom-4 lg:right-4 lg:z-20 lg:w-[340px]'
          }`}
        >
          {selectedProperty ? (
            (() => {
              const rawImages = (selectedProperty.images || '')
                .split(',')
                .map((s) => s.trim())
                .filter((s) => s.startsWith('http'));
              const photos = rawImages.length > 0
                ? rawImages
                : selectedProperty.imageUrl
                  ? [selectedProperty.imageUrl]
                  : [];
              const activeAmenities: string[] = [];
              if (selectedProperty.feature_ownparking) activeAmenities.push('Parking');
              if (selectedProperty.feature_lift) activeAmenities.push('Lift');
              if (selectedProperty.feature_park) activeAmenities.push('Park');
              if (selectedProperty.feature_security) activeAmenities.push('24x7 Security');
              if (selectedProperty.feature_gatedcomm) activeAmenities.push('Gated');
              if (selectedProperty.feature_furnished) activeAmenities.push(selectedProperty.furnished_type || 'Furnished');

              return (
                <div className="flex h-full flex-col">
                  {/* Top Bar */}
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                    <span className="rounded-full border border-amber-300/40 bg-amber-300/10 px-2.5 py-0.5 text-[10px] font-bold tracking-widest text-amber-200 uppercase">
                      MATCHES YOUR SEARCH
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedProperty(null)}
                      aria-label="Back to matching properties"
                      className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Scrollable Detail Content */}
                  <div className="flex-1 space-y-4 overflow-y-auto p-4">
                    {/* Horizontal Photo Strip */}
                    {photos.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {photos.map((src, i) => (
                          <img
                            key={`${src}-${i}`}
                            src={src}
                            alt={`${selectedProperty.title} ${i + 1}`}
                            className="h-24 w-36 shrink-0 rounded-xl border border-white/10 object-cover"
                          />
                        ))}
                      </div>
                    )}

                    {/* Title & Locality */}
                    <div>
                      <h3 className="text-lg font-serif font-semibold leading-snug text-white">
                        {selectedProperty.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-400">
                        {selectedProperty.project_name ? `${selectedProperty.project_name} • ` : ''}
                        {selectedProperty.location || 'Alwar'}
                        {selectedProperty.sublocality_address ? ` • ${selectedProperty.sublocality_address}` : ''}
                      </p>
                      <p className="mt-2 text-xs text-slate-300">
                        {selectedProperty.noof_bhk ? `${selectedProperty.noof_bhk} BHK` : selectedProperty.badge || 'Property'}
                        {selectedProperty.area ? ` • ${selectedProperty.area} ${selectedProperty.area_unit_label || ''}` : ''}
                        {selectedProperty.baathroom ? ` • ${selectedProperty.baathroom} Bath` : ''}
                      </p>
                    </div>

                    {/* Price & Highlights Box */}
                    <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3.5">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <span className="text-xl font-bold text-amber-300">
                            {formatPriceINR(selectedProperty.expected_price)}
                          </span>
                          {selectedProperty.priceSuffix && (
                            <span className="ml-1 text-xs text-slate-400">{selectedProperty.priceSuffix}</span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-300">
                          {selectedProperty.badge || (selectedProperty.verified_status === 1 ? 'Verified' : 'Listed')}
                        </span>
                      </div>

                      {activeAmenities.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {activeAmenities.map((am) => (
                            <span
                              key={am}
                              className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-medium text-slate-200"
                            >
                              {am}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Short Description */}
                    {selectedProperty.description && (
                      <p className="line-clamp-3 text-xs leading-relaxed text-slate-300">
                        {selectedProperty.description}
                      </p>
                    )}
                  </div>

                  {/* Sticky Bottom CTA */}
                  <div className="border-t border-white/10 p-3.5">
                    <Link
                      href={`/properties/${selectedProperty.slug || selectedProperty.property_id}`}
                      className="flex w-full items-center justify-center rounded-xl bg-amber-300 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-200"
                    >
                      View Full Property Details →
                    </Link>
                  </div>
                </div>
              );
            })()
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <span className="text-[11px] font-bold tracking-widest text-slate-400 uppercase">
                  MATCHING PROPERTIES
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-amber-200">
                    {filteredProperties.length} found
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileDrawer(null)}
                    aria-label="Close matching properties"
                    className="lg:hidden rounded-lg border border-white/15 bg-white/10 p-1 text-slate-200 hover:bg-white/20 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                {filteredProperties.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center text-xs text-slate-400">
                    No properties match your map filters. Try resetting filters.
                  </div>
                ) : (
                  filteredProperties.map((prop) => (
                    <button
                      key={prop.property_id}
                      type="button"
                      onClick={() => {
                        handleFocusProperty(prop);
                        setMobileDrawer(null);
                      }}
                      className="w-full rounded-xl border border-white/10 bg-white/5 p-3 text-left transition hover:border-amber-200/30 hover:bg-white/10 cursor-pointer"
                    >
                      <div className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-amber-200">
                            {prop.location || prop.project_name || 'Alwar'}
                            <span className="text-slate-400 font-normal"> • </span>
                            <span className="text-white">{prop.title}</span>
                          </p>
                          <p className="mt-1 text-[11px] text-slate-300">
                            {prop.noof_bhk ? `${prop.noof_bhk} BHK` : prop.badge || 'Property'}
                            {prop.area ? ` • ${prop.area} ${prop.area_unit_label || ''}` : ''}
                            {' • '}
                            <span className="font-semibold text-amber-300">
                              {formatPriceINR(prop.expected_price)}
                            </span>
                          </p>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </>
          )}
        </aside>
      )}

      {/* Mobile/Tablet Bottom Action Bar: Left Filters Modal & Right Matching List Modal */}
      {!selectedProperty && !mobileDrawer && (
        <div className="lg:hidden absolute bottom-5 left-1/2 z-30 -translate-x-1/2 flex items-center gap-2 rounded-full border border-amber-200/25 bg-[#101218]/92 px-2.5 py-2 backdrop-blur-xl shadow-2xl">
          <button
            type="button"
            onClick={() => setMobileDrawer('filters')}
            className="md:hidden inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-4 py-2 text-xs font-bold text-white transition cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
            <span>Filters</span>
            {(searchText.trim() || listingType !== undefined || selectedType || selectedBhk || maxBudget < 50_000_000 || selectedAmenities.length > 0) && (
              <span className="h-2 w-2 rounded-full bg-amber-300" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileDrawer('list')}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 hover:bg-amber-200 px-4 py-2 text-xs font-bold text-slate-950 transition cursor-pointer whitespace-nowrap"
          >
            <List className="h-3.5 w-3.5" />
            <span>Matching ({filteredProperties.length})</span>
          </button>
        </div>
      )}

      {/* Mobile Selected Property Floating Card */}
      {selectedProperty && (
        <div className="lg:hidden absolute bottom-5 left-1/2 z-30 w-[92%] max-w-md -translate-x-1/2 rounded-2xl border border-amber-300/30 bg-[#101218]/95 p-3.5 backdrop-blur-xl shadow-2xl">
          <div className="flex items-center gap-3.5">
            {selectedProperty.imageUrl && (
              <img
                src={selectedProperty.imageUrl}
                alt={selectedProperty.title}
                className="h-16 w-20 shrink-0 rounded-xl object-cover border border-white/10"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-300">
                  {formatPriceINR(selectedProperty.expected_price)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedProperty(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <h4 className="truncate text-sm font-semibold text-white">
                {selectedProperty.title}
              </h4>
              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-400">
                <MapPin className="h-3 w-3 text-amber-300 shrink-0" />
                {selectedProperty.location || 'Alwar'}
              </p>
              <Link
                href={`/properties/${selectedProperty.slug || selectedProperty.property_id}`}
                className="mt-1.5 inline-block text-xs font-semibold text-amber-300 hover:text-amber-200 underline"
              >
                View Full Details →
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Right Map Controls */}
      <div
        className={`Propira-panel absolute bottom-5 z-20 flex flex-col gap-1.5 rounded-xl border border-white/10 bg-[#101218]/90 p-1.5 backdrop-blur-xl shadow-xl transition-all ${
          hidePanels ? 'right-4' : 'right-4 lg:right-[364px]'
        }`}
      >
        <button
          type="button"
          title="Center on Alwar"
          onClick={() =>
            mapRef.current?.flyTo({ center: ALWAR_CENTER, zoom: 12.1, pitch: is3D ? 50 : 0 })
          }
          className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <Compass className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Toggle 2D / 3D"
          onClick={() => setIs3D((v) => !v)}
          className="rounded-lg px-1.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-white/10 cursor-pointer"
        >
          {is3D ? '2D' : '3D'}
        </button>
        <button
          type="button"
          title="Zoom in"
          onClick={() => mapRef.current?.zoomIn()}
          className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Zoom out"
          onClick={() => mapRef.current?.zoomOut()}
          className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <Minus className="h-4 w-4" />
        </button>
      </div>
    </div>,
    document.body
  );
}
