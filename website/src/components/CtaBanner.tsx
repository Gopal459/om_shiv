import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export const CtaBanner: React.FC = () => {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 pt-4">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#291BB0] via-[#3A28CC] to-[#4B39D8] px-6 sm:px-10 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-lg">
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
            List Your Property on AlwarMap.com
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-indigo-100">
            Reach serious buyers and tenants in Alwar.
          </p>
        </div>

        <Link
          href="/list-property"
          className="relative z-10 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-bold shadow-md transition-colors shrink-0"
        >
          List Your Property
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </section>
  );
};
