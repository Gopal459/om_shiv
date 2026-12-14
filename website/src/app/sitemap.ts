import type { MetadataRoute } from 'next';
import {
  BUY_CATEGORY_PRESETS,
  PG_CATEGORY_PRESETS,
  RENT_CATEGORY_PRESETS,
} from '@/lib/seoRoutes';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://propira.com').replace(/\/$/, '');
  const apiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
  const now = new Date();

  const staticPaths = [
    '',
    '/buy',
    '/rent',
    '/pg',
    '/properties',
    '/projects',
    '/blogs',
    '/services',
    '/about',
    '/contact',
    '/list-property',
    '/faqs',
    '/locality-rates',
    '/terms-of-use',
    '/privacy-policy',
    '/disclaimer',
    '/grievance',
    '/deal-verification',
    '/franchisee-request',
    '/report-problem',
    '/feedback',
    '/login',
    '/register',
    ...Object.values(BUY_CATEGORY_PRESETS).map((p) => p.basePath),
    ...Object.values(RENT_CATEGORY_PRESETS).map((p) => p.basePath),
    ...Object.values(PG_CATEGORY_PRESETS).map((p) => p.basePath),
  ];

  const staticRoutes: MetadataRoute.Sitemap = Array.from(new Set(staticPaths)).map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: route === '' ? 1.0 : route.startsWith('/buy') || route.startsWith('/rent') || route.startsWith('/pg') ? 0.9 : 0.8,
  }));

  const dynamicRoutes: MetadataRoute.Sitemap = [];

  // 1. Live properties (paginated with limit=50 to satisfy API validation le=50)
  try {
    let offset = 0;
    const limit = 50;
    let total = 0;
    do {
      const propRes = await fetch(`${apiUrl}/v1/public/properties?limit=${limit}&offset=${offset}`, {
        cache: 'no-store',
      });
      if (!propRes.ok) break;
      const propData = await propRes.json();
      total = Number(propData?.total || 0);
      const items = Array.isArray(propData?.items) ? propData.items : [];
      for (const item of items) {
        if (!item?.slug) continue;
        dynamicRoutes.push({
          url: `${baseUrl}/properties/${item.slug}`,
          lastModified: now,
          changeFrequency: 'weekly',
          priority: 0.7,
        });
      }
      offset += items.length;
      if (items.length === 0 || offset >= 500) break;
    } while (offset < total);
  } catch {
    // Non-blocking when API is unreachable
  }

  // 2. Live projects
  try {
    const projRes = await fetch(`${apiUrl}/v1/public/projects`, {
      cache: 'no-store',
    });
    if (projRes.ok) {
      const projData = await projRes.json();
      const projects = Array.isArray(projData?.items)
        ? projData.items
        : Array.isArray(projData?.projects)
          ? projData.projects
          : Array.isArray(projData)
            ? projData
            : [];
      for (const proj of projects) {
        if (!proj?.slug) continue;
        dynamicRoutes.push({
          url: `${baseUrl}/projects/${proj.slug}`,
          lastModified: now,
          changeFrequency: 'weekly',
          priority: 0.7,
        });
      }
    }
  } catch {
    // Non-blocking when API is unreachable
  }

  // 3. Live blogs
  try {
    const blogRes = await fetch(`${apiUrl}/v1/public/blogs?limit=50`, {
      cache: 'no-store',
    });
    if (blogRes.ok) {
      const blogData = await blogRes.json();
      const blogs = Array.isArray(blogData?.items)
        ? blogData.items
        : Array.isArray(blogData)
          ? blogData
          : [];
      for (const post of blogs) {
        if (!post?.slug) continue;
        dynamicRoutes.push({
          url: `${baseUrl}/blogs/${post.slug}`,
          lastModified: now,
          changeFrequency: 'weekly',
          priority: 0.6,
        });
      }
    }
  } catch {
    // Non-blocking when API is unreachable
  }

  return [...staticRoutes, ...dynamicRoutes];
}
