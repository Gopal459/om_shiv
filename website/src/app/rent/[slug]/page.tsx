import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PropertiesListingView } from '@/components/PropertiesListingView';
import { RENT_CATEGORY_PRESETS } from '@/lib/seoRoutes';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const preset = RENT_CATEGORY_PRESETS[slug];
  if (!preset) return { title: 'Properties for Rent in Alwar | Propira.com' };
  return {
    title: preset.metaTitle,
    description: preset.metaDescription,
    alternates: { canonical: `/rent/${slug}` },
    openGraph: {
      title: preset.metaTitle,
      description: preset.metaDescription,
      url: `/rent/${slug}`,
      images: [{ url: '/images/hero-alwar-palace.jpg', alt: preset.metaTitle }],
    },
  };
}

export default async function RentCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ search?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const preset = RENT_CATEGORY_PRESETS[slug];
  if (!preset) notFound();

  return (
    <PropertiesListingView
      propertyType={preset.propertyType}
      lookingType={preset.lookingType}
      lookingSubcatType={preset.lookingSubcatType}
      search={sp.search}
      activeType={preset.activeType}
      activeCategory={preset.activeCategory}
      activeSubcat={preset.activeSubcat}
      badge={preset.badge}
      title={preset.title}
      highlight={preset.highlight}
      breadcrumbs={preset.breadcrumbs}
      basePath={preset.basePath}
    />
  );
}
