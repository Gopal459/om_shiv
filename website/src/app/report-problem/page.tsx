import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { ReportProblemForm } from '@/components/ReportProblemForm';

export const metadata: Metadata = {
  title: 'Report A Problem — AlwarMap.com',
  description:
    'Report any listing inaccuracy, sold property, pricing mismatch, or website issue to AlwarMap.com.',
};

export default function ReportProblemPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Report A Problem' }]}
          badge="Quality & Trust Assurance"
          title="Report a"
          highlight="Problem"
          subtitle="Spotted incorrect property details, a sold listing still online, or a technical issue? Let us know and our verification team will fix it fast."
        />

        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
          <ReportProblemForm />
        </section>
      </main>
      <Footer />
    </>
  );
}
