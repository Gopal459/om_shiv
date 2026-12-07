import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Commercial Properties in Alwar — Shops, Showrooms & Offices | AlwarMap.com',
  description: 'Explore verified commercial shops, showrooms, and office spaces in Alwar.',
};

export default function CommercialPropertiesPage() {
  return (
    <PropertiesListingView
      lookingType={2}
      activeCategory="2"
      badge="Commercial"
      title="Commercial Spaces in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Commercial' },
      ]}
      basePath="/properties/commercial"
    />
  );
}
