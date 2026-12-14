import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Properties in Alwar — Buy, Rent & PG Listings',
  description:
    'Browse verified flats, villas, residential plots, commercial shops, and warehouses in Alwar, Tapukara, RIICO, Neemrana, and Bhiwadi.',
  alternates: { canonical: '/properties' },
};

interface PropertiesPageProps {
  searchParams: Promise<{
    type?: string;
    category?: string;
    subcat?: string;
    search?: string;
    featured?: string;
    sort?: string;
  }>;
}

export default async function PropertiesPage({ searchParams }: PropertiesPageProps) {
  const sp = await searchParams;
  const propertyType =
    sp.type === 'rent' ? 1 : sp.type === 'buy' ? 2 : sp.type === 'pg' ? 3 : undefined;
  const lookingType = sp.category ? Number(sp.category) : undefined;
  const lookingSubcatType = sp.subcat ? Number(sp.subcat) : undefined;
  const featured = sp.featured === '1';
  const sort =
    sp.sort === 'newest' || sp.sort === 'price_asc' || sp.sort === 'price_desc' || sp.sort === 'featured'
      ? sp.sort
      : undefined;

  return (
    <PropertiesListingView
      propertyType={propertyType}
      lookingType={lookingType}
      lookingSubcatType={lookingSubcatType}
      featured={featured}
      sort={sort}
      search={sp.search}
      activeType={sp.type}
      activeCategory={sp.category}
      activeSubcat={sp.subcat}
    />
  );
}
