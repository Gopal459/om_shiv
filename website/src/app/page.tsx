import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { HomeInteractiveFeed } from '@/components/HomeInteractiveFeed';
import { TrustStrip } from '@/components/TrustStrip';
import { FacilitiesSection } from '@/components/FacilitiesSection';
import { CtaBanner } from '@/components/CtaBanner';
import { HomeBlogsSection } from '@/components/HomeBlogsSection';
import {
  fetchPublicAdBanners,
  fetchPublicBlogs,
  fetchPublicProjects,
  fetchPublicProperties,
} from '@/lib/api';
import { DUMMY_FEATURED_PROPERTIES, DUMMY_LATEST_PROPERTIES } from '@/data/dummyData';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Propira.com — Find, Buy, Rent & Invest Properties in Alwar',
  description:
    "Alwar's Trusted Property Platform. Explore verified villas, 2/3 BHK flats, residential plots, commercial shops, and trending projects in Alwar, Tapukara, RIICO & Neemrana.",
  alternates: { canonical: '/' },
};

export default async function HomePage() {
  const [projects, buyFeaturedRaw, buyLatestRaw, rentLatestRaw, pgLatestRaw, latestBlogs, adBanners] = await Promise.all([
    fetchPublicProjects(),
    fetchPublicProperties({ featured: true, sort: 'newest', limit: 8 }),
    fetchPublicProperties({ property_type: 2, sort: 'newest', limit: 16 }),
    fetchPublicProperties({ property_type: 1, sort: 'newest', limit: 10 }),
    fetchPublicProperties({ property_type: 3, sort: 'newest', limit: 10 }),
    fetchPublicBlogs(3),
    fetchPublicAdBanners(),
  ]);

  const buyFeatured =
    buyFeaturedRaw.length > 0 ? buyFeaturedRaw : DUMMY_FEATURED_PROPERTIES;
  const featuredIds = new Set(buyFeatured.map((p) => p.property_id));
  const buyLatestDeduped = buyLatestRaw
    .filter((p) => !featuredIds.has(p.property_id))
    .slice(0, 10);
  const buyLatest =
    buyLatestDeduped.length > 0
      ? buyLatestDeduped
      : buyLatestRaw.length > 0
        ? buyLatestRaw.slice(0, 10)
        : DUMMY_LATEST_PROPERTIES;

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
        {/* 1–4. Hero Search + Advertising Banners + Tab-Aware Purpose-Separated Carousels & Projects */}
        <HomeInteractiveFeed
          buyFeatured={buyFeatured}
          buyLatest={buyLatest}
          rentLatest={rentLatestRaw}
          pgLatest={pgLatestRaw}
          projects={projects}
          adBanners={adBanners}
        />

        {/* 5. Trust strip */}
        <TrustStrip />

        {/* 6. Post property banner */}
        <CtaBanner />

        {/* 7. Facilities for Property */}
        <FacilitiesSection />

        {/* 8. Latest Blogs & Insights */}
        <HomeBlogsSection blogs={latestBlogs} />
      </main>
      <Footer />
    </>
  );
}
