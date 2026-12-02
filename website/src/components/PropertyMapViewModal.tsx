'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Building2,
  Compass,
  Eye,
  EyeOff,
  Home,
  Layers,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Store,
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
  const mapRef = useRef<maplibregl.Map | null>(null);

  const [hidePanels, setHidePanels] = useState(false);
  const [is3D, setIs3D] = useState(true);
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

  const geoJsonData = useMemo(() => {
    return {
      type: 'FeatureCollection' as const,
      features: filteredProperties.map((p) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: getPropertyCoords(p),
        },
        properties: {
          property_id: p.property_id,
          title: p.title,
          priceLabel: formatPriceINR(p.expected_price),
          selected: selectedProperty?.property_id === p.property_id ? 1 : 0,
        },
      })),
    };
  }, [filteredProperties, selectedProperty]);

  // Initialize MapLibre GL once modal opens
  useEffect(() => {
    if (!isOpen || !mapContainerRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
      center: ALWAR_CENTER,
      zoom: 12.1,
      pitch: is3D ? 50 : 0,
      bearing: is3D ? -14 : 0,
      attributionControl: false,
    });

    map.on('load', () => {
      map.addSource('properties', {
        type: 'geojson',
        data: geoJsonData as any,
      });

      map.addLayer({
        id: 'property-halos',
        type: 'circle',
        source: 'properties',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], 1], 24, 16],
          'circle-color': '#d4af37',
          'circle-opacity': ['case', ['==', ['get', 'selected'], 1], 0.35, 0.16],
          'circle-stroke-width': 1,
          'circle-stroke-color': '#f5d78e',
          'circle-stroke-opacity': 0.4,
        },
      });

      map.addLayer({
        id: 'property-pins',
        type: 'circle',
        source: 'properties',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], 1], 9, 6],
          'circle-color': ['case', ['==', ['get', 'selected'], 1], '#fff3c4', '#e8c474'],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0b0d12',
        },
      });

      map.addLayer({
        id: 'property-labels',
        type: 'symbol',
        source: 'properties',
        layout: {
          'text-field': ['get', 'priceLabel'],
          'text-size': 11,
          'text-offset': [0, 1.4],
          'text-anchor': 'top',
        },
        paint: {
          'text-color': '#f3d999',
          'text-halo-color': '#0b0d12',
          'text-halo-width': 1.5,
        },
      });

      map.on('click', 'property-pins', (e: maplibregl.MapLayerMouseEvent) => {
        const pid = e.features?.[0]?.properties?.property_id;
        const found = filteredProperties.find((item) => item.property_id === Number(pid));
        if (found) {
          setSelectedProperty(found);
          map.flyTo({ center: getPropertyCoords(found), zoom: 14.2, speed: 0.9 });
        }
      });

      map.on('mouseenter', 'property-pins', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'property-pins', () => {
        map.getCanvas().style.cursor = '';
      });
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [isOpen]);

  // Sync GeoJSON data on filter/selection updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const src = map.getSource('properties') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(geoJsonData as any);
    }
  }, [geoJsonData]);

  // Sync 2D/3D pitch
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: is3D ? 50 : 0, bearing: is3D ? -14 : 0, duration: 500 });
  }, [is3D]);

  if (!isOpen) return null;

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

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0d12] text-slate-100 overflow-hidden">
      {/* Full-screen MapLibre Canvas */}
      <div ref={mapContainerRef} className="absolute inset-0 h-full w-full" />

      {/* Top Center Floating Pill Bar */}
      <div className="pointer-events-none absolute top-4 left-0 right-0 z-20 flex justify-center px-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-full border border-amber-200/15 bg-[#101218]/90 px-2.5 py-1.5 backdrop-blur-xl shadow-2xl">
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

      {/* Left Floating Filter Panel */}
      {!hidePanels && (
        <aside className="absolute top-16 bottom-4 left-4 z-20 hidden w-[320px] flex-col overflow-y-auto rounded-2xl border border-amber-200/15 bg-[#101218]/90 p-5 backdrop-blur-xl shadow-2xl md:flex">
          <div className="mb-4">
            <p className="text-[10px] font-bold tracking-[0.2em] text-amber-300/80 uppercase">
              ALWARMAP • ALWAR
            </p>
            <h2 className="mt-1 text-2xl font-serif font-semibold tracking-tight text-white">
              Find the home that fits.
            </h2>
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
        </aside>
      )}

      {/* Right Floating Property Log Panel */}
      {!hidePanels && (
        <aside className="absolute top-16 bottom-4 right-4 z-20 hidden w-[310px] flex-col rounded-2xl border border-amber-200/15 bg-[#101218]/90 backdrop-blur-xl shadow-2xl lg:flex">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <span className="text-[11px] font-bold tracking-widest text-slate-400 uppercase">
              MATCHING PROPERTIES
            </span>
            <span className="text-xs font-semibold text-amber-200">
              {filteredProperties.length} found
            </span>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
            {filteredProperties.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center text-xs text-slate-400">
                No properties match your map filters. Try resetting filters.
              </div>
            ) : (
              filteredProperties.map((prop) => {
                const isSelected = selectedProperty?.property_id === prop.property_id;
                return (
                  <button
                    key={prop.property_id}
                    type="button"
                    onClick={() => handleFocusProperty(prop)}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-amber-300/70 bg-amber-300/15'
                        : 'border-white/10 bg-white/5 hover:border-amber-200/30 hover:bg-white/10'
                    }`}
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
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Selected Property Floating Card */}
      {selectedProperty && (
        <div className="absolute bottom-5 left-1/2 z-30 w-[92%] max-w-md -translate-x-1/2 rounded-2xl border border-amber-300/30 bg-[#101218]/95 p-3.5 backdrop-blur-xl shadow-2xl">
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
        className={`absolute bottom-5 z-20 flex flex-col gap-1.5 rounded-xl border border-white/10 bg-[#101218]/90 p-1.5 backdrop-blur-xl shadow-xl transition-all ${
          hidePanels ? 'right-4' : 'right-4 lg:right-[334px]'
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
    </div>
  );
}
