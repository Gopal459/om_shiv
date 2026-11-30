'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronDown,
  Heart,
  LayoutDashboard,
  LogOut,
  Menu,
  PenSquare,
  User,
  X,
} from 'lucide-react';
import { useWishlist } from '@/context/WishlistContext';
import { useAuth } from '@/context/AuthContext';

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
  const router = useRouter();
  const { wishlistIds } = useWishlist();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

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
                  {item.children && (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#291BB0]" />
                  )}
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
              href={user ? '/dashboard?tab=shortlisted' : '/properties'}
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

            {user ? (
              <div className="relative group">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#291BB0] hover:bg-[#1E138B] text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="max-w-[150px] truncate">Welcome {user.name}, My Account</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </Link>
                <div className="absolute right-0 top-full pt-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150">
                  <div className="w-52 bg-white rounded-xl border border-slate-100 shadow-xl py-2">
                    <Link
                      href="/dashboard"
                      className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-[#F5F6FB] hover:text-[#291BB0]"
                    >
                      <LayoutDashboard className="w-3.5 h-3.5" />
                      My Dashboard
                    </Link>
                    <Link
                      href="/dashboard?tab=post-property"
                      className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-[#F5F6FB] hover:text-[#291BB0]"
                    >
                      <PenSquare className="w-3.5 h-3.5" />
                      Post Your Property
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        router.push('/');
                      }}
                      className="w-full flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#F04B42] hover:bg-red-50 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Logout
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className="px-3.5 py-2 rounded-lg text-xs font-bold text-[#291BB0] hover:bg-[#291BB0]/5 transition-colors"
                >
                  Login
                </Link>
                <Link
                  href="/register"
                  className="px-4 py-2 rounded-lg bg-[#F04B42] hover:bg-[#D93B32] text-white text-xs font-bold shadow-sm transition-colors"
                >
                  Sign Up
                </Link>
              </div>
            )}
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
              {user ? (
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 text-center px-3 py-2.5 rounded-lg bg-[#291BB0] text-white text-xs font-bold"
                >
                  My Dashboard
                </Link>
              ) : (
                <div className="flex-1 flex gap-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 text-center px-3 py-2.5 rounded-lg bg-[#291BB0] text-white text-xs font-bold"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 text-center px-3 py-2.5 rounded-lg bg-[#F04B42] text-white text-xs font-bold"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
};
