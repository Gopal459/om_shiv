import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AuthCard } from '@/components/AuthCard';

export const metadata: Metadata = {
  title: 'Log in or sign up — Propira.com',
  description:
    'Log in or sign up on Propira.com using WhatsApp OTP or Google to manage your listings, shortlist, and alerts.',
  alternates: { canonical: '/login' },
};

export default function LoginPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8] py-8 px-4 flex items-center justify-center">
        <AuthCard />
      </main>
      <Footer />
    </>
  );
}
