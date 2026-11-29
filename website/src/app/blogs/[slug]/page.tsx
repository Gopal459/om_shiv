import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CtaBanner } from '@/components/CtaBanner';
import { fetchPublicBlogBySlug } from '@/lib/api';

interface BlogDetailProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: BlogDetailProps): Promise<Metadata> {
  const { slug } = await params;
  const blog = await fetchPublicBlogBySlug(slug);
  if (!blog) return { title: 'Article Not Found' };
  return {
    title: blog.title,
    description: blog.excerpt,
  };
}

export default async function BlogDetailPage({ params }: BlogDetailProps) {
  const { slug } = await params;
  const blog = await fetchPublicBlogBySlug(slug);
  if (!blog) notFound();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: blog.title,
    description: blog.excerpt,
    author: {
      '@type': 'Organization',
      name: blog.author_name || 'AlwarMap.com',
    },
    publisher: {
      '@type': 'Organization',
      name: 'AlwarMap.com',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Navbar />
      <main className="flex-1 bg-[#F5F6FB] py-8">
        <article className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
          <Link
            href="/blogs"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#291BB0] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Blogs &amp; Insights
          </Link>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="h-64 sm:h-80 bg-slate-100">
              <img
                src={blog.featured_image}
                alt={blog.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 sm:p-8">
              <span className="inline-block px-3 py-1 rounded-md bg-[#291BB0] text-white text-xs font-bold">
                {blog.category_name}
              </span>
              <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
                {blog.title}
              </h1>
              <p className="mt-2 text-xs text-slate-500">
                By {blog.author_name || 'AlwarMap Editorial'} &nbsp;•&nbsp; {blog.published_at} &nbsp;•&nbsp; {blog.read_time}
              </p>

              <div className="mt-6 prose prose-slate max-w-none text-sm sm:text-base text-slate-700 leading-relaxed space-y-4">
                <p className="font-semibold text-slate-800">{blog.excerpt}</p>
                <p>{blog.content}</p>
              </div>
            </div>
          </div>
        </article>
        <CtaBanner />
      </main>
      <Footer />
    </>
  );
}
