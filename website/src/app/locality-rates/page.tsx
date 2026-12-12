import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BarChart3, Building2, MapPin } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { fetchPublicLocalityRates, formatInrPrice } from '@/lib/api';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Alwar Colony-Wise Property Rates (₹/Sq.Ft. & ₹/Gaj) | Propira.com',
  description:
    'Live colony-wise average property rates per Sq.Ft. and per Gaj across Alwar, Tijara Road, Scheme No. 1–10, Bhiwadi, Tapukara & Neemrana.',
  alternates: { canonical: '/locality-rates' },
};

export default async function LocalityRatesPage() {
  const rates = await fetchPublicLocalityRates();

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Colony Rates' }]}
          badge="Live Alwar Rate Index"
          title="Alwar Colony-Wise"
          highlight="Property Rates"
          subtitle="Live average price per Sq.Ft. and per Gaj computed from verified active listings across Alwar district."
        />

        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          {rates.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center shadow-sm space-y-3">
              <BarChart3 className="w-10 h-10 text-[#CE0000] mx-auto" />
              <h2 className="text-lg font-extrabold text-slate-900">
                No Active Sale Rate Data Yet
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Colony-wise averages appear automatically as verified Sale listings are published.
              </p>
              <Link
                href="/properties"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#CE0000] text-white text-xs font-bold"
              >
                Browse All Properties <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {rates.map((r) => (
                <div
                  key={r.locality}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#CE0000] shrink-0" />
                        <span>{r.locality}</span>
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 shrink-0">
                        {r.listing_count} {r.listing_count === 1 ? 'listing' : 'listings'}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-xl bg-[#CE0000]/5 border border-[#CE0000]/15">
                        <div className="text-[10px] font-bold text-slate-500 uppercase">Avg / Gaj</div>
                        <div className="text-base font-extrabold text-[#CE0000] mt-0.5">
                          ₹{r.avg_per_gaj.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="text-[10px] font-bold text-slate-500 uppercase">Avg / Sq.Ft.</div>
                        <div className="text-base font-extrabold text-slate-900 mt-0.5">
                          ₹{r.avg_per_sqft.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      {formatInrPrice(r.min_price)}
                      {r.max_price > r.min_price ? ` – ${formatInrPrice(r.max_price)}` : ''}
                    </span>
                    <Link
                      href={`/properties?search=${encodeURIComponent(r.locality)}`}
                      className="inline-flex items-center gap-1 font-bold text-[#CE0000] hover:underline shrink-0"
                    >
                      Explore <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
