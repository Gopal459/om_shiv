import React from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PropertiesExplorerClient } from '@/components/PropertiesExplorerClient';
import { fetchPublicPropertiesPaged } from '@/lib/api';

interface PropertiesListingViewProps {
  propertyType?: number;
  lookingType?: number;
  lookingSubcatType?: number;
  city?: string;
  featured?: boolean;
  pgAudience?: string;
  pgGender?: number;
  pgRoomType?: number;
  pgFoodOption?: number;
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
  city,
  featured,
  pgAudience,
  pgGender,
  pgRoomType,
  pgFoodOption,
  sort,
  search,
  title = 'Properties in',
  highlight = 'Alwar',
}: PropertiesListingViewProps) {
  const { items, total } = await fetchPublicPropertiesPaged({
    property_type: propertyType,
    looking_type: lookingType,
    looking_subcat_type: lookingSubcatType,
    city,
    featured,
    pg_audience: pgAudience,
    pg_gender: pgGender,
    pg_room_type: pgRoomType,
    pg_food_option: pgFoodOption,
    sort,
    search,
    limit: 12,
    offset: 0,
  });

  const displayCity = city?.trim() || highlight;
  const heading = search ? `Results for “${search}” in ${displayCity}` : `${title} ${displayCity}`.trim();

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
          initialCity={city || ''}
          initialFeatured={featured}
          initialPgAudience={pgAudience}
          initialPgGender={pgGender}
          initialPgRoomType={pgRoomType}
          initialPgFoodOption={pgFoodOption}
          initialSort={sort}
          initialSearch={search || ''}
          heading={heading}
        />
      </main>
      <Footer />
    </>
  );
}
