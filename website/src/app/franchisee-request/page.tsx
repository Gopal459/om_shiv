import React from 'react';
import type { Metadata } from 'next';
import { Award, Building2, FileBadge2 } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { FranchiseeRequestForm } from '@/components/FranchiseeRequestForm';

export const metadata: Metadata = {
  title: 'Franchisee Request — Partner with AlwarMap.com',
  description:
    'Become an authorized AlwarMap.com real estate franchisee partner in Alwar, Tapukara, RIICO, Neemrana, or Bhiwadi.',
};

const ELIGIBILITY_CARDS = [
  {
    title: 'Firm Registration',
    desc: 'RERA No. / Registered Firm / Company Pvt. Ltd. / LLP',
    icon: FileBadge2,
    iconBg: 'bg-amber-50 text-amber-600',
  },
  {
    title: 'Experience',
    desc: 'Minimum 5 Years of real estate experience',
    icon: Award,
    iconBg: 'bg-[#F04B42]/10 text-[#F04B42]',
  },
  {
    title: 'Office Setup',
    desc: 'Proper Office setup for last 5 Years',
    icon: Building2,
    iconBg: 'bg-[#291BB0]/10 text-[#291BB0]',
  },
];

export default function FranchiseeRequestPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Franchisee Request' }]}
          badge="Authorized Partner Program"
          title="Become an"
          highlight="AlwarMap.com"
          titleSuffix="Franchisee"
          subtitle="Grow your real estate business with verified property inventory, CRM technology, and high-intent buyer leads across Alwar & NCR."
        />

        {/* 3 Eligibility Cards */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 -mt-8 relative z-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {ELIGIBILITY_CARDS.map((card, idx) => {
              const Icon = card.icon;
              const delays = ['', 'delay-75', 'delay-150'];
              return (
                <div
                  key={card.title}
                  className={`animate-fade-up ${delays[idx % 3]} group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-md hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 flex items-center gap-4`}
                >
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-300 ${card.iconBg}`}
                  >
                    <Icon className="w-7 h-7" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">{card.title}</h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{card.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Application Form */}
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
          <FranchiseeRequestForm />
        </section>
      </main>
      <Footer />
    </>
  );
}
