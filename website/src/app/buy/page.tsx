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
  const lookingType = Number(sp.category) || undefined;
  const lookingSubcatType = Number(sp.subcat) || undefined;
  return (
    <PropertiesListingView
      propertyType={2}
      lookingType={lookingType}
      lookingSubcatType={lookingSubcatType}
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
