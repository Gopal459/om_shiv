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
import { BUY_NAV_LINKS, RENT_NAV_LINKS } from '@/lib/seoRoutes';

const NAV_ITEMS = [
  {
    label: 'Buy',
    href: '/buy',
    children: BUY_NAV_LINKS,
  },
  {
    label: 'Rent / PG',
    href: '/rent',
    children: RENT_NAV_LINKS,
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
    label: 'Blog',
    href: '/blogs',
  },
  {
    label: 'More',
    href: '/about',
    children: [
      { label: 'Colony Rates', href: '/locality-rates' },
      { label: 'About Us', href: '/about' },
      { label: 'Franchisee Request', href: '/franchisee-request' },
      { label: 'Report A Problem', href: '/report-problem' },
      { label: 'Feedback', href: '/feedback' },
      { label: 'Contact Us', href: '/contact#contact-form' },
    ],
  },
];

export const Navbar: React.FC = () => {
  const router = useRouter();
  const { wishlistIds } = useWishlist();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMobileSub, setOpenMobileSub] = useState<string | null>(null);

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-20 flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo (matches AdminLayout logo1.png) */}
          <Link href="/" className="flex items-center shrink-0">
            <img
              src="/images/logo1.webp"
              alt="Propira — Your Local Property Expert"
              decoding="async"
              className="h-9 sm:h-14 w-auto object-contain"
            />
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-5" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <div key={item.label} className="relative group">
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-slate-700 hover:text-[#D7191F] transition-colors"
                >
                  {item.label}
                  {item.children && (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#D7191F]" />
                  )}
                </Link>
                {item.children && (
                  <div className="absolute left-0 top-full pt-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150">
                    <div className="w-52 bg-white rounded-xl border border-slate-100 shadow-xl py-2">
                      {item.children.map((sub) => (
                        <Link
                          key={sub.label}
                          href={sub.href}
                          className="block px-4 py-2 text-xs font-medium text-slate-700 hover:bg-[#F7F7F8] hover:text-[#D7191F]"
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
              href={user ? '/dashboard/shortlisted' : '/properties'}
              aria-label="Saved properties"
              className="relative p-2 rounded-full text-slate-600 hover:text-[#D7191F] hover:bg-slate-50 transition-colors"
              title="Saved Properties"
            >
              <Heart className="w-5 h-5" />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D7191F] text-white text-[10px] font-bold flex items-center justify-center">
                  {wishlistIds.length}
                </span>
              )}
            </Link>

            <Link
              href="/list-property"
              className="px-4 py-2 rounded-lg bg-[#D7191F]/10 border border-[#D7191F]/30 text-[#D7191F] hover:bg-[#D7191F] hover:text-white text-xs font-bold transition-colors"
            >
              Post Property Free
            </Link>

            {user ? (
              <div className="relative group">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="max-w-[150px] truncate">Welcome {user.name}, My Account</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                </Link>
                <div className="absolute right-0 top-full pt-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150">
                  <div className="w-52 bg-white rounded-xl border border-slate-100 shadow-xl py-2">
                    <Link
                      href="/dashboard"
                      className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-[#F7F7F8] hover:text-[#D7191F]"
                    >
                      <LayoutDashboard className="w-3.5 h-3.5" />
                      My Dashboard
                    </Link>
                    <Link
                      href="/dashboard/post-property"
                      className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-[#F7F7F8] hover:text-[#D7191F]"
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
                      className="w-full flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#D7191F] hover:bg-red-50 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Logout
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <Link
                href="/login"
                className="px-4 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-semibold shadow-sm transition-colors"
              >
                Log in / Sign up
              </Link>
            )}
          </div>

          {/* Mobile Post Free + User + Hamburger */}
          <div className="lg:hidden flex items-center gap-1 shrink-0">
            <Link
              href="/list-property"
              className="px-2.5 py-1.5 rounded-lg bg-[#D7191F] text-white text-[10px] font-bold shadow-xs whitespace-nowrap"
            >
              Post Property Free
            </Link>
            <Link
              href={user ? '/dashboard' : '/login'}
              aria-label={user ? 'My Account' : 'Login'}
              title={user ? `Welcome ${user.name}` : 'Login / Account'}
              className={`p-1.5 rounded-lg transition-colors ${
                user
                  ? 'bg-[#D7191F]/10 text-[#D7191F]'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <User className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer with Dimmed Backdrop */}
        {mobileOpen && (
          <>
            <div
              onClick={() => setMobileOpen(false)}
              className="lg:hidden fixed inset-0 top-14 sm:top-20 bg-slate-900/45 backdrop-blur-[1px] z-30"
              aria-hidden="true"
            />
            <div className="lg:hidden relative z-40 border-t border-slate-100 bg-white px-4 py-3 space-y-2 max-h-[78vh] overflow-y-auto shadow-2xl">
              <div className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const hasChildren = Boolean(item.children && item.children.length > 0);
                  const isExpanded = openMobileSub === item.label;
                  return (
                    <div key={item.label} className="rounded-lg">
                      <div className="flex items-center justify-between">
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className="flex-1 px-3 py-2 rounded-lg text-sm font-semibold text-slate-800 hover:bg-[#F7F7F8] hover:text-[#D7191F]"
                        >
                          {item.label}
                        </Link>
                        {hasChildren && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMobileSub((cur) => (cur === item.label ? null : item.label))
                            }
                            aria-label={`Toggle ${item.label} submenu`}
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#D7191F] cursor-pointer"
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180 text-[#D7191F]' : ''
                              }`}
                            />
                          </button>
                        )}
                      </div>
                      {hasChildren && isExpanded && (
                        <div className="ml-3 pl-3 border-l-2 border-[#D7191F]/20 space-y-0.5 pb-1.5">
                          {item.children!.map((sub) => (
                            <Link
                              key={sub.href}
                              href={sub.href}
                              onClick={() => setMobileOpen(false)}
                              className="block px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-[#F7F7F8] hover:text-[#D7191F]"
                            >
                              {sub.label}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <Link
                  href={user ? '/dashboard/shortlisted' : '/properties'}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-between px-3 py-2 rounded-lg text-sm font-semibold text-slate-800 hover:bg-[#F7F7F8] hover:text-[#D7191F]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Heart className="w-4 h-4 text-[#D7191F]" />
                    <span>Saved Properties</span>
                  </span>
                  {wishlistIds.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#D7191F]/10 text-[#D7191F] text-[11px] font-bold">
                      {wishlistIds.length}
                    </span>
                  )}
                </Link>
              </div>
              <div className="space-y-2 pt-3 border-t border-slate-100">
                <Link
                  href="/list-property"
                  onClick={() => setMobileOpen(false)}
                  className="block w-full text-center px-3 py-2.5 rounded-xl border border-[#D7191F] text-[#D7191F] text-xs font-bold whitespace-nowrap"
                >
                  Post Property Free
                </Link>
                {user ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href="/dashboard"
                      onClick={() => setMobileOpen(false)}
                      className="text-center px-3 py-2.5 rounded-xl bg-[#D7191F] text-white text-xs font-bold whitespace-nowrap"
                    >
                      My Dashboard
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        setMobileOpen(false);
                        router.push('/');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Logout
                    </button>
                  </div>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="block w-full text-center px-3 py-2.5 rounded-xl bg-[#D7191F] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Log in / Sign up
                  </Link>
                )}
              </div>
            </div>
          </>
        )}
      </header>
    </>
  );
};
