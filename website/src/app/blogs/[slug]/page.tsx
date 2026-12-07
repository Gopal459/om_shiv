import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CtaBanner } from '@/components/CtaBanner';
import { BlogDetailClient } from '@/components/BlogDetailClient';
import { fetchPublicBlogBySlug, fetchPublicBlogs } from '@/lib/api';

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
  const [blog, allBlogs] = await Promise.all([
    fetchPublicBlogBySlug(slug),
    fetchPublicBlogs(6),
  ]);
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
        <BlogDetailClient blog={blog} relatedBlogs={allBlogs} />
        <CtaBanner />
      </main>
      <Footer />
    </>
  );
}
