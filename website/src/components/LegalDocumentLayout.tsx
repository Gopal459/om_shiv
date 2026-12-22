import React from 'react';
import Link from 'next/link';
import {
  Building2,
  ChevronRight,
  Mail,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

export interface LegalSectionLink {
  id: string;
  label: string;
}

interface LegalDocumentLayoutProps {
  badge?: string;
  title: string;
  highlight?: string;
  subtitle?: string;
  metaLine?: string;
  currentPath: string;
  sections?: LegalSectionLink[];
  children: React.ReactNode;
}

const LEGAL_NAV_LINKS = [
  { href: '/about', label: 'About Propira', icon: Building2 },
  { href: '/terms-of-use', label: 'Terms of Use', icon: Scale },
  { href: '/privacy-policy', label: 'Privacy Policy', icon: ShieldCheck },
  { href: '/disclaimer', label: 'Disclaimer', icon: ShieldAlert },
  { href: '/grievance', label: 'Grievance Officer', icon: Mail },
];

export const LegalDocumentLayout: React.FC<LegalDocumentLayoutProps> = ({
  badge,
  title,
  highlight,
  subtitle,
  metaLine = 'Propira Global Private Limited (CIN U70101RJ2015PTC047177) • www.propira.com',
  currentPath,
  sections = [],
  children,
}) => {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        {/* Dark Charcoal Hero Header */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#1E1E1E] via-[#2D2D2D] to-[#1E1E1E] text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-3"
            >
              <Link href="/" className="hover:text-[#D7191F] transition-colors">
                Home
              </Link>
              <span>/</span>
              <span className="text-white">{title}</span>
            </nav>

            {badge && (
              <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-bold text-slate-200">
                <Scale className="w-3.5 h-3.5 text-[#D7191F]" />
                {badge}
              </span>
            )}

            <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold leading-tight">
              {title}{' '}
              {highlight && <span className="text-[#D7191F]">{highlight}</span>}
            </h1>

            {subtitle && (
              <p className="mt-3 text-sm sm:text-base text-slate-200 max-w-[65ch] leading-relaxed">
                {subtitle}
              </p>
            )}

            {metaLine && (
              <p className="mt-4 text-xs font-semibold text-slate-400">
                {metaLine}
              </p>
            )}
          </div>
        </section>

        {/* Body */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Sticky Sidebar */}
            <aside className="lg:col-span-4 xl:col-span-3 space-y-5 lg:sticky lg:top-24">
              {sections.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
                    On This Page
                  </h2>
                  <nav className="space-y-1 max-h-72 overflow-y-auto pr-1">
                    {sections.map((sec) => (
                      <a
                        key={sec.id}
                        href={`#${sec.id}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-[#F7F7F8] hover:text-[#D7191F] transition-colors"
                      >
                        <span className="truncate">{sec.label}</span>
                        <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                      </a>
                    ))}
                  </nav>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
                  Legal &amp; Company Docs
                </h2>
                <nav className="space-y-1">
                  {LEGAL_NAV_LINKS.map((item) => {
                    const Icon = item.icon;
                    const active = currentPath === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                          active
                            ? 'bg-[#D7191F] text-white shadow-sm'
                            : 'text-slate-700 hover:bg-[#F7F7F8] hover:text-[#D7191F]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>

              <div className="rounded-2xl bg-[#1E1E1E] text-white p-5 shadow-sm space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  Official Contacts
                </h3>
                <div className="space-y-2 text-xs">
                  <div>
                    <div className="text-slate-400">General Enquiries</div>
                    <a
                      href="mailto:support@propira.com"
                      className="font-bold text-white hover:text-[#D7191F] transition-colors"
                    >
                      support@propira.com
                    </a>
                  </div>
                  <div>
                    <div className="text-slate-400">Grievance Officer</div>
                    <a
                      href="mailto:grievance@propira.com"
                      className="font-bold text-white hover:text-[#D7191F] transition-colors"
                    >
                      grievance@propira.com
                    </a>
                  </div>
                </div>
              </div>
            </aside>

            {/* Main Content */}
            <article className="lg:col-span-8 xl:col-span-9 bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-10 shadow-sm space-y-8 text-sm text-slate-700 leading-relaxed readable-measure">
              {children}
            </article>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
};

export default LegalDocumentLayout;
