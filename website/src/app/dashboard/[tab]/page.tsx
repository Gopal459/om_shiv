import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { UserDashboardClient } from '@/components/UserDashboardClient';

export const metadata: Metadata = {
  title: 'My Account Dashboard | AlwarMap.com',
  description:
    'Manage your AlwarMap.com profile, shortlisted properties, property listings, requirement alerts, and notifications.',
};

export default function DashboardTabPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB]">
        <Suspense
          fallback={
            <div className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
              Loading dashboard...
            </div>
          }
        >
          <UserDashboardClient />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
