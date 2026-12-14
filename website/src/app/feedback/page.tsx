import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { FeedbackWizard } from '@/components/FeedbackWizard';

export const metadata: Metadata = {
  title: 'Feedback — Share Your Experience on Propira.com',
  description:
    'Rate your experience on Propira.com and help us improve our property search and advisory services in Alwar.',
  alternates: { canonical: '/feedback' },
};

export default function FeedbackPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Feedback' }]}
          badge="Your Voice Matters"
          title="Share Your"
          highlight="Feedback"
          subtitle="Tell us how your property search experience on Propira.com has been."
        />

        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
          <FeedbackWizard />
        </section>
      </main>
      <Footer />
    </>
  );
}
