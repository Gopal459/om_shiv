'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  Heart,
  MapPin,
  Menu,
  PhoneCall,
  X,
} from 'lucide-react';
import { useWishlist } from '@/context/WishlistContext';
import { submitCallback } from '@/lib/api';

const NAV_ITEMS = [
  {
    label: 'Buy',
    href: '/properties?type=buy',
    children: [
      { label: 'Flats & Apartments', href: '/properties?type=buy&subcat=1' },
      { label: 'Independent Villas', href: '/properties?type=buy&subcat=2' },
      { label: 'Residential Plots', href: '/properties?type=buy&subcat=3' },
      { label: 'Commercial Spaces', href: '/properties?type=buy&category=2' },
    ],
  },
  {
    label: 'Rent',
    href: '/properties?type=rent',
    children: [
      { label: '2 & 3 BHK Flats', href: '/properties?type=rent&subcat=1' },
      { label: 'Shops & Offices', href: '/properties?type=rent&category=2' },
      { label: 'Industrial Warehouses', href: '/properties?type=rent&category=4' },
    ],
  },
  {
    label: 'PG/Co-Living',
    href: '/properties?type=pg',
    children: [
      { label: 'Boys & Girls PG', href: '/properties?type=pg' },
      { label: 'Working Professionals', href: '/properties?type=pg' },
    ],
  },
  { label: 'Projects', href: '/projects' },
  {
    label: 'Services',
    href: '/services',
    children: [
      { label: 'Home Loan Assistance', href: '/services#loan' },
      { label: 'Legal & RERA Check', href: '/services#legal' },
      { label: 'Property Valuation', href: '/services#valuation' },
    ],
  },
  {
    label: 'More',
    href: '/blogs',
    children: [
      { label: 'About Us', href: '/about' },
      { label: 'Franchisee Request', href: '/franchisee-request' },
      { label: 'Report A Problem', href: '/report-problem' },
      { label: 'Feedback', href: '/feedback' },
      { label: 'Blogs & Insights', href: '/blogs' },
      { label: 'Contact Us', href: '/contact' },
    ],
  },
];

export const Navbar: React.FC = () => {
  const { wishlistIds } = useWishlist();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [cbName, setCbName] = useState('');
  const [cbMobile, setCbMobile] = useState('');
  const [cbSending, setCbSending] = useState(false);
  const [cbStatus, setCbStatus] = useState<string | null>(null);

  const handleQuickAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cbName.trim() || !cbMobile.trim()) return;
    setCbSending(true);
    setCbStatus(null);
    try {
      await submitCallback({
        name: cbName.trim(),
        mobile_number: cbMobile.trim(),
        message: 'Website Member / Login Callback Request',
      });
      setCbStatus('Request received! Our AlwarMap advisor will call you shortly.');
      setCbName('');
      setCbMobile('');
    } catch (err: unknown) {
      setCbStatus(err instanceof Error ? err.message : 'Unable to submit right now.');
    } finally {
      setCbSending(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Logo (matches AdminLayout logo1.png) */}
          <Link href="/" className="flex items-center shrink-0">
            <img
              src="/images/logo1.png"
              alt="AlwarMap.com"
              className="h-11 w-auto object-contain"
            />
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-5" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <div key={item.label} className="relative group">
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-slate-700 hover:text-[#291BB0] transition-colors"
                >
                  {item.label}
                  {item.children && <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#291BB0]" />}
                </Link>
                {item.children && (
                  <div className="absolute left-0 top-full pt-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150">
                    <div className="w-52 bg-white rounded-xl border border-slate-100 shadow-xl py-2">
                      {item.children.map((sub) => (
                        <Link
                          key={sub.label}
                          href={sub.href}
                          className="block px-4 py-2 text-xs font-medium text-slate-700 hover:bg-[#F5F6FB] hover:text-[#291BB0]"
                        >
                          {sub.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </nav>

          {/* Right Actions */}
          <div className="hidden md:flex items-center gap-3">
            <Link
              href="/properties"
              aria-label="Saved properties"
              className="relative p-2 rounded-full text-slate-600 hover:text-[#F04B42] hover:bg-slate-50 transition-colors"
              title="Saved Properties"
            >
              <Heart className="w-5 h-5" />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F04B42] text-white text-[10px] font-bold flex items-center justify-center">
                  {wishlistIds.length}
                </span>
              )}
            </Link>
            <Link
              href="/list-property"
              className="px-4 py-2 rounded-lg border border-[#291BB0]/30 text-[#291BB0] hover:bg-[#291BB0]/5 text-xs font-bold transition-colors"
            >
              List Your Property
            </Link>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-[#F04B42] hover:bg-[#D93B32] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              Login / Sign Up
            </button>
          </div>

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-100 bg-white px-4 py-4 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 hover:bg-[#F5F6FB] hover:text-[#291BB0]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <Link
                href="/list-property"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center px-3 py-2.5 rounded-lg border border-[#291BB0] text-[#291BB0] text-xs font-bold"
              >
                List Your Property
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setAuthModalOpen(true);
                }}
                className="flex-1 px-3 py-2.5 rounded-lg bg-[#F04B42] text-white text-xs font-bold"
              >
                Login / Sign Up
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Member / Quick Callback Modal */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModalOpen(false);
          }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#291BB0] text-white">
              <div className="flex items-center gap-2">
                <PhoneCall className="w-4 h-4" />
                <h2 className="text-base font-bold">Connect with AlwarMap.com</h2>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickAccess} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Enter your mobile number for instant buyer/seller assistance and priority property alerts in Alwar.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={cbName}
                  onChange={(e) => setCbName(e.target.value)}
                  placeholder="e.g. Rohit Sharma"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#291BB0]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                <input
                  type="tel"
                  required
                  value={cbMobile}
                  onChange={(e) => setCbMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#291BB0]/30"
                />
              </div>
              {cbStatus && (
                <p className="text-xs font-medium text-[#291BB0] bg-[#F5F6FB] p-3 rounded-lg">
                  {cbStatus}
                </p>
              )}
              <button
                type="submit"
                disabled={cbSending}
                className="w-full py-2.5 rounded-lg bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {cbSending ? 'Submitting...' : 'Request Instant Callback'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
