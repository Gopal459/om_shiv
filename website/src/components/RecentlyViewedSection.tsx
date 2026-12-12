'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, GitCompareArrows } from 'lucide-react';
import { usePropertyActivity } from '@/context/PropertyActivityContext';
import { fetchPublicPropertiesByIds } from '@/lib/api';
import type { PublicProperty } from '@/types/website';
import { PropertyCard } from '@/components/PropertyCard';

interface RecentlyViewedSectionProps {
  limit?: number;
  title?: string;
}

export const RecentlyViewedSection: React.FC<RecentlyViewedSectionProps> = ({
  limit = 6,
  title = 'Recently Viewed Properties',
}) => {
  const { recentIds, compareIds, clearRecent } = usePropertyActivity();
  const [items, setItems] = useState<PublicProperty[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const targetIds = recentIds.slice(0, limit);
    if (targetIds.length === 0) {
      setItems([]);
      return;
    }
    setLoading(true);
    fetchPublicPropertiesByIds(targetIds)
      .then((res) => {
        if (!cancelled) {
          // Preserve recentIds order
          const byId = new Map(res.map((p) => [p.property_id, p]));
          setItems(targetIds.map((id) => byId.get(id)).filter((p): p is PublicProperty => Boolean(p)));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [recentIds, limit]);

  if (recentIds.length === 0 || (!loading && items.length === 0)) {
    return null;
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-[#CE0000]" />
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">{title}</h2>
        </div>
        <div className="flex items-center gap-3">
          {compareIds.length > 0 && (
            <Link
              href="/compare"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#CE0000] text-white text-xs font-bold hover:bg-[#A60000]"
            >
              <GitCompareArrows className="w-3.5 h-3.5" />
              Compare ({compareIds.length})
            </Link>
          )}
          <button
            type="button"
            onClick={clearRecent}
            className="text-xs font-bold text-slate-500 hover:text-[#CE0000] cursor-pointer"
          >
            Clear History
          </button>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-72 rounded-2xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((prop) => (
            <PropertyCard key={prop.property_id} property={prop} />
          ))}
        </div>
      )}
    </section>
  );
};
