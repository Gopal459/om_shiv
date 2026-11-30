import React from 'react';
import type { Metadata } from 'next';
import { CheckCircle2, ShieldCheck, TrendingUp } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { InquiryForm } from '@/components/InquiryForm';
import { PageHeroBanner } from '@/components/PageHeroBanner';

export const metadata: Metadata = {
  title: 'List Your Property on AlwarMap.com',
  description:
    'Sell or rent your flat, villa, plot, shop, or warehouse in Alwar fast. Reach thousands of verified buyers and tenants.',
};

export default function ListPropertyPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'List Your Property' }]}
          badge="100% Free Property Listing"
          title="List Your Property on"
          highlight="AlwarMap.com"
          subtitle="Reach 2,500+ active buyers, tenants, and investors across Alwar, Tapukara, RIICO, Neemrana, and Bhiwadi."
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <h2 className="text-2xl font-extrabold text-slate-900 leading-tight">
              Why List With <span className="text-[#291BB0]">AlwarMap.com?</span>
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Get verified buyer and tenant inquiries with zero middleman confusion and dedicated
              relationship manager support.
            </p>
            <div className="space-y-3 pt-2">
              {[
                { icon: ShieldCheck, text: '100% verified buyer & tenant leads' },
                { icon: TrendingUp, text: 'Featured placement in Alwar search results' },
                { icon: CheckCircle2, text: 'Dedicated relationship manager for site visits' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.text} className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                    <Icon className="w-5 h-5 text-[#F04B42] shrink-0" />
                    <span>{item.text}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7">
            <InquiryForm
              mode="list_property"
              title="Submit Property Details"
              subtitle="Our AlwarMap verification desk will review and publish your listing within 24 hours."
            />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
