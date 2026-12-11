'use client';

import React, { useState } from 'react';
import {
  Building2,
  Bus,
  Check,
  Compass,
  CreditCard,
  Dumbbell,
  Film,
  Fuel,
  Hospital,
  Landmark,
  MapPin,
  Pill,
  ShoppingBag,
  ShoppingCart,
  Trees,
  Utensils,
} from 'lucide-react';

const NEIGHBOURHOOD_CATEGORIES = [
  { key: 'Bus Station', label: 'Bus Station', query: 'bus station', icon: Bus },
  { key: 'Petrol Pump', label: 'Petrol Station', query: 'petrol pump', icon: Fuel },
  { key: 'Bank', label: 'Bank', query: 'bank', icon: Landmark },
  { key: 'School', label: 'School', query: 'school', icon: Building2 },
  { key: 'Shopping Mall', label: 'Shopping Mall', query: 'shopping mall', icon: ShoppingBag },
  { key: 'Hospital', label: 'Hospital', query: 'hospital', icon: Hospital },
  { key: 'ATM', label: 'ATM', query: 'ATM', icon: CreditCard },
  { key: 'Grocery', label: 'Grocery', query: 'grocery store', icon: ShoppingCart },
  { key: 'Pharmacy', label: 'Pharmacy', query: 'pharmacy', icon: Pill },
  { key: 'Restaurant', label: 'Restaurant', query: 'restaurant', icon: Utensils },
  { key: 'Park', label: 'Park', query: 'park', icon: Trees },
  { key: 'Fitness', label: 'Fitness', query: 'gym fitness', icon: Dumbbell },
  { key: 'Movie Theater', label: 'Movie Theater', query: 'cinema movie theater', icon: Film },
];

export const ProjectNeighbourhoodMap: React.FC<{
  projectName: string;
  locality: string;
  lat?: string;
  lng?: string;
}> = ({ projectName, locality, lat, lng }) => {
  const [mapType, setMapType] = useState<'m' | 'k'>('m'); // m = Map, k = Satellite
  const [activeCategory, setActiveCategory] = useState<string | null>('School');

  const activeItem = NEIGHBOURHOOD_CATEGORIES.find((c) => c.key === activeCategory);
  const placeAddress = `${locality}, Rajasthan, India`;

  const searchQuery = activeItem
    ? `${activeItem.query} near ${placeAddress}`
    : `${projectName}, ${placeAddress}`;

  const llParam = lat && lng ? `&ll=${encodeURIComponent(`${lat},${lng}`)}` : '';
  const mapSrc = `https://maps.google.com/maps?q=${encodeURIComponent(searchQuery)}${llParam}&t=${mapType}&z=14&output=embed`;

  return (
    <div id="locality" className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-6 space-y-4 shadow-sm scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-start sm:items-center gap-2 leading-snug">
            <Compass className="w-5 h-5 text-[#E11D2E] shrink-0 mt-0.5 sm:mt-0" />
            <span>Explore Neighbourhood - Map View</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeItem
              ? `Showing nearby ${activeItem.label} around ${locality}`
              : `Showing ${projectName} (${locality})`}
          </p>
        </div>
        {activeItem && (
          <button
            type="button"
            onClick={() => setActiveCategory(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#CE0000]/10 text-xs font-bold text-[#CE0000] hover:bg-[#CE0000]/15 cursor-pointer max-w-full"
          >
            <MapPin className="w-3.5 h-3.5 text-[#E11D2E] shrink-0" />
            <span className="truncate">Show Project Pin ({projectName})</span>
          </button>
        )}
      </div>

      {/* Map Container with Map / Satellite Toggle */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 h-72 sm:h-80 bg-slate-100">
        <div className="absolute top-3 left-3 z-10 inline-flex rounded-lg bg-white shadow-md border border-slate-200 overflow-hidden text-xs font-bold">
          <button
            type="button"
            onClick={() => setMapType('m')}
            className={`px-3 py-1.5 cursor-pointer transition-colors ${
              mapType === 'm' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Map
          </button>
          <button
            type="button"
            onClick={() => setMapType('k')}
            className={`px-3 py-1.5 cursor-pointer transition-colors ${
              mapType === 'k' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Satellite
          </button>
        </div>

        <iframe
          key={`${searchQuery}-${mapType}`}
          title={`${projectName} Neighbourhood Map`}
          width="100%"
          height="100%"
          loading="lazy"
          src={mapSrc}
        />
      </div>

      {/* Circular Nearby Facility Selector Strip */}
      <div className="flex items-start gap-3 overflow-x-auto scrollbar-hide pb-2 pt-1">
        {NEIGHBOURHOOD_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isActive = activeCategory === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => setActiveCategory(isActive ? null : cat.key)}
              className="flex flex-col items-center gap-1.5 shrink-0 w-16 group cursor-pointer"
            >
              <div
                className={`relative w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                  isActive
                    ? 'bg-rose-50 text-[#E11D2E] ring-2 ring-[#E11D2E] shadow-sm'
                    : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" />
                {isActive && (
                  <span className="absolute -bottom-1 w-4 h-4 rounded-full bg-[#E11D2E] text-white flex items-center justify-center shadow">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] leading-tight text-center ${
                  isActive ? 'font-extrabold text-[#E11D2E]' : 'font-semibold text-slate-600'
                }`}
              >
                {cat.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
