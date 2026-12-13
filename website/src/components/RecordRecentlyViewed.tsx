'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { GitCompareArrows } from 'lucide-react';
import { usePropertyActivity } from '@/context/PropertyActivityContext';

export const RecordRecentlyViewed: React.FC<{ propertyId: number }> = ({ propertyId }) => {
  const { recordViewed, isCompared, toggleCompare, compareIds } = usePropertyActivity();
  const compared = isCompared(propertyId);

  useEffect(() => {
    if (propertyId > 0) {
      recordViewed(propertyId);
    }
  }, [propertyId, recordViewed]);

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => toggleCompare(propertyId)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
          compared
            ? 'bg-[#D7191F] text-white border-[#D7191F]'
            : 'bg-white text-slate-700 border-slate-200 hover:border-[#D7191F] hover:text-[#D7191F]'
        }`}
      >
        <GitCompareArrows className="w-3.5 h-3.5" />
        {compared ? 'Added to Compare' : 'Compare'}
      </button>
      {compareIds.length >= 2 && (
        <Link
          href="/compare"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
        >
          View Compare ({compareIds.length}) →
        </Link>
      )}
    </div>
  );
};
