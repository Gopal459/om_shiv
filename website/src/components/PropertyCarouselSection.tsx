'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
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
  const scrollRef = useRef<HTMLDivElement>(null);

  if (properties.length === 0) return null;

  const scrollByCard = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="flex flex-wrap sm:flex-nowrap items-baseline justify-between gap-2 mb-4 sm:mb-5">
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">
          {titlePrefix} <span className="text-[#D7191F]">{titleHighlight}</span>
        </h2>
        <Link
          href={viewAllHref}
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 min-h-[36px] text-xs sm:text-sm font-semibold text-[#D7191F] hover:text-[#B51419] transition-colors"
        >
          <span>See all</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </Link>
      </div>

      <div className="relative">
        {properties.length > 4 && (
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            aria-label="Previous properties"
            className="hidden lg:flex absolute -left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#D7191F] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        <div
          ref={scrollRef}
          className="flex items-stretch gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-hide py-1 px-0.5"
        >
          {properties.map((prop) => (
            <div
              key={prop.property_id}
              className="snap-start shrink-0 w-[265px] sm:w-[285px] lg:w-[calc(25%-12px)] flex"
            >
              <PropertyCard property={prop} />
            </div>
          ))}
        </div>

        {properties.length > 4 && (
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            aria-label="Next properties"
            className="hidden lg:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#D7191F] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </section>
  );
};
