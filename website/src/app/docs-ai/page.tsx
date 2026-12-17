import React from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AIDocumentAdvisor } from '@/components/AIDocumentAdvisor';

export const metadata = {
  title: 'Property & RERA Guide',
  description:
    'Get instant answers on Rajasthan RERA rules, property documentation, and buyer/seller guidelines.',
  alternates: { canonical: '/docs-ai' },
};

export default function DocsAIPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F8]">
      <Navbar />

      {/* T2: Clean, direct AI Guide without long introductory paragraph */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-4 sm:px-6 sm:py-6">
        <h1 className="sr-only">Propira Property &amp; RERA Guide</h1>
        <AIDocumentAdvisor />
      </main>

      <Footer />
    </div>
  );
}
