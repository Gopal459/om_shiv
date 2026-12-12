'use client';

import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Quote, Star } from 'lucide-react';
import type { PublicTestimonial } from '@/types/website';

interface TestimonialsSectionProps {
  testimonials: PublicTestimonial[];
}

export const TestimonialsSection: React.FC<TestimonialsSectionProps> = ({ testimonials }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (testimonials.length === 0) return null;

  const scrollByCard = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 380, behavior: 'smooth' });
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">Testimonials</h2>
          <p className="text-xs text-slate-500 mt-0.5">What our customers say about Propira.com</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollByCard(-1)}
            aria-label="Previous testimonial"
            className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-[#F7F7F8] hover:scale-105 active:scale-95 flex items-center justify-center text-slate-700 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByCard(1)}
            aria-label="Next testimonial"
            className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-[#F7F7F8] hover:scale-105 active:scale-95 flex items-center justify-center text-slate-700 transition-all cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-hide py-1 px-0.5"
      >
        {testimonials.map((t) => (
          <article
            key={t.id}
            className="snap-start shrink-0 w-[85vw] sm:w-[360px] md:w-[calc(33.333%-11px)] bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between"
          >
            <div>
              <Quote className="w-6 h-6 text-[#CE0000]/25 mb-2" />
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                &ldquo;{t.quote}&rdquo;
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-100 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5 min-w-0 w-full sm:w-auto">
                {t.avatarUrl ? (
                  <img
                    src={t.avatarUrl}
                    alt={t.name}
                    loading="lazy"
                    decoding="async"
                    className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#CE0000]/10 text-[#CE0000] text-xs font-extrabold flex items-center justify-center shrink-0">
                    {t.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 truncate">{t.name}</div>
                  <div className="text-[11px] text-slate-500 leading-snug">
                    {t.role}, {t.location}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-0.5 text-amber-400 shrink-0 pl-11 sm:pl-0">
                {Array.from({ length: t.rating }).map((_, idx) => (
                  <Star key={idx} className="w-3.5 h-3.5 fill-amber-400" />
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
