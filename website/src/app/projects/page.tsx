import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BedDouble, CheckCircle2, MapPin, Maximize2 } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CtaBanner } from '@/components/CtaBanner';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { SafeImg } from '@/components/SafeImg';
import { fetchPublicProjects } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Trending & New Launch Projects in Alwar',
  description:
    'Explore top RERA-registered residential and commercial projects in Alwar, RIICO, Mannaka, Tapukara, Neemrana, and Bhiwadi.',
  alternates: { canonical: '/projects' },
};

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>;
}) {
  const sp = await searchParams;
  const projects = await fetchPublicProjects(sp.search);

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Projects' }]}
          badge="RERA & UIT Approved Townships"
          title="Trending"
          highlight="Projects"
          titleSuffix="in Alwar"
          subtitle="Verified new launches, ready-to-move apartments, and plotted townships across RIICO, Mannaka, Tapukara, and Neemrana."
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((proj, idx) => {
            const delays = ['', 'delay-75', 'delay-150'];
            return (
              <article
                key={proj.id}
                className={`animate-fade-up ${delays[idx % 3]} group bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 flex flex-col`}
              >
                <div className="relative h-48 bg-slate-100 overflow-hidden">
                  <SafeImg
                    src={proj.imageUrl}
                    fallbackSrc="/images/prop-apartment.svg"
                    alt={proj.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-md bg-[#D7191F] text-white text-xs font-bold">
                  {proj.badge}
                </span>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-bold text-[#D7191F]">{proj.startingPrice}</div>
                  <h2 className="mt-1 text-lg font-extrabold text-slate-900">{proj.name}</h2>
                  <p className="mt-1 text-xs text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#D7191F]" />
                    {proj.locality}
                  </p>
                  <p className="mt-3 text-xs text-slate-600 leading-relaxed">{proj.description}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <BedDouble className="w-3.5 h-3.5 text-slate-400" />
                    {proj.config}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                    {proj.areaRange}
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {proj.statusText}
                  </span>
                </div>
                <Link
                  href={`/projects/${proj.slug}`}
                  className="mt-4 block w-full text-center py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold transition-colors"
                >
                  View Floor Plans &amp; Brochure
                </Link>
              </div>
            </article>
            );
          })}
        </div>

        <CtaBanner />
      </main>
      <Footer />
    </>
  );
}
