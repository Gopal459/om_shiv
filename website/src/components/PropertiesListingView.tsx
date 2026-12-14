import React from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PropertiesExplorerClient } from '@/components/PropertiesExplorerClient';
import { fetchPublicPropertiesPaged } from '@/lib/api';

interface PropertiesListingViewProps {
  propertyType?: number;
  lookingType?: number;
  lookingSubcatType?: number;
  featured?: boolean;
  pgAudience?: string;
  sort?: 'featured' | 'newest' | 'price_asc' | 'price_desc';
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
  pgAudience,
  sort,
  search,
  title = 'Properties in',
  highlight = 'Alwar',
}: PropertiesListingViewProps) {
  const { items, total } = await fetchPublicPropertiesPaged({
    property_type: propertyType,
    looking_type: lookingType,
    looking_subcat_type: lookingSubcatType,
    featured,
    pg_audience: pgAudience,
    sort,
    search,
    limit: 12,
    offset: 0,
  });

  const heading = search ? `Results for “${search}” in ${highlight}` : `${title} ${highlight}`.trim();

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PropertiesExplorerClient
          initialItems={items}
          initialTotal={total}
          initialPropertyType={propertyType}
          initialLookingType={lookingType}
          initialSubcatType={lookingSubcatType}
          initialFeatured={featured}
          initialPgAudience={pgAudience}
          initialSort={sort}
          initialSearch={search || ''}
          heading={heading}
        />
      </main>
      <Footer />
    </>
  );
}
