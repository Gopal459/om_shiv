import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { HeroSearch } from '@/components/HeroSearch';
import { CategoryGrid } from '@/components/CategoryGrid';
import { TrendingProjectsCarousel } from '@/components/TrendingProjectsCarousel';
import { PropertyCarouselSection } from '@/components/PropertyCarouselSection';
import { TrustStrip } from '@/components/TrustStrip';
import { FacilitiesSection } from '@/components/FacilitiesSection';
import { CtaBanner } from '@/components/CtaBanner';
import { fetchPublicProjects, fetchPublicProperties } from '@/lib/api';
import { DUMMY_FEATURED_PROPERTIES, DUMMY_LATEST_PROPERTIES } from '@/data/dummyData';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Propira.com — Find, Buy, Rent & Invest Properties in Alwar',
  description:
    "Alwar's Trusted Property Platform. Explore verified villas, 2/3 BHK flats, residential plots, commercial shops, and trending projects in Alwar, Tapukara, RIICO & Neemrana.",
  alternates: { canonical: '/' },
};

export default async function HomePage() {
  const [projects, featuredProps, latestProps] = await Promise.all([
    fetchPublicProjects(),
    fetchPublicProperties({ featured: true, sort: 'newest', limit: 15 }),
    fetchPublicProperties({ sort: 'newest', limit: 15 }),
  ]);

  const featuredList = featuredProps.length > 0 ? featuredProps : DUMMY_FEATURED_PROPERTIES;
  const newInAlwarList = latestProps.length > 0 ? latestProps : DUMMY_LATEST_PROPERTIES;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name: 'Propira.com',
    url: 'https://Propira.com',
    areaServed: {
      '@type': 'City',
      name: 'Alwar',
      addressRegion: 'Rajasthan',
      addressCountry: 'IN',
    },
    description:
      'Verified residential, commercial, plot, and project listings in Alwar, Tapukara, RIICO, Neemrana, and Bhiwadi.',
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Navbar />
      <main className="flex-1 bg-white">
        {/* 1. Hero with search */}
        <HeroSearch />

        {/* 2. 8 category tiles */}
        <CategoryGrid />

        {/* 3. New in Alwar */}
        <PropertyCarouselSection
          titlePrefix="New in"
          titleHighlight="Alwar"
          viewAllLabel="View All"
          viewAllHref="/properties?sort=newest"
          properties={newInAlwarList}
        />

        {/* 4. Featured Properties */}
        <PropertyCarouselSection
          titlePrefix="Featured"
          titleHighlight="Properties"
          viewAllLabel="View All"
          viewAllHref="/properties/featured"
          properties={featuredList}
        />

        {/* 4. Projects */}
        <TrendingProjectsCarousel projects={projects} />

        {/* 5. Trust strip */}
        <TrustStrip />

        {/* 6. Post property banner */}
        <CtaBanner />

        {/* 7. Facilities for Property */}
        <FacilitiesSection />
      </main>
      <Footer />
    </>
  );
}
