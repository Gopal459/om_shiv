import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { FaqsAccordionClient, type PublicFaqItem } from '@/components/FaqsAccordionClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Frequently Asked Questions (FAQs) | Propira.com',
  description:
    'Answers to common questions about verified properties, posting listings, requirement alerts, home loans, and legal services on Propira.com.',
  alternates: {
    canonical: '/faqs',
  },
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://127.0.0.1:8000';

async function fetchPublicFaqs(): Promise<PublicFaqItem[]> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/faqs`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}

export default async function FaqsPage() {
  const faqs = await fetchPublicFaqs();

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <section className="bg-gradient-to-r from-[#1E1E1E] via-[#3A3A3A] to-[#D7191F] text-white py-12">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-white/15 text-[11px] font-extrabold uppercase tracking-wider">
              Help Center
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold">
              Frequently Asked Questions
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl mx-auto">
              Everything you need to know about buying, selling, renting, and verifying properties in Alwar on Propira.
            </p>
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
          <FaqsAccordionClient faqs={faqs} />
        </section>
      </main>
      <Footer />
    </>
  );
}
