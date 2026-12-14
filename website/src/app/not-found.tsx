import React from 'react';
import Link from 'next/link';
import { Home, Search } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

export default function NotFound() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8] flex items-center justify-center px-4 py-16">
        <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200/80 shadow-sm p-8 text-center space-y-5">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-red-50 text-[#D7191F] text-2xl font-bold mx-auto">
            404
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
              Page Not Found
            </h1>
            <p className="text-sm text-slate-600">
              This page or property listing is no longer available or the URL has changed.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link href="/properties" className="btn-primary w-full sm:w-auto">
              <Search className="w-4 h-4" />
              Browse Properties
            </Link>
            <Link href="/" className="btn-secondary w-full sm:w-auto">
              <Home className="w-4 h-4" />
              Back to Home
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
