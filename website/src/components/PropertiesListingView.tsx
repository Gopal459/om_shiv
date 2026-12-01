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
      <main className="flex-1 bg-[#F5F6FB]">
        <PageHeroBanner
          breadcrumbs={breadcrumbs}
          badge={badge}
          title={title}
          highlight={highlight}
          subtitle={`Showing ${total} verified listings${search ? ` matching “${search}”` : ''}`}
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
