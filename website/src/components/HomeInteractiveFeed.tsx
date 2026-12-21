'use client';

import React, { useState } from 'react';
import type { PublicProject, PublicProperty } from '@/types/website';
import { HeroSearch, type HeroSearchTab } from '@/components/HeroSearch';
import { CategoryGrid } from '@/components/CategoryGrid';
import { PropertyCarouselSection } from '@/components/PropertyCarouselSection';
import { TrendingProjectsCarousel } from '@/components/TrendingProjectsCarousel';

interface HomeInteractiveFeedProps {
  buyFeatured: PublicProperty[];
  buyLatest: PublicProperty[];
  rentLatest: PublicProperty[];
  pgLatest: PublicProperty[];
  projects: PublicProject[];
}

export const HomeInteractiveFeed: React.FC<HomeInteractiveFeedProps> = ({
  buyFeatured,
  buyLatest,
  rentLatest,
  pgLatest,
  projects,
}) => {
  const [activeTab, setActiveTab] = useState<HeroSearchTab>('buy');

  // Deduplicated homepage properties for instant 3D Map View modal launch
  const mapProperties = React.useMemo(() => {
    const seen = new Set<number>();
    const all: PublicProperty[] = [];
    for (const p of [...buyFeatured, ...buyLatest, ...rentLatest, ...pgLatest]) {
      if (!seen.has(p.property_id)) {
        seen.add(p.property_id);
        all.push(p);
      }
    }
    return all;
  }, [buyFeatured, buyLatest, rentLatest, pgLatest]);

  return (
    <>
      {/* 1. Hero with Search Tabs (Buy / Rent / PG / Projects) */}
      <HeroSearch
        activeTab={activeTab}
        onTabChange={setActiveTab}
        initialMapProperties={mapProperties}
      />

      {/* 2. Category Tiles */}
      <CategoryGrid />

      {/* 3. Tab-Aware, Purpose-Separated Carousels (Zero Sale/Rent/PG Mixing, Zero Duplicates) */}
      {activeTab === 'rent' ? (
        <>
          {rentLatest.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="Homes for"
              titleHighlight="Rent in Alwar"
              viewAllLabel="View All Rentals"
              viewAllHref="/rent"
              properties={rentLatest}
            />
          )}
          {pgLatest.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="PG &"
              titleHighlight="Co-Living"
              viewAllLabel="View All PGs"
              viewAllHref="/pg"
              properties={pgLatest}
            />
          )}
        </>
      ) : activeTab === 'pg' ? (
        <>
          {pgLatest.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="PG &"
              titleHighlight="Co-Living in Alwar"
              viewAllLabel="View All PGs"
              viewAllHref="/pg"
              properties={pgLatest}
            />
          )}
          {rentLatest.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="Homes for"
              titleHighlight="Rent"
              viewAllLabel="View All Rentals"
              viewAllHref="/rent"
              properties={rentLatest}
            />
          )}
        </>
      ) : activeTab === 'projects' ? (
        <>
          <TrendingProjectsCarousel projects={projects} />
          {buyFeatured.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="Featured"
              titleHighlight="For Sale"
              viewAllLabel="View All"
              viewAllHref="/buy?featured=1"
              properties={buyFeatured}
            />
          )}
        </>
      ) : (
        <>
          {/* Default Homepage Order: Top Projects slider → Trending → Sale → Rent (→ PG) */}
          <TrendingProjectsCarousel projects={projects} />

          {buyFeatured.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="Trending"
              titleHighlight="Properties"
              viewAllLabel="View All"
              viewAllHref="/buy?featured=1"
              properties={buyFeatured}
            />
          )}

          {buyLatest.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="Properties for"
              titleHighlight="Sale"
              viewAllLabel="View All Sale"
              viewAllHref="/buy?sort=newest"
              properties={buyLatest}
            />
          )}

          {rentLatest.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="Homes for"
              titleHighlight="Rent"
              viewAllLabel="View All Rentals"
              viewAllHref="/rent"
              properties={rentLatest}
            />
          )}

          {pgLatest.length > 0 && (
            <PropertyCarouselSection
              titlePrefix="PG &"
              titleHighlight="Co-Living"
              viewAllLabel="View All PGs"
              viewAllHref="/pg"
              properties={pgLatest}
            />
          )}
        </>
      )}
    </>
  );
};
