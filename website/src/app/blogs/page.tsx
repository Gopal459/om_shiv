import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { fetchPublicBlogs } from '@/lib/api';

export const metadata: Metadata = {
  title: 'Blogs & Real Estate Insights in Alwar',
  description:
    'Read expert property guides, Alwar locality reviews, investment tips, and legal checklists on AlwarMap.com.',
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
      <main className="flex-1 bg-[#F5F6FB]">
        <div className="bg-white border-b border-slate-200/80 py-8">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Blogs &amp; <span className="text-[#291BB0]">Insights</span>
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Latest updates, tips, and guides on real estate in Alwar
                {sp.search ? ` — filtered by “${sp.search}”` : ''}
              </p>
            </div>
            {sp.search && (
              <Link href="/blogs" className="text-xs font-bold text-[#F04B42] hover:underline">
                Show All Blogs
              </Link>
            )}
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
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
                        idx % 2 === 0 ? 'bg-[#291BB0]' : 'bg-[#F04B42]'
                      }`}
                    >
                      {blog.category_name}
                    </span>
                    <h2 className="mt-2.5 text-base font-extrabold text-slate-900 group-hover:text-[#291BB0] leading-snug">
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
      </main>
      <Footer />
    </>
  );
}
