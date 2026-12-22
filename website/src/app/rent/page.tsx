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
  const parseIds = (raw?: string): number[] =>
    (raw || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
  const lookingTypes = parseIds(sp.category);
  const lookingSubcatTypes = parseIds(sp.subcat);
  return (
    <PropertiesListingView
      propertyType={1}
      lookingType={lookingTypes.length === 1 ? lookingTypes[0] : undefined}
      lookingTypes={lookingTypes.length > 0 ? lookingTypes : undefined}
      lookingSubcatType={lookingSubcatTypes.length === 1 ? lookingSubcatTypes[0] : undefined}
      lookingSubcatTypes={lookingSubcatTypes.length > 0 ? lookingSubcatTypes : undefined}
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
