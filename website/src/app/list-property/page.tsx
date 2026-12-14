import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PostPropertyWizard } from '@/components/PostPropertyWizard';

export const metadata: Metadata = {
  title: 'List Your Property on Propira.com',
  description:
    'Sell or rent your flat, villa, plot, shop, warehouse, or PG in Alwar fast. Reach thousands of verified buyers and tenants.',
  alternates: { canonical: '/list-property' },
};

export default function ListPropertyPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <PostPropertyWizard />
        </section>
      </main>
      <Footer />
    </>
  );
}
