export function slugifySegment(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function unslugifyLocality(slug: string): string {
  const decoded = decodeURIComponent(slug).replace(/-/g, ' ').trim();
  if (!decoded) return '';
  return decoded.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export interface SeoListingPreset {
  propertyType?: number;
  lookingType?: number;
  lookingSubcatType?: number;
  featured?: boolean;
  search?: string;
  activeType?: string;
  activeCategory?: string;
  activeSubcat?: string;
  badge: string;
  title: string;
  highlight: string;
  metaTitle: string;
  metaDescription: string;
  breadcrumbs: { label: string; href?: string }[];
  basePath: string;
}

export const BUY_CATEGORY_PRESETS: Record<string, SeoListingPreset> = {
  'flats-apartments': {
    propertyType: 2,
    lookingSubcatType: 1,
    activeType: 'buy',
    activeSubcat: '1',
    badge: 'Buy Residential',
    title: 'Flats & Apartments for Sale in',
    highlight: 'Alwar',
    metaTitle: 'Flats & Apartments for Sale in Alwar | AlwarMap.com',
    metaDescription:
      'Browse verified 1, 2, 3 & 4 BHK flats and apartments for sale in Alwar, Scheme No. 3, Tijara Road, and Bhiwadi.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Flats & Apartments' },
    ],
    basePath: '/buy/flats-apartments',
  },
  'independent-villas': {
    propertyType: 2,
    lookingSubcatType: 2,
    activeType: 'buy',
    activeSubcat: '2',
    badge: 'Buy Residential',
    title: 'Independent Houses & Villas in',
    highlight: 'Alwar',
    metaTitle: 'Independent Villas & Houses for Sale in Alwar | AlwarMap.com',
    metaDescription:
      'Explore verified independent houses, duplexes, and villas for sale in prime localities of Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Independent Villas' },
    ],
    basePath: '/buy/independent-villas',
  },
  'residential-plots': {
    propertyType: 2,
    lookingSubcatType: 3,
    activeType: 'buy',
    activeSubcat: '3',
    badge: 'Plots & Land',
    title: 'Residential Plots for Sale in',
    highlight: 'Alwar',
    metaTitle: 'Residential Plots for Sale in Alwar | AlwarMap.com',
    metaDescription:
      'Find UIT approved and gated colony residential plots for sale in Alwar, Tijara Road, and Tapukara.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Residential Plots' },
    ],
    basePath: '/buy/residential-plots',
  },
  'commercial-spaces': {
    propertyType: 2,
    lookingType: 2,
    activeType: 'buy',
    activeCategory: '2',
    badge: 'Commercial Sale',
    title: 'Commercial Spaces for Sale in',
    highlight: 'Alwar',
    metaTitle: 'Commercial Shops, Offices & Showrooms for Sale in Alwar | AlwarMap.com',
    metaDescription:
      'Discover verified commercial shops, offices, and showrooms for sale in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Commercial Spaces' },
    ],
    basePath: '/buy/commercial-spaces',
  },
};

export const RENT_CATEGORY_PRESETS: Record<string, SeoListingPreset> = {
  'flats-apartments': {
    propertyType: 1,
    lookingSubcatType: 1,
    activeType: 'rent',
    activeSubcat: '1',
    badge: 'Rent Residential',
    title: 'Flats & Apartments for Rent in',
    highlight: 'Alwar',
    metaTitle: '2 & 3 BHK Flats for Rent in Alwar | AlwarMap.com',
    metaDescription:
      'Rent verified 1, 2 & 3 BHK flats and apartments for families and working professionals in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Rent', href: '/rent' },
      { label: 'Flats & Apartments' },
    ],
    basePath: '/rent/flats-apartments',
  },
  'shops-offices': {
    propertyType: 1,
    lookingType: 2,
    activeType: 'rent',
    activeCategory: '2',
    badge: 'Commercial Rent',
    title: 'Shops & Offices for Rent in',
    highlight: 'Alwar',
    metaTitle: 'Commercial Shops & Offices for Rent in Alwar | AlwarMap.com',
    metaDescription:
      'Find verified retail shops, showrooms, and office spaces for rent in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Rent', href: '/rent' },
      { label: 'Shops & Offices' },
    ],
    basePath: '/rent/shops-offices',
  },
  'industrial-warehouses': {
    propertyType: 1,
    lookingType: 4,
    activeType: 'rent',
    activeCategory: '4',
    badge: 'Industrial Rent',
    title: 'Industrial Warehouses for Rent in',
    highlight: 'Alwar & RIICO',
    metaTitle: 'Industrial Warehouses & Godowns for Rent in Alwar & RIICO | AlwarMap.com',
    metaDescription:
      'Lease verified industrial sheds, factories, and warehouses in Alwar, RIICO, Neemrana, and Bhiwadi.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Rent', href: '/rent' },
      { label: 'Industrial Warehouses' },
    ],
    basePath: '/rent/industrial-warehouses',
  },
};

export const PG_CATEGORY_PRESETS: Record<string, SeoListingPreset> = {
  'boys-girls': {
    propertyType: 3,
    activeType: 'pg',
    badge: 'PG & Co-Living',
    title: 'Boys & Girls PG in',
    highlight: 'Alwar',
    metaTitle: 'Boys & Girls PG Accommodations in Alwar | AlwarMap.com',
    metaDescription:
      'Verified boys and girls PG accommodations with meals and Wi-Fi in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'PG / Co-Living', href: '/pg' },
      { label: 'Boys & Girls PG' },
    ],
    basePath: '/pg/boys-girls',
  },
  'working-professionals': {
    propertyType: 3,
    activeType: 'pg',
    badge: 'PG & Co-Living',
    title: 'Working Professionals PG in',
    highlight: 'Alwar',
    metaTitle: 'PG for Working Professionals in Alwar | AlwarMap.com',
    metaDescription:
      'Comfortable private and sharing PG rooms for working professionals in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'PG / Co-Living', href: '/pg' },
      { label: 'Working Professionals' },
    ],
    basePath: '/pg/working-professionals',
  },
};
