import React from 'react';
import Link from 'next/link';
import { BookOpen, ChevronRight } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AIDocumentAdvisor } from '@/components/AIDocumentAdvisor';

export const metadata = {
  title: 'Property & RERA Guide | Propira.com',
  description:
    'Get instant answers on Rajasthan RERA rules, property documentation, and buyer/seller guidelines.',
};

export default function DocsAIPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F7F7F8]">
      <Navbar />

      {/* Top Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#1E1E1E] via-[#2D2D2D] to-[#4A4A4A] py-10 text-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-indigo-200">
            <Link href="/" className="hover:text-white transition">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-white font-semibold">Property &amp; RERA Guide</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-indigo-100 backdrop-blur-sm">
            <BookOpen className="h-3.5 w-3.5 text-amber-300" />
            Verified Legal &amp; RERA Helpdesk
          </div>
          <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight">
            Propira Property &amp; RERA Guide
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-indigo-100/90">
            Ask anything about Rajasthan RERA rules, property documentation, carpet area, or Propira policies in English, Hindi, or Hinglish.
          </p>
        </div>
      </section>

      {/* Main Chat Container */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <AIDocumentAdvisor />
      </main>

      <Footer />
    </div>
  );
}
