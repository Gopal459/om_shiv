import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Clock,
  Headphones,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { InquiryForm } from '@/components/InquiryForm';
import { PROPIRA_PHONE_DISPLAY, PROPIRA_PHONE_E164 } from '@/lib/contactConfig';

export const metadata: Metadata = {
  title: 'Contact Us — Talk to Our Alwar Property Advisors',
  description:
    'Get in touch with Propira.com for property buying, selling, renting, site visits, home loans, or project inquiries in Alwar, Rajasthan.',
  alternates: { canonical: '/contact' },
};

const CONTACT_CARDS = [
  {
    title: 'Call Helpline',
    value: PROPIRA_PHONE_DISPLAY,
    sub: 'Mon – Sun, 9:30 AM – 7:30 PM',
    href: `tel:${PROPIRA_PHONE_E164}`,
    icon: Phone,
    accent: 'bg-[#D7191F]/10 text-[#D7191F]',
  },
  {
    title: 'Email Support',
    value: 'support@Propira.com',
    sub: 'Replies within 2 business hours',
    href: 'mailto:support@Propira.com',
    icon: Mail,
    accent: 'bg-[#D7191F]/10 text-[#D7191F]',
  },
  {
    title: 'Alwar Head Office',
    value: 'Scheme No. 3, Alwar',
    sub: 'Rajasthan 301001, India',
    href: '#office-location',
    icon: MapPin,
    accent: 'bg-[#D7191F]/10 text-[#D7191F]',
  },
  {
    title: 'Site Visit Desk',
    value: 'Same-Day Visits',
    sub: 'Guided tours across Alwar & RIICO',
    href: '#contact-form',
    icon: Clock,
    accent: 'bg-[#D7191F]/10 text-[#D7191F]',
  },
];

const FAQS = [
  {
    q: 'Are all properties on Propira.com verified?',
    a: 'Yes, our Alwar field team verifies ownership, location, and pricing before making any listing live.',
  },
  {
    q: 'Can I schedule a free site visit?',
    a: 'Absolutely! Submit the form on this page or on any property listing and our local advisor will coordinate your visit.',
  },
  {
    q: 'Do you assist with Home Loans and Registry?',
    a: 'Yes, we provide end-to-end SBI/HDFC/ICICI loan processing, 90B/UIT document checks, and registry support.',
  },
];

export default function ContactPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        {/* Hero Header */}
        <section className="bg-gradient-to-r from-[#1E1E1E] via-[#2D2D2D] to-[#4A4A4A] text-white py-14 pb-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center max-w-3xl animate-fade-up">
            <nav aria-label="Breadcrumb" className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-200 mb-3">
              <Link href="/" className="hover:text-[#D7191F] transition-colors">Home</Link>
              <span>/</span>
              <span className="text-white">Contact Us</span>
            </nav>
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-bold text-slate-200">
              <Headphones className="w-3.5 h-3.5 text-[#D7191F]" />
              Dedicated Alwar Support Desk
            </span>
            <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold">
              Contact <span className="text-[#D7191F]">Propira.com</span>
            </h1>
            <p className="mt-3 text-sm text-slate-200/90 leading-relaxed">
              Have a question about a flat, plot, commercial showroom, or new project in Alwar?
              Our local property advisors are ready to help.
            </p>
          </div>
        </section>

        {/* 4 Contact Cards */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-10 relative z-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {CONTACT_CARDS.map((card, idx) => {
              const Icon = card.icon;
              const delays = ['', 'delay-75', 'delay-150', 'delay-225'];
              return (
                <a
                  key={card.title}
                  href={card.href}
                  className={`animate-fade-up ${delays[idx % 4]} group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-md hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 flex items-start gap-3.5`}
                >
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-300 ${card.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {card.title}
                    </div>
                    <div className="text-sm font-extrabold text-slate-900 mt-0.5">{card.value}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{card.sub}</div>
                  </div>
                </a>
              );
            })}
          </div>
        </section>

        {/* Main Content Grid */}
        <section id="contact-form" className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Info & FAQs */}
            <div className="lg:col-span-5 space-y-6">
              <div
                id="office-location"
                className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm"
              >
                <div className="h-44 bg-slate-100 relative">
                  <img
                    src="/images/hero-alwar-palace.webp"
                    alt="Propira Office Region"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 to-transparent" />
                  <div className="absolute bottom-3 left-4 text-white">
                    <div className="text-xs font-bold text-[#D7191F]">Alwar Head Office</div>
                    <div className="text-sm font-extrabold">Scheme No. 3, Alwar, Rajasthan</div>
                  </div>
                </div>
                <div className="p-5 flex items-center gap-3 text-xs text-slate-600">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>
                    Walk-ins welcome Monday to Sunday for property consultation &amp; document review.
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#D7191F]" />
                  <h2 className="text-base font-extrabold text-slate-900">Quick FAQs</h2>
                </div>
                <div className="space-y-3">
                  {FAQS.map((f) => (
                    <div key={f.q} className="p-3.5 rounded-xl bg-[#F7F7F8] hover:bg-[#ECEFFA] hover:-translate-y-0.5 transition-all duration-200">
                      <h3 className="text-xs font-extrabold text-slate-900">{f.q}</h3>
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed">{f.a}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Form */}
            <div className="lg:col-span-7">
              <InquiryForm
                mode="contact"
                defaultInquiryType="CONTACT_US"
                title="Send Us a Message"
                subtitle="Share your requirement and our Propira advisor will call you back within 30 minutes."
              />
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
