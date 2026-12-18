import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Properties for Rent in Alwar — Flats, Shops, Offices & Warehouses',
  description:
    'Find verified 1, 2 & 3 BHK flats, houses, shops, offices, and industrial warehouses for rent in Alwar.',
  alternates: { canonical: '/rent' },
};

export default async function RentPropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    city?: string;
    category?: string;
    subcat?: string;
  }>;
}) {
  const sp = await searchParams;
  const lookingType = Number(sp.category) || undefined;
  const lookingSubcatType = Number(sp.subcat) || undefined;
  return (
    <PropertiesListingView
      propertyType={1}
      lookingType={lookingType}
      lookingSubcatType={lookingSubcatType}
      city={sp.city}
      search={sp.search}
      activeType="rent"
      badge="Rent Properties"
      title="Properties for Rent in"
      highlight="Alwar"
      breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Rent' }]}
      basePath="/rent"
    />
  );
}
