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
  searchParams: Promise<{
    search?: string;
    city?: string;
    pg_gender?: string;
    gender?: string;
    pg_room?: string;
    room?: string;
    pg_food?: string;
    food?: string;
  }>;
}) {
  const sp = await searchParams;
  const pgGender = Number(sp.pg_gender || sp.gender) || undefined;
  const pgRoomType = Number(sp.pg_room || sp.room) || undefined;
  const pgFoodOption = Number(sp.pg_food || sp.food) || undefined;
  return (
    <PropertiesListingView
      propertyType={3}
      city={sp.city}
      search={sp.search}
      pgGender={pgGender}
      pgRoomType={pgRoomType}
      pgFoodOption={pgFoodOption}
      activeType="pg"
      badge="PG & Co-Living"
      title="PG & Co-Living Spaces in"
      highlight="Alwar"
      breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'PG / Co-Living' }]}
      basePath="/pg"
    />
  );
}
