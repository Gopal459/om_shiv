'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { GitCompareArrows, X } from 'lucide-react';
import { usePropertyActivity } from '@/context/PropertyActivityContext';

export const FloatingCompareBar: React.FC = () => {
  const pathname = usePathname();
  const { compareIds, clearCompare } = usePropertyActivity();

  if (compareIds.length === 0 || pathname === '/compare') {
    return null;
  }

  return (
    <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 w-full max-w-md pointer-events-none">
      <div className="pointer-events-auto bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700/80 px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <GitCompareArrows className="w-4 h-4 text-[#D7191F] shrink-0" />
          <span className="text-xs font-bold truncate">
            {compareIds.length}/4 {compareIds.length === 1 ? 'Property' : 'Properties'} selected
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/compare"
            className="px-3 py-1.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold transition-colors"
          >
            Compare →
          </Link>
          <button
            type="button"
            onClick={clearCompare}
            aria-label="Clear compare list"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
