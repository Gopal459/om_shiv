import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Award,
  Building2,
  CheckCircle2,
  Compass,
  Headphones,
  MapPin,
  ShieldCheck,
  Smile,
  Users,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CtaBanner } from '@/components/CtaBanner';

export const metadata: Metadata = {
  title: 'About AlwarMap.com — Alwar’s Trusted Real Estate Platform',
  description:
    'Learn about AlwarMap.com, our mission to bring 100% verified residential, commercial, plot, and industrial property listings across Alwar, Tapukara, RIICO, and Neemrana.',
};

const STATS = [
  { value: '5,000+', label: 'Verified Listings', icon: Building2, color: 'text-[#291BB0]' },
  { value: '2,500+', label: 'Happy Customers', icon: Smile, color: 'text-[#F04B42]' },
  { value: '100+', label: 'Projects Listed', icon: Award, color: 'text-[#291BB0]' },
  { value: '20+', label: 'Prime Localities', icon: MapPin, color: 'text-[#F04B42]' },
];

const PILLARS = [
  {
    title: '100% Verified Properties',
    desc: 'Every flat, villa, plot, and commercial showroom undergoes physical and document checks before going live.',
    icon: ShieldCheck,
  },
  {
    title: 'Hyper-Local Alwar Expertise',
    desc: 'Deep knowledge of UIT sectors, 90B land conversion, RIICO industrial zones, and Alwar Bypass growth corridors.',
    icon: Compass,
  },
  {
    title: 'Transparent Pricing',
    desc: 'Direct owner and developer price discovery with zero hidden surprises during negotiation.',
    icon: Users,
  },
  {
    title: 'End-to-End Closing Support',
    desc: 'From your first site visit to bank loan sanction, legal verification, and final registry.',
    icon: Headphones,
  },
];

const LOCALITIES = [
  'Scheme No. 3',
  'Vaishali Nagar',
  'Mannaka',
  'RIICO Industrial Area',
  'Tapukara',
  'Neemrana',
  'Bhiwadi',
  'Matsya Industrial Area',
  'Tijara Road',
  'Alwar Bypass',
  'Motidungri',
  'Road No. 2',
];

export default function AboutPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB]">
        {/* Hero Banner */}
        <section className="relative overflow-hidden bg-[#150D5E] text-white">
          <img
            src="/images/hero-alwar-palace.jpg"
            alt="Alwar City Heritage"
            className="absolute inset-0 w-full h-full object-cover opacity-25"
          />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-20 animate-fade-up">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-semibold text-indigo-200 mb-3">
              <Link href="/" className="hover:text-[#F04B42] transition-colors">Home</Link>
              <span>/</span>
              <span className="text-white">About Us</span>
            </nav>
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-bold text-indigo-100">
              <Compass className="w-3.5 h-3.5 text-[#F04B42]" />
              About AlwarMap.com
            </span>
            <h1 className="mt-4 text-3xl sm:text-5xl font-extrabold leading-tight max-w-3xl">
              Making Real Estate in <span className="text-[#F04B42]">Alwar</span> Simple,
              Transparent &amp; Verified
            </h1>
            <p className="mt-4 text-sm sm:text-base text-indigo-100/90 max-w-2xl leading-relaxed">
              AlwarMap.com is Alwar&apos;s dedicated property discovery and advisory platform —
              connecting home buyers, tenants, investors, and property owners across residential,
              commercial, plotted, and industrial real estate.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/properties"
                className="px-5 py-2.5 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-xs sm:text-sm font-bold shadow-md transition-colors"
              >
                Explore Verified Properties
              </Link>
              <Link
                href="/contact"
                className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs sm:text-sm font-bold transition-colors"
              >
                Talk to Our Team
              </Link>
            </div>
          </div>
        </section>

        {/* Stats Strip */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-8 relative z-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {STATS.map((st, idx) => {
              const Icon = st.icon;
              const delays = ['', 'delay-75', 'delay-150', 'delay-225'];
              return (
                <div
                  key={st.label}
                  className={`animate-fade-up ${delays[idx % 4]} bg-white rounded-2xl border border-slate-200/80 p-5 shadow-md hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 flex items-center gap-4 group`}
                >
                  <div className="w-12 h-12 rounded-xl bg-[#F5F6FB] group-hover:scale-110 transition-transform duration-300 flex items-center justify-center shrink-0">
                    <Icon className={`w-6 h-6 ${st.color}`} />
                  </div>
                  <div>
                    <div className="text-2xl font-extrabold text-slate-900">{st.value}</div>
                    <div className="text-xs font-semibold text-slate-500">{st.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Story & Vision */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-3xl overflow-hidden shadow-lg border border-slate-200 bg-white">
                <img
                  src="/images/why-choose-chhatri.svg"
                  alt="Alwar Heritage"
                  className="w-full h-72 sm:h-80 object-cover"
                />
              </div>
            </div>
            <div className="lg:col-span-7 space-y-5">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#F04B42]">
                Our Mission
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Built Exclusively for Alwar&apos;s Fast-Growing Property Market
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Whether you are searching for a family villa in Scheme No. 3, a rental apartment
                near Tapukara, a residential plot on Alwar Bypass, or an industrial shed in MIA,
                finding trustworthy information shouldn&apos;t require endless phone calls.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {PILLARS.map((item, idx) => {
                  const Icon = item.icon;
                  const delays = ['', 'delay-75', 'delay-150', 'delay-225'];
                  return (
                    <div
                      key={item.title}
                      className={`animate-fade-up ${delays[idx % 4]} group bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300`}
                    >
                      <div className="flex items-center gap-2.5 mb-2">
                        <div className="w-9 h-9 rounded-lg bg-[#291BB0]/10 text-[#291BB0] group-hover:bg-[#291BB0] group-hover:text-white transition-colors duration-300 flex items-center justify-center">
                          <Icon className="w-4 h-4" />
                        </div>
                        <h3 className="text-sm font-extrabold text-slate-900">{item.title}</h3>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Localities Covered */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-10">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Prime Localities We Cover in <span className="text-[#291BB0]">Alwar</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any locality to explore active verified properties
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {LOCALITIES.map((loc) => (
                <Link
                  key={loc}
                  href={`/properties/location/${loc.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F5F6FB] hover:bg-[#291BB0] text-xs font-bold text-slate-700 hover:text-white transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#F04B42]" />
                  {loc}
                </Link>
              ))}
            </div>
          </div>
        </section>

        <CtaBanner />
      </main>
      <Footer />
    </>
  );
}
