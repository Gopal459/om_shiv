import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';
import { unslugifyLocality } from '@/lib/seoRoutes';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locality: string }>;
}): Promise<Metadata> {
  const { locality } = await params;
  const label = unslugifyLocality(locality) || 'Alwar';
  return {
    title: `Properties in ${label}, Alwar | AlwarMap.com`,
    description: `Browse verified flats, houses, plots, shops, and PG listings in ${label}, Alwar.`,
  };
}

export default async function LocationPropertiesPage({
  params,
}: {
  params: Promise<{ locality: string }>;
}) {
  const { locality } = await params;
  const label = unslugifyLocality(locality) || 'Alwar';

  return (
    <PropertiesListingView
      search={label}
      badge={`${label} Listings`}
      title="Properties in"
      highlight={label}
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label },
      ]}
      basePath={`/properties/location/${locality}`}
    />
  );
}
