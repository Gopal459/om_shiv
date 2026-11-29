'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronRight } from 'lucide-react';
import type { PublicProperty } from '@/types/website';
import { PropertyCard } from '@/components/PropertyCard';

interface PropertyCarouselSectionProps {
  titlePrefix: string;
  titleHighlight: string;
  viewAllLabel: string;
  viewAllHref: string;
  properties: PublicProperty[];
}

export const PropertyCarouselSection: React.FC<PropertyCarouselSectionProps> = ({
  titlePrefix,
  titleHighlight,
  viewAllLabel,
  viewAllHref,
  properties,
}) => {
  const [offset, setOffset] = useState(0);

  if (properties.length === 0) return null;

  const visibleCount = Math.min(4, properties.length);
  const visibleItems: PublicProperty[] = [];
  for (let i = 0; i < visibleCount; i += 1) {
    visibleItems.push(properties[(offset + i) % properties.length]);
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-2xl font-extrabold text-slate-900">
          {titlePrefix} <span className="text-[#291BB0]">{titleHighlight}</span>
        </h2>
        <Link
          href={viewAllHref}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#291BB0] hover:text-[#1E138B]"
        >
          {viewAllLabel}
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="relative">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {visibleItems.map((prop) => (
            <PropertyCard key={prop.property_id} property={prop} />
          ))}
        </div>

        {properties.length > 4 && (
          <button
            type="button"
            onClick={() => setOffset((prev) => (prev + 1) % properties.length)}
            aria-label="Next properties"
            className="hidden lg:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white border border-slate-200 shadow-md items-center justify-center text-slate-700 hover:text-[#291BB0] cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </section>
  );
};
