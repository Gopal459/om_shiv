import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Agricultural Land & Farmhouses in Alwar',
  description: 'Verified agricultural land, farm plots, and farmhouses around Alwar.',
  alternates: { canonical: '/properties/agricultural-land' },
};

export default function AgriculturalLandPropertiesPage() {
  return (
    <PropertiesListingView
      lookingSubcatType={6}
      activeSubcat="6"
      badge="Agricultural Land"
      title="Agricultural Land in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Agricultural Land' },
      ]}
      basePath="/properties/agricultural-land"
    />
  );
}
