import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { PostPropertyWizard } from '@/components/PostPropertyWizard';

export const metadata: Metadata = {
  title: 'List Your Property on Propira.com',
  description:
    'Sell or rent your flat, villa, plot, shop, warehouse, or PG in Alwar fast. Reach thousands of verified buyers and tenants.',
};

export default function ListPropertyPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'List Your Property' }]}
          badge="100% Free Property Listing"
          title="List Your Property on"
          highlight="Propira.com"
          subtitle="Connect directly with verified buyers and tenants across Alwar, Tapukara, RIICO, Neemrana, and Bhiwadi. Free listing!"
        />

        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
          <PostPropertyWizard />
        </section>
      </main>
      <Footer />
    </>
  );
}
