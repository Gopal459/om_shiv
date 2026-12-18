import { permanentRedirect } from 'next/navigation';

interface PropertiesPageProps {
  searchParams: Promise<{
    type?: string;
    category?: string;
    subcat?: string;
    search?: string;
    featured?: string;
    sort?: string;
  }>;
}

export default async function PropertiesPage({ searchParams }: PropertiesPageProps) {
  const sp = await searchParams;
  const targetBase =
    sp.type === 'rent' ? '/rent' : sp.type === 'pg' ? '/pg' : '/buy';

  const qs = new URLSearchParams();
  if (sp.category) qs.set('category', sp.category);
  if (sp.subcat) qs.set('subcat', sp.subcat);
  if (sp.search) qs.set('search', sp.search);
  if (sp.featured) qs.set('featured', sp.featured);
  if (sp.sort) qs.set('sort', sp.sort);

  const queryStr = qs.toString();
  permanentRedirect(queryStr ? `${targetBase}?${queryStr}` : targetBase);
}
