import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { HeroSearch } from '@/components/HeroSearch';
import { CategoryGrid } from '@/components/CategoryGrid';
import { TrendingProjectsCarousel } from '@/components/TrendingProjectsCarousel';
import { PropertyCarouselSection } from '@/components/PropertyCarouselSection';
import { FacilitiesSection } from '@/components/FacilitiesSection';
import { WhyChooseSection } from '@/components/WhyChooseSection';
import { TestimonialsSection } from '@/components/TestimonialsSection';
import { BlogsSection } from '@/components/BlogsSection';
import { CtaBanner } from '@/components/CtaBanner';
import {
  fetchPublicBlogs,
  fetchPublicProjects,
  fetchPublicProperties,
  fetchPublicTestimonials,
} from '@/lib/api';
import { DUMMY_FEATURED_PROPERTIES, DUMMY_LATEST_PROPERTIES } from '@/data/dummyData';

export const metadata: Metadata = {
  title: "AlwarMap.com — Find, Buy, Rent & Invest Properties in Alwar",
  description:
    "Alwar's Trusted Property Platform. Explore verified villas, 2/3 BHK flats, residential plots, commercial shops, and trending projects in Alwar, Tapukara, RIICO & Neemrana.",
};

export default async function HomePage() {
  const [projects, featuredProps, latestProps, testimonials, blogs] = await Promise.all([
    fetchPublicProjects(),
    fetchPublicProperties({ featured: true, limit: 8 }),
    fetchPublicProperties({ limit: 8 }),
    fetchPublicTestimonials(),
    fetchPublicBlogs(5),
  ]);

  const featuredList = featuredProps.length > 0 ? featuredProps : DUMMY_FEATURED_PROPERTIES;
  const latestList = latestProps.length > 0 ? latestProps : DUMMY_LATEST_PROPERTIES;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name: 'AlwarMap.com',
    url: 'https://alwarmap.com',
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
        <HeroSearch />
        <CategoryGrid />
        <TrendingProjectsCarousel projects={projects} />
        <PropertyCarouselSection
          titlePrefix="Featured Properties in"
          titleHighlight="Alwar"
          viewAllLabel="View All Properties"
          viewAllHref="/properties?featured=1"
          properties={featuredList}
        />
        <PropertyCarouselSection
          titlePrefix="Latest Properties in"
          titleHighlight="Alwar"
          viewAllLabel="View All Latest Properties"
          viewAllHref="/properties"
          properties={latestList}
        />
        <FacilitiesSection />
        <WhyChooseSection />
        <TestimonialsSection testimonials={testimonials} />
        <BlogsSection blogs={blogs} />
        <CtaBanner />
      </main>
      <Footer />
    </>
  );
}
