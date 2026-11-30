import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AuthCard } from '@/components/AuthCard';

export const metadata: Metadata = {
  title: 'Create Account / Register — AlwarMap.com',
  description:
    'Register on AlwarMap.com using WhatsApp OTP, Google, or Facebook to list properties for free and get buyer alerts in Alwar.',
};

export default function RegisterPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-gradient-to-br from-[#F5F6FB] via-white to-[#EEF1FB] py-12 px-4">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Showcase */}
          <div className="lg:col-span-6 space-y-5 animate-fade-up">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#F04B42]/10 text-[#F04B42] text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              Free Member Registration
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
              Join <span className="text-[#291BB0]">AlwarMap.com</span> Today
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Create your free account in 10 seconds with WhatsApp OTP, Google, or Facebook and
              unlock your personal real estate dashboard.
            </p>
            <div className="space-y-3 pt-1">
              {[
                'Post residential, plot, or commercial listings for FREE',
                'Get priority WhatsApp alerts for new Alwar projects',
                'Direct support from verified AlwarMap property managers',
              ].map((txt) => (
                <div key={txt} className="flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-[#291BB0] shrink-0" />
                  <span>{txt}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500 pt-2 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Already registered?{' '}
              <Link href="/login" className="font-bold text-[#291BB0] hover:underline">
                Login to your Account →
              </Link>
            </p>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-6 flex justify-center">
            <AuthCard initialMode="signup" />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
