import React from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PropertyCard } from '@/components/PropertyCard';
import { PropertiesFilterBar } from '@/components/PropertiesFilterBar';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { fetchPublicProperties } from '@/lib/api';

interface PropertiesListingViewProps {
  propertyType?: number;
  lookingType?: number;
  lookingSubcatType?: number;
  featured?: boolean;
  search?: string;
  activeType?: string;
  activeCategory?: string;
  activeSubcat?: string;
  badge?: string;
  title?: string;
  highlight?: string;
  breadcrumbs?: { label: string; href?: string }[];
  basePath?: string;
}

export async function PropertiesListingView({
  propertyType,
  lookingType,
  lookingSubcatType,
  featured,
  search,
  activeType,
  activeCategory,
  activeSubcat,
  badge = 'Verified Alwar Inventory',
  title = 'Properties in',
  highlight = 'Alwar',
  breadcrumbs = [{ label: 'Home', href: '/' }, { label: 'Properties' }],
  basePath = '/properties',
}: PropertiesListingViewProps) {
  const properties = await fetchPublicProperties({
    property_type: propertyType,
    looking_type: lookingType,
    looking_subcat_type: lookingSubcatType,
    featured,
    search,
    limit: 24,
  });

  const hasFilters = Boolean(
    search || propertyType || lookingType || lookingSubcatType || featured || basePath !== '/properties'
  );

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB]">
        <PageHeroBanner
          breadcrumbs={breadcrumbs}
          badge={badge}
          title={title}
          highlight={highlight}
          subtitle={`Showing ${properties.length} verified listings${search ? ` matching “${search}”` : ''}`}
        />

        <div className="bg-white border-b border-slate-200/80 py-5">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-3">
            {hasFilters && (
              <div className="flex justify-end">
                <Link
                  href="/properties"
                  className="text-xs font-bold text-[#F04B42] hover:underline"
                >
                  Clear All Filters
                </Link>
              </div>
            )}

            <PropertiesFilterBar
              initialSearch={search || ''}
              activeType={activeType}
              activeCategory={activeCategory}
              activeSubcat={activeSubcat}
              basePath={basePath}
            />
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
