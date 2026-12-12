import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { PublicBlog } from '@/types/website';

interface BlogsSectionProps {
  blogs: PublicBlog[];
}

export const BlogsSection: React.FC<BlogsSectionProps> = ({ blogs }) => {
  const display = blogs.slice(0, 4);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <div className="flex items-center justify-between gap-2 mb-5 sm:mb-6">
        <div className="min-w-0">
          <h2 className="text-base sm:text-2xl font-extrabold text-slate-900 leading-tight truncate">Blogs &amp; Insights</h2>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
            Latest updates, tips and guides on real estate in Alwar.
          </p>
        </div>
        <Link
          href="/blogs"
          className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-[#CE0000] hover:text-[#A60000]"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {display.map((blog, idx) => {
          const pillCls =
            idx % 2 === 0 ? 'bg-[#CE0000] text-white' : 'bg-[#E11D2E] text-white';
          return (
            <Link
              key={blog.blog_id}
              href={`/blogs/${blog.slug}`}
              className="group bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col"
            >
              <div className="h-36 bg-slate-100 overflow-hidden">
                <img
                  src={blog.featured_image}
                  alt={blog.title}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-md text-[10px] font-bold ${pillCls}`}
                  >
                    {blog.category_name}
                  </span>
                  <h3 className="mt-2.5 text-sm font-extrabold text-slate-900 group-hover:text-[#CE0000] leading-snug line-clamp-2">
                    {blog.title}
                  </h3>
                </div>
                <p className="mt-3 text-[11px] font-medium text-slate-500">
                  {blog.published_at} &nbsp;•&nbsp; {blog.read_time}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
};
