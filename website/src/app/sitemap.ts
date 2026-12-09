import type { MetadataRoute } from 'next';
import { DUMMY_BLOGS, DUMMY_FEATURED_PROPERTIES, DUMMY_LATEST_PROPERTIES, DUMMY_PROJECTS } from '@/data/dummyData';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://Propira.com';
  const now = new Date();

  const staticRoutes = [
    '',
    '/about',
    '/terms-of-use',
    '/privacy-policy',
    '/disclaimer',
    '/grievance',
    '/deal-verification',
    '/properties',
    '/projects',
    '/blogs',
    '/list-property',
    '/services',
    '/franchisee-request',
    '/report-problem',
    '/feedback',
    '/login',
    '/register',
    '/contact',
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: now,
    changeFrequency: 'daily' as const,
    priority: route === '' ? 1.0 : 0.8,
  }));

  const propertyRoutes = [...DUMMY_FEATURED_PROPERTIES, ...DUMMY_LATEST_PROPERTIES, ...DUMMY_PROJECTS].map(
    (item) => ({
      url: `${baseUrl}/properties/${item.slug}`,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })
  );

  const blogRoutes = DUMMY_BLOGS.map((blog) => ({
    url: `${baseUrl}/blogs/${blog.slug}`,
    lastModified: now,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));

  return [...staticRoutes, ...propertyRoutes, ...blogRoutes];
}
