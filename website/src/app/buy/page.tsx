import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Buy Properties in Alwar — Flats, Villas, Plots & Commercial',
  description:
    'Explore verified residential flats, independent villas, plots, and commercial properties for sale in Alwar.',
  alternates: { canonical: '/buy' },
};

export default async function BuyPropertiesPage({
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
      propertyType={2}
      lookingType={lookingTypes.length === 1 ? lookingTypes[0] : undefined}
      lookingTypes={lookingTypes.length > 0 ? lookingTypes : undefined}
      lookingSubcatType={lookingSubcatTypes.length === 1 ? lookingSubcatTypes[0] : undefined}
      lookingSubcatTypes={lookingSubcatTypes.length > 0 ? lookingSubcatTypes : undefined}
      city={sp.city}
      search={sp.search}
      activeType="buy"
      badge="Buy Properties"
      title="Properties for Sale in"
      highlight="Alwar"
      breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Buy' }]}
      basePath="/buy"
    />
  );
}
