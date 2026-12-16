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
      lookingType={3}
      activeCategory="3"
      badge="Agri & Farmhouses"
      title="Agricultural Land & Farmhouses in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Agricultural Land & Farmhouses' },
      ]}
      basePath="/properties/agricultural-land"
    />
  );
}
