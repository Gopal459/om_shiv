import React from 'react';
import type { Metadata } from 'next';
import { PropertiesListingView } from '@/components/PropertiesListingView';

export const metadata: Metadata = {
  title: 'PG & Co-Living in Alwar — Boys, Girls & Working Professionals',
  description:
    'Browse verified PG accommodations and co-living spaces for boys, girls, students, and working professionals in Alwar.',
  alternates: { canonical: '/pg' },
};

export default async function PgPropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>;
}) {
  const sp = await searchParams;
  return (
    <PropertiesListingView
      propertyType={3}
      search={sp.search}
      activeType="pg"
      badge="PG & Co-Living"
      title="PG & Co-Living Spaces in"
      highlight="Alwar"
      breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'PG / Co-Living' }]}
      basePath="/pg"
    />
  );
}
