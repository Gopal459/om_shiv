import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Residential Properties in Alwar — Flats, Houses & Villas | AlwarMap.com',
  description: 'Browse verified residential flats, apartments, independent houses, and villas in Alwar.',
};

export default function ResidentialPropertiesPage() {
  return (
    <PropertiesListingView
      lookingType={1}
      activeCategory="1"
      badge="Residential"
      title="Residential Properties in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Residential' },
      ]}
      basePath="/properties/residential"
    />
  );
}
