'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BedDouble,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Maximize2,
} from 'lucide-react';
import type { PublicProject } from '@/types/website';
import { useWishlist } from '@/context/WishlistContext';

interface TrendingProjectsCarouselProps {
  projects: PublicProject[];
}

export const TrendingProjectsCarousel: React.FC<TrendingProjectsCarouselProps> = ({ projects }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeDot, setActiveDot] = useState(0);
  const { isWishlisted, toggleWishlist } = useWishlist();

  if (projects.length === 0) return null;

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 360, behavior: 'smooth' });
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 0) {
      setActiveDot(0);
      return;
    }
    const ratio = el.scrollLeft / maxScroll;
    const idx = Math.min(projects.length - 1, Math.round(ratio * (projects.length - 1)));
    setActiveDot(idx);
  };

  const scrollToDot = (idx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const target = projects.length > 1 ? (idx / (projects.length - 1)) * maxScroll : 0;
    el.scrollTo({ left: target, behavior: 'smooth' });
    setActiveDot(idx);
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-10">
      <div className="flex items-center justify-between gap-2 mb-4 sm:mb-5">
        <h2 className="text-base sm:text-2xl font-extrabold text-slate-900 leading-tight whitespace-nowrap">
          Trending <span className="text-[#CE0000]">Projects</span>
        </h2>
        <Link
          href="/projects"
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-[#CE0000] hover:text-[#A60000] transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </Link>
      </div>

      <div className="relative group/carousel">
        {/* Left Arrow */}
        <button
          type="button"
          onClick={() => scrollByAmount(-1)}
          aria-label="Previous project"
          className="hidden md:flex absolute -left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#CE0000] hover:scale-105 active:scale-95 transition-all cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Smooth Horizontal Scroll Track */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-hide py-1 px-0.5"
        >
          {projects.map((proj, idx) => {
            const liked = isWishlisted(proj.id);
            if (idx === 0) {
              return (
                <div
                  key={proj.id}
                  className="snap-start shrink-0 w-[88vw] sm:w-[540px] lg:w-[580px] bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden grid grid-cols-1 sm:grid-cols-12 hover:shadow-lg hover:-translate-y-1 transition-all duration-300"
                >
                  <div className="sm:col-span-6 relative h-52 sm:h-auto bg-slate-100 overflow-hidden">
                    <img
                      src={proj.imageUrl}
                      alt={proj.name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                    />
                    <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-md bg-[#CE0000] text-white text-[11px] font-bold shadow-sm">
                      {proj.badge}
                    </span>
                  </div>
                  <div className="sm:col-span-6 p-5 flex flex-col justify-between">
                    <div>
                      <Link href={`/projects/${proj.slug}`}>
                        <h3 className="text-lg font-extrabold text-slate-900 hover:text-[#CE0000] transition-colors">
                          {proj.name}
                        </h3>
                      </Link>
                      <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#E11D2E]" />
                        {proj.locality}
                      </p>
                      <p className="mt-3 text-xs text-slate-600 leading-relaxed line-clamp-3">
                        {proj.description}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                        {proj.config}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                        {proj.areaRange}
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {proj.statusText}
                      </span>
                    </div>
                  </div>
                </div>
              );
            }

            const badgeCls =
              proj.badge === 'New Launch'
                ? 'bg-[#E11D2E] text-white'
                : proj.badge === 'Featured'
                  ? 'bg-[#CE0000] text-white'
                  : 'bg-[#4F46E5] text-white';

            return (
              <div
                key={proj.id}
                className="snap-start shrink-0 w-[265px] sm:w-[285px] bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col hover:shadow-lg hover:-translate-y-1 transition-all duration-300"
              >
                <div className="relative h-36 bg-slate-100 overflow-hidden">
                  <img
                    src={proj.imageUrl}
                    alt={proj.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                  />
                  <span
                    className={`absolute top-3 left-3 px-2.5 py-0.5 rounded-md text-[11px] font-bold shadow-sm ${badgeCls}`}
                  >
                    {proj.badge}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleWishlist(proj.id)}
                    aria-label="Save project"
                    className="absolute top-3 right-3 w-7 h-7 rounded-full bg-white/95 hover:scale-110 flex items-center justify-center shadow-sm transition-transform cursor-pointer"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${liked ? 'fill-[#E11D2E] text-[#E11D2E]' : 'text-slate-600'}`}
                    />
                  </button>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <Link href={`/projects/${proj.slug}`}>
                      <h3 className="text-sm font-extrabold text-slate-900 hover:text-[#CE0000] truncate transition-colors">
                        {proj.name}
                      </h3>
                    </Link>
                    <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#E11D2E]" />
                      {proj.locality}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-600">
                    <span>{proj.config}</span>
                    <span>{proj.areaRange}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Arrow */}
        <button
          type="button"
          onClick={() => scrollByAmount(1)}
          aria-label="Next project"
          className="hidden md:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#CE0000] hover:scale-105 active:scale-95 transition-all cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        {/* Dots */}
        <div className="flex justify-center gap-1.5 mt-4">
          {projects.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => scrollToDot(idx)}
              aria-label={`Slide ${idx + 1}`}
              className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                activeDot === idx ? 'w-6 bg-[#CE0000]' : 'w-2 bg-slate-300 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
