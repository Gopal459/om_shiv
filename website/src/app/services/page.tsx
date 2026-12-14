import React from 'react';
import type { Metadata } from 'next';
import { Calculator, FileCheck2, Landmark } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { InquiryForm } from '@/components/InquiryForm';
import { PageHeroBanner } from '@/components/PageHeroBanner';

export const metadata: Metadata = {
  title: 'Real Estate Services — Home Loan, Legal & Valuation',
  description:
    'End-to-end real estate services in Alwar: Home Loan Assistance, Legal & RERA Verification, and Property Valuation.',
  alternates: { canonical: '/services' },
};

const SERVICES = [
  {
    id: 'loan',
    title: 'Home Loan Assistance',
    desc: 'Fast-track home & plot loan approvals from SBI, HDFC, ICICI, and Axis Bank with minimal paperwork.',
    icon: Landmark,
  },
  {
    id: 'legal',
    title: 'Legal & RERA Assistance',
    desc: 'Complete title search, 90B / UIT patta verification, sale deed drafting, and registry support in Alwar.',
    icon: FileCheck2,
  },
  {
    id: 'valuation',
    title: 'Property Valuation',
    desc: 'Accurate fair-market valuation for residential homes, industrial sheds, and commercial plots.',
    icon: Calculator,
  },
];

export default function ServicesPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Services' }]}
          badge="End-to-End Property Support"
          title="Propira"
          highlight="Real Estate Services"
          subtitle="From Home Loan sanction and 90B / UIT Legal verification to accurate property valuation — our Alwar specialists support every step."
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10">

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {SERVICES.map((srv, idx) => {
              const Icon = srv.icon;
              const delays = ['', 'delay-75', 'delay-150'];
              return (
                <div
                  key={srv.id}
                  id={srv.id}
                  className={`animate-fade-up ${delays[idx % 3]} group bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300`}
                >
                  <div className="w-12 h-12 rounded-xl bg-[#D7191F]/10 text-[#D7191F] group-hover:bg-[#D7191F] group-hover:text-white group-hover:scale-110 transition-all duration-300 flex items-center justify-center mb-4">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900">{srv.title}</h2>
                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">{srv.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="max-w-2xl mx-auto">
            <InquiryForm
              mode="service"
              defaultInquiryType="SERVICE_LOAN"
              title="Request a Service Consultation"
              subtitle="Tell us what you need — Home Loan, Legal Verification, or Property Valuation."
            />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
