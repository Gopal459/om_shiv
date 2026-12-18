import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export const CtaBanner: React.FC = () => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 pt-4">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#1E1E1E] via-[#333333] to-[#5F5F5F] px-6 sm:px-10 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-lg">
        {/* Decorative skyline bars */}
        <div className="absolute inset-x-0 bottom-0 h-12 opacity-15 pointer-events-none flex items-end gap-2 px-10">
          {[28, 42, 24, 52, 36, 46, 30, 56, 40, 32, 48, 34].map((h, i) => (
            <div
              key={i}
              style={{ height: `${h}px` }}
              className="flex-1 bg-white rounded-t-sm"
            />
          ))}
        </div>

        <div className="relative z-10 text-white">
          <h2 className="text-xl sm:text-2xl font-extrabold">
            List Your Property on Propira.com
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-200 max-w-[65ch]">
            Reach serious buyers and tenants in Alwar.
          </p>
        </div>

        <Link
          href="/list-property"
          className="btn-primary relative z-10 shrink-0 shadow-md"
        >
          List Your Property
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </section>
  );
};
