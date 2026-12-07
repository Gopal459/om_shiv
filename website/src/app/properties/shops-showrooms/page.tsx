import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Shops & Showrooms in Alwar | AlwarMap.com',
  description: 'Explore verified commercial shops and showrooms for sale or rent in Alwar.',
};

export default function ShopsShowroomsPropertiesPage() {
  return (
    <PropertiesListingView
      lookingSubcatType={6}
      activeSubcat="6"
      badge="Shops & Showrooms"
      title="Shops & Showrooms in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Shops & Showrooms' },
      ]}
      basePath="/properties/shops-showrooms"
    />
  );
}
