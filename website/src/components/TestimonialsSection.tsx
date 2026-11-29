'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Quote, Star } from 'lucide-react';
import type { PublicTestimonial } from '@/types/website';

interface TestimonialsSectionProps {
  testimonials: PublicTestimonial[];
}

export const TestimonialsSection: React.FC<TestimonialsSectionProps> = ({ testimonials }) => {
  const [startIdx, setStartIdx] = useState(0);

  if (testimonials.length === 0) return null;

  const visible = [
    testimonials[startIdx % testimonials.length],
    testimonials[(startIdx + 1) % testimonials.length],
    testimonials[(startIdx + 2) % testimonials.length],
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">Testimonials</h2>
          <p className="text-xs text-slate-500 mt-0.5">What our customers say about AlwarMap.com</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStartIdx((prev) => (prev - 1 + testimonials.length) % testimonials.length)}
            aria-label="Previous testimonial"
            className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-[#F5F6FB] flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setStartIdx((prev) => (prev + 1) % testimonials.length)}
            aria-label="Next testimonial"
            className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-[#F5F6FB] flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {visible.map((t) => (
          <article
            key={t.id}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between"
          >
            <div>
              <Quote className="w-6 h-6 text-[#291BB0]/25 mb-2" />
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                &ldquo;{t.quote}&rdquo;
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src={t.avatarUrl}
                  alt={t.name}
                  className="w-9 h-9 rounded-full object-cover border border-slate-200"
                />
                <div>
                  <div className="text-xs font-extrabold text-slate-900">{t.name}</div>
                  <div className="text-[11px] text-slate-500">
                    {t.role}, {t.location}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-0.5 text-amber-400">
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
