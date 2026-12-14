import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'Industrial Properties & RIICO Warehouses in Alwar',
  description: 'Find verified industrial plots, factories, sheds, and warehouses in Alwar & RIICO.',
  alternates: { canonical: '/properties/industrial' },
};

export default function IndustrialPropertiesPage() {
  return (
    <PropertiesListingView
      lookingType={4}
      activeCategory="4"
      badge="Industrial & RIICO"
      title="Industrial & RIICO Spaces in"
      highlight="Alwar"
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Properties', href: '/properties' },
        { label: 'Industrial' },
      ]}
      basePath="/properties/industrial"
    />
  );
}
