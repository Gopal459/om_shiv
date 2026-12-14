import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PropertiesListingView } from '@/components/PropertiesListingView';
import { PG_CATEGORY_PRESETS } from '@/lib/seoRoutes';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const preset = PG_CATEGORY_PRESETS[slug];
  if (!preset) return { title: 'PG & Co-Living in Alwar' };
  return {
    title: preset.metaTitle,
    description: preset.metaDescription,
    alternates: { canonical: `/pg/${slug}` },
    openGraph: {
      title: preset.metaTitle,
      description: preset.metaDescription,
      url: `/pg/${slug}`,
      images: [{ url: '/images/hero-alwar-palace.jpg', alt: preset.metaTitle }],
    },
  };
}

export default async function PgCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ search?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const preset = PG_CATEGORY_PRESETS[slug];
  if (!preset) notFound();

  return (
    <PropertiesListingView
      propertyType={preset.propertyType}
      pgAudience={preset.pgAudience}
      search={sp.search}
      activeType={preset.activeType}
      badge={preset.badge}
      title={preset.title}
      highlight={preset.highlight}
      breadcrumbs={preset.breadcrumbs}
      basePath={preset.basePath}
    />
  );
}
