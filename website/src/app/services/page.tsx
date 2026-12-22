import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { ServicesInteractiveClient } from '@/components/ServicesInteractiveClient';

export const metadata: Metadata = {
  title: 'Real Estate Services — Home Loan & Property Valuation',
  description:
    'End-to-end real estate services in Alwar: Home Loan Assistance and Property Valuation.',
  alternates: { canonical: '/services' },
};

export default function ServicesPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Services' }]}
          badge="End-to-End Property Support"
          title="Propira"
          highlight="Real Estate Services"
          subtitle="Get expert support with Home Loan Assistance or Property Valuation — select a service below to get started."
        />

        <ServicesInteractiveClient />
      </main>
      <Footer />
    </>
  );
}
