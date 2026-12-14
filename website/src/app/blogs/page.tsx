import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen, Search } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CtaBanner } from '@/components/CtaBanner';
import { fetchPublicBlogs } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Blogs & Real Estate Insights in Alwar',
  description:
    'Read expert property guides, Alwar locality reviews, investment tips, and legal checklists on Propira.com.',
  alternates: { canonical: '/blogs' },
};

interface BlogsPageProps {
  searchParams: Promise<{ search?: string }>;
}

export default async function BlogsPage({ searchParams }: BlogsPageProps) {
  const sp = await searchParams;
  const query = sp.search?.trim().toLowerCase() || '';
  const allBlogs = await fetchPublicBlogs(12);
  const blogs = query
    ? allBlogs.filter((b) =>
        `${b.title} ${b.excerpt} ${b.category_name}`.toLowerCase().includes(query)
      )
    : allBlogs;

  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8]">
        {/* Hero Banner matching About Us */}
        <section className="relative overflow-hidden bg-[#1E1E1E] text-white">
          <img
            src="/images/hero-alwar-palace.webp"
            alt="Alwar Real Estate Blogs & Insights"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-25"
          />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-18 animate-fade-up">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-3">
              <Link href="/" className="hover:text-[#D7191F] transition-colors">Home</Link>
              <span>/</span>
              <span className="text-white">Blogs &amp; Insights</span>
            </nav>
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-bold text-slate-200">
              <BookOpen className="w-3.5 h-3.5 text-[#D7191F]" />
              Propira Editorial &amp; Market Guides
            </span>
            <h1 className="mt-4 text-3xl sm:text-5xl font-extrabold leading-tight max-w-3xl">
              Blogs &amp; <span className="text-[#D7191F]">Insights</span>
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-200/90 max-w-2xl leading-relaxed">
              Latest updates, locality price trends, legal checklists, and investment guides for
              buying or renting property in Alwar.
              {sp.search ? ` — Showing results for “${sp.search}”` : ''}
            </p>

            {/* Search Bar inside Hero */}
            <form
              action="/blogs"
              method="GET"
              className="mt-6 max-w-xl flex flex-col sm:flex-row gap-2.5"
            >
              <div className="flex-1 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white text-slate-800 shadow-md">
                <Search className="w-4 h-4 text-[#D7191F] shrink-0" />
                <input
                  type="text"
                  name="search"
                  defaultValue={sp.search || ''}
                  placeholder="Search articles, localities, RERA, 90B..."
                  className="w-full text-sm text-slate-800 placeholder:text-slate-400 bg-transparent focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-bold shadow-md transition-colors cursor-pointer"
              >
                Search
              </button>
              {sp.search && (
                <Link
                  href="/blogs"
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-bold transition-colors"
                >
                  Reset
                </Link>
              )}
            </form>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {blogs.map((blog, idx) => {
            const delays = ['', 'delay-75', 'delay-150'];
            return (
              <Link
                key={blog.blog_id}
                href={`/blogs/${blog.slug}`}
                className={`animate-fade-up ${delays[idx % 3]} group bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 flex flex-col`}
              >
                <div className="h-44 bg-slate-100 overflow-hidden">
                  <img
                    src={blog.featured_image}
                    alt={blog.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold text-white ${
                        idx % 2 === 0 ? 'bg-[#D7191F]' : 'bg-[#D7191F]'
                      }`}
                    >
                      {blog.category_name}
                    </span>
                    <h2 className="mt-2.5 text-base font-extrabold text-slate-900 group-hover:text-[#D7191F] leading-snug">
                      {blog.title}
                    </h2>
                    <p className="mt-2 text-xs text-slate-600 line-clamp-3 leading-relaxed">
                      {blog.excerpt}
                    </p>
                  </div>
                  <p className="mt-4 pt-3 border-t border-slate-100 text-[11px] font-medium text-slate-500">
                    {blog.published_at} &nbsp;•&nbsp; {blog.read_time}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>

        <CtaBanner />
      </main>
      <Footer />
    </>
  );
}
