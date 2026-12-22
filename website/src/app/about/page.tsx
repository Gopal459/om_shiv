import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CheckCircle2,
  Compass,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CtaBanner } from '@/components/CtaBanner';
import { fetchPublicLiveLocalities, fetchPublicSitePage } from '@/lib/api';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'About Propira — Propira Global Private Limited | Alwar Real Estate',
  description:
    'Propira is a real estate services platform owned and operated by Propira Global Private Limited, serving Alwar district, Rajasthan.',
  alternates: { canonical: '/about' },
};

const COMMITMENTS = [
  'All fees and commissions are agreed in writing before work begins.',
  'Payments are made only to the bank account of Propira Global Private Limited, against a proper invoice. We do not accept cash, and no employee, broker or partner may collect money on our behalf unless we confirm it in writing.',
  'We do not offer assured returns, guaranteed appreciation, buy-back schemes or investment pooling of any kind.',
  'We protect your personal data strictly as set out in our Privacy Policy.',
];

const COMPANY_INFO = [
  { label: 'Legal Name', value: 'Propira Global Private Limited' },
  { label: 'Registered Office', value: 'Alwar, Rajasthan, India' },
  { label: 'Email', value: 'support@propira.com', href: 'mailto:support@propira.com' },
  { label: 'Grievance Officer', value: 'grievance@propira.com (www.propira.com/grievance)', href: '/grievance' },
];

const DEFAULT_LOCALITIES = [
  'Scheme No. 1',
  'Scheme No. 2',
  'Scheme No. 3',
  'Scheme No. 4',
  'Scheme No. 5',
  'Scheme No. 6',
  'Scheme No. 7',
  'Scheme No. 8',
  'Scheme No. 9',
  'Scheme No. 10',
  'Shivaji Park',
  'Vaishali Nagar',
  'Kala Kuan',
  'Aravali Vihar',
  'Malviya Nagar',
  'Shastri Nagar',
  'Lajpat Nagar',
  'Surya Nagar',
  'Budh Vihar',
  'Hasan Khan Mewati Nagar',
  'Motidungri',
  'Mannaka',
  'Daudpur',
  'Tijara Road',
  'Alwar Bypass',
  'Jaipur Road',
  'Road No. 2',
  'Station Road',
  'Bhagat Singh Circle',
  'Nangli Circle',
  'RIICO Industrial Area',
  'Matsya Industrial Area',
  'Tapukara',
  'Bhiwadi',
  'Neemrana',
  'Behror',
  'Tijara',
  'Ramgarh',
  'Rajgarh',
  'Kishangarh Bas',
  'Shahjahanpur',
];

