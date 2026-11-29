import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PropertyCard } from '@/components/PropertyCard';
import { fetchPublicProperties } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Properties in Alwar — Buy, Rent & PG Listings',
  description:
    'Browse verified flats, villas, residential plots, commercial shops, and warehouses in Alwar, Tapukara, RIICO, Neemrana, and Bhiwadi.',
};

interface PropertiesPageProps {
  searchParams: Promise<{
    type?: string;
    category?: string;
    subcat?: string;
    search?: string;
    featured?: string;
  }>;
}

export default async function PropertiesPage({ searchParams }: PropertiesPageProps) {
  const sp = await searchParams;
  const propertyType =
    sp.type === 'rent' ? 1 : sp.type === 'buy' ? 2 : sp.type === 'pg' ? 3 : undefined;
  const lookingType = sp.category ? Number(sp.category) : undefined;
  const lookingSubcatType = sp.subcat ? Number(sp.subcat) : undefined;
  const featured = sp.featured === '1';

  const properties = await fetchPublicProperties({
    property_type: propertyType,
    looking_type: lookingType,
    looking_subcat_type: lookingSubcatType,
    featured,
    search: sp.search,
    limit: 24,
  });

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB]">
        <div className="bg-white border-b border-slate-200/80 py-8">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Properties in <span className="text-[#291BB0]">Alwar</span>
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-500">
                Showing {properties.length} verified listings
                {sp.search ? ` matching “${sp.search}”` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'All', href: '/properties' },
                { label: 'Buy', href: '/properties?type=buy' },
                { label: 'Rent', href: '/properties?type=rent' },
                { label: 'PG / Co-Living', href: '/properties?type=pg' },
                { label: 'Plots & Land', href: '/properties?subcat=3' },
                { label: 'Commercial', href: '/properties?category=2' },
              ].map((pill) => (
                <Link
                  key={pill.label}
                  href={pill.href}
                  className="px-3.5 py-1.5 rounded-lg bg-[#F5F6FB] hover:bg-[#291BB0] hover:text-white text-xs font-bold text-slate-700 transition-colors"
                >
                  {pill.label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          {properties.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
              <p className="text-base font-bold text-slate-800">No matching properties found</p>
              <p className="text-xs text-slate-500 mt-1">
                Try clearing filters or explore all verified properties in Alwar.
              </p>
              <Link
                href="/properties"
                className="inline-block mt-4 px-5 py-2.5 rounded-xl bg-[#291BB0] text-white text-xs font-bold"
              >
                Reset Filters
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {properties.map((prop) => (
                <PropertyCard key={prop.property_id} property={prop} />
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
