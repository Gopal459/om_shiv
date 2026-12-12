'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen } from 'lucide-react';

export function FloatingDocsAIButton() {
  const pathname = usePathname();
  if (pathname === '/docs-ai') return null;

  return (
    <Link
      href="/docs-ai"
      aria-label="Open Property & RERA Guide"
      className="hidden md:inline-flex fixed bottom-36 right-5 z-40 items-center gap-2 rounded-full border border-indigo-200 bg-white/95 px-3.5 py-2 text-xs font-bold text-indigo-700 shadow-lg backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-indigo-400 hover:bg-indigo-700 hover:text-white"
    >
      <BookOpen className="h-4 w-4" />
      <span>Ask Property Guide</span>
    </Link>
  );
}
