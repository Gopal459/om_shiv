import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Featured Properties in Alwar | AlwarMap.com',
  description: 'Handpicked exclusive and verified properties for sale and rent in Alwar.',
};

export default function FeaturedPropertiesPage() {
  return (
    <PropertiesListingView
      featured
      badge="Exclusive Featured"
      title="Featured Properties in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Featured' },
      ]}
      basePath="/properties/featured"
    />
  );
}
