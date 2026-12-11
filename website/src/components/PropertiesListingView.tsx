import React from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PropertiesFilterBar } from '@/components/PropertiesFilterBar';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { PropertiesExplorerClient } from '@/components/PropertiesExplorerClient';
import { fetchPublicPropertiesPaged } from '@/lib/api';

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
  const { items, total } = await fetchPublicPropertiesPaged({
    property_type: propertyType,
    looking_type: lookingType,
    looking_subcat_type: lookingSubcatType,
    featured,
    search,
    limit: 12,
    offset: 0,
  });

  const hasFilters = Boolean(
    search || propertyType || lookingType || lookingSubcatType || featured || basePath !== '/properties'
  );

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={breadcrumbs}
          badge={badge}
          title={search ? `Results for “${search}” in` : title}
          highlight={highlight}
          subtitle={`Showing ${total} verified listings${search ? ` matching “${search}”` : ''}`}
        >
          <div className="hidden lg:block bg-white/95 backdrop-blur-md rounded-2xl p-4 sm:p-5 text-slate-900 shadow-xl border border-white/60">
            {hasFilters && (
              <div className="flex justify-end mb-2">
                <Link
                  href="/properties"
                  className="text-xs font-bold text-[#E11D2E] hover:underline"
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
        </PageHeroBanner>

        <PropertiesExplorerClient
          initialItems={items}
          initialTotal={total}
          initialPropertyType={propertyType}
          initialLookingType={lookingType}
          initialSubcatType={lookingSubcatType}
          initialFeatured={featured}
          initialSearch={search || ''}
        />
      </main>
      <Footer />
    </>
  );
}