export default async function AboutPage() {
  const [liveAbout, liveLocData] = await Promise.all([
    fetchPublicSitePage('about'),
    fetchPublicLiveLocalities(),
  ]);

  const seenLocs = new Set<string>();
  const allLocalities: string[] = [];
  for (const rawName of [
    ...DEFAULT_LOCALITIES,
    ...(liveLocData?.localities || []).map((l) => l.name),
  ]) {
    const clean = (rawName || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seenLocs.has(key)) continue;
    seenLocs.add(key);
    allLocalities.push(clean);
  }
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        {/* Hero Banner */}
        <section className="relative overflow-hidden bg-[#1E1E1E] text-white">
          <img
            src="/images/hero-alwar-palace.webp"
            alt="Alwar City Heritage"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-25"
          />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 sm:py-20 animate-fade-up">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-3">
              <Link href="/" className="hover:text-[#D7191F] transition-colors">Home</Link>
              <span>/</span>
              <span className="text-white">About Us</span>
            </nav>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] sm:text-xs font-bold text-slate-200 max-w-full">
              <Compass className="w-3.5 h-3.5 text-[#D7191F] shrink-0" />
              <span className="truncate">{liveAbout?.badge || 'Propira Global Private Limited • www.propira.com'}</span>
            </span>
            <h1 className="mt-4 text-2xl sm:text-5xl font-extrabold leading-tight max-w-3xl">
              {liveAbout?.title || 'About Propira'} —{' '}
              <span className="text-[#D7191F]">
                {liveAbout?.highlight || 'Your Local Property Expert'}
              </span>
            </h1>
            <p className="mt-3 sm:mt-4 text-xs sm:text-base text-slate-200 max-w-prose leading-relaxed">
              {liveAbout?.subtitle ||
                'Propira is a real estate services platform owned and operated by Propira Global Private Limited, a company incorporated in India with its registered office in Alwar, Rajasthan. We bring buyers, sellers, tenants, landlords, brokers, channel partners and developers together on one platform, with clear written terms for everyone.'}
            </p>
            <div className="mt-6 sm:mt-7 flex items-center gap-2 sm:gap-3">
              <Link
                href="/properties"
                className="flex-1 sm:flex-none text-center whitespace-nowrap px-3.5 sm:px-5 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs sm:text-sm font-bold shadow-md transition-colors"
              >
                Explore Properties
              </Link>
              <Link
                href="/contact"
                className="flex-1 sm:flex-none text-center whitespace-nowrap px-3.5 sm:px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs sm:text-sm font-bold transition-colors"
              >
                Contact Support
              </Link>
            </div>
          </div>
        </section>

        {/* Live Admin-Edited About Content (if available) or Default Sections */}
        {liveAbout?.content_html ? (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-10 shadow-sm legal-prose readable-measure overflow-hidden">
              <div dangerouslySetInnerHTML={{ __html: liveAbout.content_html }} />
            </div>
          </section>
        ) : (
          <>
        {/* How We Check Listings + Commitments */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* How We Check Listings */}
            <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D7191F]/10 text-[#D7191F] text-xs font-extrabold">
                <ShieldCheck className="w-4 h-4" />
                Listing &amp; Deal Verification
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                How We Check Listings
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-prose">
                Each listing is marked either <strong className="text-slate-900">AI Verified</strong>{' '}
                (the owner confirmed their mobile number by OTP, submitted a live, location-tagged
                video of the property and confirmed the details through declarations) or{' '}
                <strong className="text-slate-900">Owner Declared</strong> (provided by the person
                listing it and not verified by us).{' '}
                <strong className="text-slate-900">
                  AI Verified is not a physical inspection or a legal title check.
                </strong>
              </p>
              <p className="text-sm text-slate-600 leading-relaxed max-w-prose">
                For confirmed deals handled by Propira, before any token is paid or agreement is
                signed, our team physically verifies the property and we arrange a legal opinion on
                the title from an independent advocate (not a Propira employee). The legal opinion is
                the advocate&apos;s own, and you are always free to get your own legal check done.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  href="/disclaimer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-[#D7191F] hover:underline"
                >
                  Read Full Disclaimer
                </Link>
              </div>
            </div>

            {/* Our Commitments */}
            <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-extrabold">
                <CheckCircle2 className="w-4 h-4" />
                Transparency &amp; Governance
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Our Commitments
              </h2>
              <ul className="space-y-3">
                {COMMITMENTS.map((text) => (
                  <li key={text} className="flex items-start gap-2.5 text-sm text-slate-600 leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 text-[#D7191F] shrink-0 mt-1" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Founder, Related Company Disclosure & Company Information */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#D7191F]">
                  Leadership
                </span>
                <h2 className="text-xl font-extrabold text-slate-900">Founder</h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-prose">
                  Propira is led by <strong className="text-slate-900">Deepak Solanki</strong>, who
                  has worked in Alwar real estate for 21 years.
                </p>
              </div>

              <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#D7191F]">
                  Disclosure
                </span>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Related Company Disclosure
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed max-w-prose">
                  Our directors are also directors of{' '}
                  <strong className="text-slate-900">Om Shiv Buildvision Private Limited</strong>, a
                  real estate company in Alwar.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-sm">
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 mb-4">Company Information</h2>
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs sm:text-sm">
                  <tbody className="divide-y divide-slate-200">
                    {COMPANY_INFO.map((row) => (
                      <tr key={row.label} className="hover:bg-[#F7F7F8]">
                        <th className="w-28 sm:w-48 px-3 sm:px-4 py-2.5 sm:py-3 font-bold text-slate-700 bg-[#F7F7F8] align-top">
                          {row.label}
                        </th>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-slate-800 break-words">
                          {row.href ? (
                            <Link href={row.href} className="font-semibold text-[#D7191F] hover:underline break-all">
                              {row.value}
                            </Link>
                          ) : (
                            <span className="break-words">{row.value}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-xs text-slate-500">
                Use of this website is governed by our{' '}
                <Link href="/terms-of-use" className="text-[#D7191F] font-semibold hover:underline">
                  Terms of Use
                </Link>
                ,{' '}
                <Link href="/privacy-policy" className="text-[#D7191F] font-semibold hover:underline">
                  Privacy Policy
                </Link>{' '}
                and{' '}
                <Link href="/disclaimer" className="text-[#D7191F] font-semibold hover:underline">
                  Disclaimer
                </Link>
                .
              </p>
            </div>
          </div>
        </section>
          </>
        )}

        {/* Localities Covered */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-10">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">
                  Prime Localities We Cover in <span className="text-[#D7191F]">Alwar</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any locality to explore active properties
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {allLocalities.map((loc) => (
                <Link
                  key={loc}
                  href={`/properties/location/${loc.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`}
                  className="group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F7F7F8] hover:bg-[#D7191F] text-xs font-bold text-slate-700 hover:text-white transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#D7191F] group-hover:text-white transition-colors" />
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
