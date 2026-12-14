import type { MetadataRoute } from 'next';

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://Propira.com';
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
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

  const dynamicRoutes: MetadataRoute.Sitemap = [];

  try {
    const propRes = await fetch(`${apiUrl}/v1/public/properties?limit=500`, {
      next: { revalidate: 300 },
    });
    if (propRes.ok) {
      const propData = await propRes.json();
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
    }
  } catch {
    // Non-blocking when API is unreachable at build time
  }

  try {
    const projRes = await fetch(`${apiUrl}/v1/public/projects`, {
      next: { revalidate: 300 },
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
    // Non-blocking when API is unreachable at build time
  }

  return [...staticRoutes, ...dynamicRoutes];
}
