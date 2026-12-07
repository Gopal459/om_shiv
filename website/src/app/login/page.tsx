import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, MessageCircle, ShieldCheck } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AuthCard } from '@/components/AuthCard';

export const metadata: Metadata = {
  title: 'Login — Propira.com',
  description:
    'Login to Propira.com using WhatsApp OTP, Google, or Facebook to access your property dashboard and alerts.',
};

export default function LoginPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-gradient-to-br from-[#F7F7F8] via-white to-[#EEF1FB] py-12 px-4">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Showcase */}
          <div className="lg:col-span-6 space-y-5 animate-fade-up">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#CE0000]/10 text-[#CE0000] text-xs font-bold">
              <MessageCircle className="w-3.5 h-3.5 text-[#E11D2E]" />
              Propira.com Member Portal
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
              Login to Your <span className="text-[#CE0000]">Propira</span> Account
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sign in securely with your mobile number via instant WhatsApp OTP, or continue in one
              click with Google or Facebook.
            </p>
            <div className="space-y-3 pt-1">
              {[
                'Instant 6-digit OTP delivered on your WhatsApp',
                'View shortlisted properties & custom requirement alerts',
                'Track your posted listings and advisor callbacks',
              ].map((txt) => (
                <div key={txt} className="flex items-center gap-2.5 text-xs font-semibold text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-[#E11D2E] shrink-0" />
                  <span>{txt}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500 pt-2 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#CE0000]" />
              New to Propira.com?{' '}
              <Link href="/register" className="font-bold text-[#E11D2E] hover:underline">
                Create a Free Account →
              </Link>
            </p>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-6 flex justify-center">
            <AuthCard initialMode="login" />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
