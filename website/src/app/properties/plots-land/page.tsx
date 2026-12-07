import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Plots & Land in Alwar — Residential & Commercial Plots | AlwarMap.com',
  description: 'Explore UIT approved residential plots and land for sale or lease in Alwar.',
};

export default function PlotsLandPropertiesPage() {
  return (
    <PropertiesListingView
      lookingSubcatType={3}
      activeSubcat="3"
      badge="Plots & Land"
      title="Plots & Land in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Plots & Land' },
      ]}
      basePath="/properties/plots-land"
    />
  );
}
