'use client';

import React, { useRef } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PublicAdBanner } from '@/types/website';

interface AdBannerSectionProps {
  banners: PublicAdBanner[];
}

export const AdBannerSection: React.FC<AdBannerSectionProps> = ({ banners }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!banners || banners.length === 0) {
    return null;
  }

  const scrollByCard = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(300, Math.round(el.clientWidth * 0.52));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <section
      aria-label="Featured Advertising Banners"
      className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6"
    >
      <div className="relative">
        {banners.length > 2 && (
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            aria-label="Previous banners"
            className="hidden md:flex absolute -left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#D7191F] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        <div
          ref={scrollRef}
          className="flex flex-nowrap items-stretch gap-3.5 sm:gap-5 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-hide py-1 px-0.5"
        >
          {banners.map((banner) => {
            const cardContent = (
              <div className="group relative w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100 shadow-xs hover:shadow-lg transition-all duration-300 aspect-[16/5] sm:aspect-[3/1]">
                <img
                  src={banner.imageUrl}
                  alt={banner.title}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                />
              </div>
            );

            const itemClass =
              banners.length === 1
                ? 'snap-start shrink-0 w-full'
                : 'snap-start shrink-0 w-[86%] sm:w-[76%] md:w-[calc(50%-10px)]';

            const href = banner.redirectUrl;
            if (!href) {
              return (
                <div key={banner.id} className={itemClass}>
                  {cardContent}
                </div>
              );
            }

            const isInternal = href.startsWith('/');
            if (isInternal && !banner.openInNewTab) {
              return (
                <Link
                  key={banner.id}
                  href={href}
                  aria-label={banner.title}
                  className={`${itemClass} block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D7191F] rounded-2xl`}
                >
                  {cardContent}
                </Link>
              );
            }

            return (
              <a
                key={banner.id}
                href={href}
                target={banner.openInNewTab ? '_blank' : undefined}
                rel={banner.openInNewTab ? 'noopener noreferrer' : undefined}
                aria-label={banner.title}
                className={`${itemClass} block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D7191F] rounded-2xl`}
              >
                {cardContent}
              </a>
            );
          })}
        </div>

        {banners.length > 2 && (
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            aria-label="Next banners"
            className="hidden md:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#D7191F] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </section>
  );
};
