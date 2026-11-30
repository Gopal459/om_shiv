import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface PageHeroBannerProps {
  breadcrumbs: BreadcrumbItem[];
  badge?: string;
  title: string;
  highlight?: string;
  titleSuffix?: string;
  subtitle?: string;
  children?: React.ReactNode;
}

export const PageHeroBanner: React.FC<PageHeroBannerProps> = ({
  breadcrumbs,
  badge,
  title,
  highlight,
  titleSuffix,
  subtitle,
  children,
}) => {
  return (
    <section className="relative overflow-hidden bg-[#150D5E] text-white">
      <img
        src="/images/hero-alwar-palace.jpg"
        alt={title}
        className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
      />
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 animate-fade-up">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-indigo-200 mb-3">
          {breadcrumbs.map((b, idx) => (
            <React.Fragment key={b.label}>
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-indigo-300/70" />}
              {b.href ? (
                <Link href={b.href} className="hover:text-[#F04B42] transition-colors">
                  {b.label}
                </Link>
              ) : (
                <span className="text-white">{b.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>

        {badge && (
          <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-bold text-indigo-100 mb-3">
            {badge}
          </span>
        )}

        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight max-w-3xl">
          {title}
          {highlight && <span className="text-[#F04B42]"> {highlight}</span>}
          {titleSuffix && <span> {titleSuffix}</span>}
        </h1>

        {subtitle && (
          <p className="mt-3 text-sm sm:text-base text-indigo-100/90 max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}

        {children && <div className="mt-6">{children}</div>}
      </div>
    </section>
  );
};
