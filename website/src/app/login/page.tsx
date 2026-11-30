import React from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AuthCard } from '@/components/AuthCard';

export const metadata: Metadata = {
  title: 'Login / Sign Up — AlwarMap.com',
  description:
    'Sign in or register on AlwarMap.com using WhatsApp OTP, Google, or Facebook to manage your properties and alerts.',
};

export default function LoginPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-gradient-to-br from-[#F5F6FB] via-white to-[#EEF1FB] py-12 px-4 flex items-center justify-center">
        <AuthCard />
      </main>
      <Footer />
    </>
  );
}
