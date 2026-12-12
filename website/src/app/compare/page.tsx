'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { GitCompareArrows, MapPin, Plus, Trash2, X } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { RecentlyViewedSection } from '@/components/RecentlyViewedSection';
import { usePropertyActivity } from '@/context/PropertyActivityContext';
import { fetchPublicPropertiesByIds, formatInrPrice, resolveImageUrl } from '@/lib/api';
import type { PublicProperty } from '@/types/website';

const FACING_LABELS: Record<number, string> = {
  1: 'East',
  2: 'West',
  3: 'North',
  4: 'South',
  5: 'North-East',
  6: 'North-West',
  7: 'South-East',
  8: 'South-West',
};

const OWNERSHIP_LABELS: Record<number, string> = {
  1: 'Agreement',
  2: 'Registry',
  3: 'Society Patta',
  4: 'Agriculture Patta',
  5: 'UIT',
  6: 'RHB',
  7: 'RIICO',
  8: 'Registry by Builder',
  9: 'Other',
};

export default function ComparePropertiesPage() {
  const { compareIds, removeCompare, clearCompare } = usePropertyActivity();
  const [items, setItems] = useState<PublicProperty[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (compareIds.length === 0) {
      setItems([]);
      return;
    }
    setLoading(true);
    fetchPublicPropertiesByIds(compareIds)
      .then((res) => {
        if (!cancelled) {
          const byId = new Map(res.map((p) => [p.property_id, p]));
          setItems(compareIds.map((id) => byId.get(id)).filter((p): p is PublicProperty => Boolean(p)));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [compareIds]);

  const rows: { label: string; render: (p: PublicProperty) => React.ReactNode }[] = [
    {
      label: 'Price',
      render: (p) => (
        <span className="text-sm font-extrabold text-[#CE0000]">
          {formatInrPrice(p.expected_price)} {p.priceSuffix || ''}
        </span>
      ),
    },
    {
      label: 'Purpose',
      render: (p) =>
        p.property_type === 1 ? 'For Rent' : p.property_type === 3 ? 'PG / Co-Living' : 'For Sale',
    },
    {
      label: 'Category',
      render: (p) => p.subcat_label || 'Property',
    },
    {
      label: 'Location',
      render: (p) => (
        <span className="inline-flex items-center gap-1 text-slate-700">
          <MapPin className="w-3.5 h-3.5 text-[#E11D2E] shrink-0" />
          {p.location || 'Alwar, Rajasthan'}
        </span>
      ),
    },
    {
      label: 'Area',
      render: (p) => (p.area && p.area !== '0' ? `${p.area} ${p.area_unit_label}` : '—'),
    },
    {
      label: 'BHK / Baths',
      render: (p) =>
        p.noof_bhk > 0 || p.baathroom > 0
          ? `${p.noof_bhk > 0 ? `${p.noof_bhk} BHK` : ''}${p.noof_bhk > 0 && p.baathroom > 0 ? ' • ' : ''}${p.baathroom > 0 ? `${p.baathroom} Bath` : ''}`
          : '—',
    },
    {
      label: 'Furnishing',
      render: (p) => (p.furnished_type && p.furnished_type !== '0' ? p.furnished_type : '—'),
    },
    {
      label: 'Facing',
      render: (p) => (p.facing ? FACING_LABELS[Number(p.facing)] || '—' : '—'),
    },
    {
      label: 'Ownership',
      render: (p) => (p.property_ownership ? OWNERSHIP_LABELS[Number(p.property_ownership)] || '—' : '—'),
    },
    {
      label: 'Verified',
      render: (p) =>
        p.verified_status === 1 ? (
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
            Propira Verified
          </span>
        ) : (
          <span className="text-slate-400">Standard</span>
        ),
    },
    {
      label: 'Rent Terms',
      render: (p) =>
        p.property_type === 1
          ? [
              p.security_deposit ? `Dep: ${p.security_deposit}` : '',
              p.rentalallow_forid && p.rentalallow_forid !== '0' ? p.rentalallow_forid : '',
              p.available_from ? `Avail: ${p.available_from}` : '',
            ]
              .filter(Boolean)
              .join(' • ') || '—'
          : '—',
    },
  ];

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#CE0000] uppercase tracking-wider">
                  <GitCompareArrows className="w-4 h-4" />
                  Side-by-Side Comparison
                </div>
                <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
                  Compare Properties ({items.length}/4)
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/properties"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Browse Properties
                </Link>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCompare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear All
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-sm text-slate-500">
                Loading comparison...
              </div>
            ) : items.length === 0 ? (
              <div className="py-12 text-center bg-[#F7F7F8] rounded-2xl px-4">
                <GitCompareArrows className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <div className="text-base font-extrabold text-slate-800">
                  No properties selected to compare
                </div>
                <p className="text-xs text-slate-500 mt-1 mb-4 max-w-md mx-auto">
                  Kisi bhi property card par Compare icon par click karein (up to 4 properties) aur yahan price, area, ownership aur specs side-by-side compare karein.
                </p>
                <Link
                  href="/properties"
                  className="inline-flex px-5 py-2.5 rounded-xl bg-[#CE0000] text-white text-xs font-bold"
                >
                  Explore Properties →
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="w-36 py-3 pr-4 text-xs font-extrabold text-slate-500 uppercase align-top">
                        Feature
                      </th>
                      {items.map((p) => {
                        const thumb = resolveImageUrl(
                          p.imageUrls?.[0] || p.imageUrl,
                          '/images/prop-apartment.svg'
                        );
                        return (
                          <th key={p.property_id} className="p-3 align-top min-w-[200px]">
                            <div className="relative rounded-2xl border border-slate-200 bg-[#F7F7F8] p-3 space-y-2">
                              <button
                                type="button"
                                onClick={() => removeCompare(p.property_id)}
                                aria-label="Remove from compare"
                                className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white shadow flex items-center justify-center text-slate-500 hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                              <Link href={`/properties/${p.slug}`} className="block">
                                <img
                                  src={thumb}
                                  alt={p.title}
                                  className="w-full h-28 object-cover rounded-xl bg-slate-200"
                                />
                                <div className="mt-2 text-xs font-extrabold text-slate-900 hover:text-[#CE0000] line-clamp-2">
                                  {p.project_name || p.title}
                                </div>
                              </Link>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {rows.map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50/60">
                        <td className="py-3 pr-4 font-bold text-slate-500">{row.label}</td>
                        {items.map((p) => (
                          <td key={p.property_id} className="p-3 font-medium text-slate-800">
                            {row.render(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <td className="py-3 pr-4 font-bold text-slate-500">Action</td>
                      {items.map((p) => (
                        <td key={p.property_id} className="p-3">
                          <Link
                            href={`/properties/${p.slug}`}
                            className="inline-flex px-3.5 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold"
                          >
                            View Details →
                          </Link>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <RecentlyViewedSection limit={6} title="Recently Viewed Properties" />
      </main>
      <Footer />
    </>
  );
}
