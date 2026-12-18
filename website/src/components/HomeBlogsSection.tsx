import React from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, Calendar, User } from 'lucide-react';
import type { PublicBlog } from '@/types/website';
import { resolveImageUrl } from '@/lib/api';

interface HomeBlogsSectionProps {
  blogs: PublicBlog[];
}

export const HomeBlogsSection: React.FC<HomeBlogsSectionProps> = ({ blogs }) => {
  if (!blogs || blogs.length === 0) return null;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 border-t border-slate-100">
      <div className="flex items-center justify-between gap-3 mb-5">
        <h2 className="text-lg sm:text-2xl font-bold text-slate-900 leading-tight flex items-center gap-2 min-w-0">
          <BookOpen className="w-5 h-5 text-[#D7191F] shrink-0" />
          <span className="truncate">Latest Blogs &amp; Insights</span>
        </h2>
        <Link
          href="/blogs"
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 min-h-[36px] px-1 text-xs sm:text-sm font-semibold text-[#D7191F] hover:text-[#B51419] transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {blogs.slice(0, 3).map((blog) => (
          <Link
            key={blog.blog_id}
            href={`/blogs/${blog.slug}`}
            className="group bg-white rounded-2xl border border-slate-200/80 hover:border-[#D7191F]/40 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col"
          >
            <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
              <img
                src={resolveImageUrl(blog.featured_image) || '/images/alwar-hero.jpg'}
                alt={blog.title}
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
            <div className="p-4 flex-1 flex flex-col">
              <div className="flex items-center gap-3 text-[11px] text-slate-500 mb-2">
                <span className="inline-flex items-center gap-1 truncate">
                  <User className="w-3 h-3 text-[#D7191F]" />
                  {blog.author_name || 'Propira Editorial Desk'}
                </span>
                {blog.published_at && (
                  <span className="inline-flex items-center gap-1 shrink-0">
                    <Calendar className="w-3 h-3 text-slate-400" />
                    {new Date(blog.published_at).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                )}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#D7191F] line-clamp-2 transition-colors">
                {blog.title}
              </h3>
              {blog.excerpt && (
                <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 flex-1">
                  {blog.excerpt}
                </p>
              )}
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#D7191F]">
                Read Article <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};
