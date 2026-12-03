import React from 'react';
import Link from 'next/link';
import { BookOpen, ChevronRight } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AIDocumentAdvisor } from '@/components/AIDocumentAdvisor';

export const metadata = {
  title: 'Docs & RERA AI Assistant | AlwarMap.com',
  description:
    'Ask questions from AlwarMap verified RERA rules, property documentation, and policy PDFs powered by PGVector RAG.',
};

export default function DocsAIPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6FB]">
      <Navbar />

      {/* Top Banner */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#191265] via-[#291BB0] to-[#3B28CC] py-10 text-white">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-indigo-200">
            <Link href="/" className="hover:text-white transition">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-white font-semibold">Docs &amp; RERA AI</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-indigo-100 backdrop-blur-sm">
            <BookOpen className="h-3.5 w-3.5 text-amber-300" />
            PGVector Knowledge Base
          </div>
          <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight">
            AlwarMap Docs &amp; RERA AI Assistant
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-indigo-100/90">
            Ask anything about Rajasthan RERA rules, property documentation, carpet area, or AlwarMap policies in English, Hindi, or Hinglish.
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
