'use client';

import React, { useState } from 'react';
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
  const [startIdx, setStartIdx] = useState(0);
  const { isWishlisted, toggleWishlist } = useWishlist();

  if (projects.length === 0) return null;

  const rotatePrev = () => setStartIdx((prev) => (prev - 1 + projects.length) % projects.length);
  const rotateNext = () => setStartIdx((prev) => (prev + 1) % projects.length);

  const visible = [
    projects[startIdx % projects.length],
    projects[(startIdx + 1) % projects.length],
    projects[(startIdx + 2) % projects.length],
  ];

  const primary = visible[0];
  const secondary = visible.slice(1);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-2xl font-extrabold text-slate-900">
          Trending <span className="text-[#291BB0]">Projects</span>
        </h2>
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#291BB0] hover:text-[#1E138B]"
        >
          View All Projects
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="relative">
        {/* Left Arrow */}
        <button
          type="button"
          onClick={rotatePrev}
          aria-label="Previous project"
          className="hidden md:flex absolute -left-4 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white border border-slate-200 shadow-md items-center justify-center text-slate-700 hover:text-[#291BB0] cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* 3-Card Layout matching screenshot (1 wide featured + 2 compact cards) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Primary Wide Card */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden grid grid-cols-1 sm:grid-cols-12 hover:shadow-md transition-shadow">
            <div className="sm:col-span-6 relative h-52 sm:h-auto bg-slate-100">
              <img
                src={primary.imageUrl}
                alt={primary.name}
                className="w-full h-full object-cover"
              />
              <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-md bg-[#291BB0] text-white text-[11px] font-bold">
                {primary.badge}
              </span>
            </div>
            <div className="sm:col-span-6 p-5 flex flex-col justify-between">
              <div>
                <Link href={`/projects?highlight=${primary.slug}`}>
                  <h3 className="text-lg font-extrabold text-slate-900 hover:text-[#291BB0]">
                    {primary.name}
                  </h3>
                </Link>
                <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#F04B42]" />
                  {primary.locality}
                </p>
                <p className="mt-3 text-xs text-slate-600 leading-relaxed line-clamp-3">
                  {primary.description}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                  {primary.config}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                  {primary.areaRange}
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {primary.statusText}
                </span>
              </div>
            </div>
          </div>

          {/* Two Compact Cards */}
          {secondary.map((proj) => {
            const liked = isWishlisted(proj.id);
            const badgeCls =
              proj.badge === 'New Launch'
                ? 'bg-[#F04B42] text-white'
                : 'bg-[#4F46E5] text-white';
            return (
              <div
                key={proj.id}
                className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col hover:shadow-md transition-shadow"
              >
                <div className="relative h-36 bg-slate-100">
                  <img
                    src={proj.imageUrl}
                    alt={proj.name}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-3 left-3 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${badgeCls}`}
                  >
                    {proj.badge}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleWishlist(proj.id)}
                    aria-label="Save project"
                    className="absolute top-3 right-3 w-7 h-7 rounded-full bg-white/95 flex items-center justify-center shadow-sm cursor-pointer"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${liked ? 'fill-[#F04B42] text-[#F04B42]' : 'text-slate-600'}`}
                    />
                  </button>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <Link href={`/projects?highlight=${proj.slug}`}>
                      <h3 className="text-sm font-extrabold text-slate-900 hover:text-[#291BB0] truncate">
                        {proj.name}
                      </h3>
                    </Link>
                    <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#F04B42]" />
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
          onClick={rotateNext}
          aria-label="Next project"
          className="hidden md:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white border border-slate-200 shadow-md items-center justify-center text-slate-700 hover:text-[#291BB0] cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        {/* Dots */}
        <div className="flex justify-center gap-1.5 mt-4">
          {projects.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setStartIdx(idx)}
              aria-label={`Slide ${idx + 1}`}
              className={`h-2 rounded-full transition-all cursor-pointer ${
                startIdx === idx ? 'w-5 bg-[#291BB0]' : 'w-2 bg-slate-300'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
