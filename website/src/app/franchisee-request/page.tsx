import React from 'react';
import type { Metadata } from 'next';
import {
  Award,
  Building2,
  CheckCircle2,
  FileBadge2,
  Handshake,
  Headphones,
  MapPin,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { PageHeroBanner } from '@/components/PageHeroBanner';
import { FranchiseeRequestForm } from '@/components/FranchiseeRequestForm';

export const metadata: Metadata = {
  title: 'Franchisee Request — Partner with Propira.com',
  description:
    'Become an authorized Propira.com real estate franchisee partner in Alwar, Tapukara, RIICO, Neemrana, or Bhiwadi.',
  alternates: { canonical: '/franchisee-request' },
};

const ELIGIBILITY_CARDS = [
  {
    step: '01',
    title: 'Firm Registration',
    desc: 'RERA No., Registered Firm, Pvt. Ltd. Company, or LLP.',
    icon: FileBadge2,
    iconBg: 'bg-amber-50 text-amber-600 border-amber-200/70',
  },
  {
    step: '02',
    title: 'Domain Experience',
    desc: 'Minimum 5 years of active real estate & property advisory experience.',
    icon: Award,
    iconBg: 'bg-[#D7191F]/10 text-[#D7191F] border-[#D7191F]/20',
  },
  {
    step: '03',
    title: 'Office Setup',
    desc: 'Established local office infrastructure for the last 5 years.',
    icon: Building2,
    iconBg: 'bg-[#D7191F]/10 text-[#D7191F] border-[#D7191F]/20',
  },
];

const PARTNER_BENEFITS = [
  {
    title: 'Verified Local Inventory',
    desc: 'Direct access to verified residential, commercial, plot, and RIICO industrial listings.',
    icon: ShieldCheck,
  },
  {
    title: 'CRM & Lead Pipeline',
    desc: 'Enterprise Propira CRM access with automated WhatsApp alerts and high-intent buyer leads.',
    icon: TrendingUp,
  },
  {
    title: 'Territory & Brand Power',
    desc: 'Co-branded Propira.com presence with dedicated regional marketing and closure support.',
    icon: Handshake,
  },
];

const COVERAGE_ZONES = ['Alwar City', 'Tapukara', 'Bhiwadi', 'Neemrana', 'RIICO', 'Behror'];

export default function FranchiseeRequestPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        <PageHeroBanner
          breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Franchisee Request' }]}
          badge="Authorized Partner Program"
          title="Become an"
          highlight="Propira.com"
          titleSuffix="Franchisee"
          subtitle="Scale your real estate brokerage with verified Alwar & NCR inventory, enterprise CRM tools, and pre-qualified buyer leads."
        />

        {/* Eligibility Criteria */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {ELIGIBILITY_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="group bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex items-start gap-4"
                >
                  <div
                    className={`w-13 h-13 rounded-2xl border flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform duration-300 p-3 ${card.iconBg}`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Requirement {card.step}
                    </span>
                    <h2 className="text-base font-extrabold text-slate-900 mt-0.5">{card.title}</h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{card.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2-Column Partner Benefits + Application Form */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Partner Benefits & Coverage */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-7 shadow-sm space-y-5">
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-[#D7191F]/10 text-[#D7191F] text-[11px] font-extrabold uppercase tracking-wider">
                    Why Partner With Us
                  </span>
                  <h2 className="mt-3 text-xl font-extrabold text-slate-900">
                    Grow Faster With <span className="text-[#D7191F]">Propira.com</span>
                  </h2>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                    Join Rajasthan&apos;s fastest-growing verified property network and unlock
                    technology-driven deal closures across Alwar &amp; NCR.
                  </p>
                </div>

                <div className="space-y-4">
                  {PARTNER_BENEFITS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-[#F7F7F8] border border-slate-100"
                      >
                        <div className="w-10 h-10 rounded-xl bg-white text-[#D7191F] shadow-xs flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                          <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2.5">
                    <MapPin className="w-3.5 h-3.5 text-[#D7191F]" />
                    Active Franchisee Zones
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {COVERAGE_ZONES.map((zone) => (
                      <span
                        key={zone}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D7191F]/8 text-[#D7191F] text-[11px] font-bold"
                      >
                        <CheckCircle2 className="w-3 h-3 text-[#D7191F]" />
                        {zone}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Direct Partner Desk Card */}
              <div className="rounded-3xl bg-gradient-to-br from-[#1E1E1E] via-[#2D2D2D] to-[#4A4A4A] text-white p-6 shadow-md">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
                    <Headphones className="w-5 h-5 text-[#D7191F]" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                      Partnership Support Desk
                    </p>
                    <h3 className="text-base font-extrabold">Need Franchise Details?</h3>
                  </div>
                </div>
                <p className="mt-3 text-xs text-slate-200/90 leading-relaxed">
                  Submit the form and our Propira expansion team will schedule a 1-on-1 discovery
                  call within 24 business hours.
                </p>
              </div>
            </div>

            {/* Right: Application Form */}
            <div className="lg:col-span-7">
              <FranchiseeRequestForm />
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
