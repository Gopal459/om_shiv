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
  pgAudience?: 'boys_girls' | 'working_professionals';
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
  residential: {
    propertyType: 2,
    lookingType: 1,
    activeType: 'buy',
    activeCategory: '1',
    badge: 'Buy Residential',
    title: 'Residential Properties for Sale in',
    highlight: 'Alwar',
    metaTitle: 'Residential Properties for Sale in Alwar — Flats, Villas & Plots',
    metaDescription:
      'Browse all verified residential properties for sale in Alwar including flats, independent houses, villas, builder floors, and plots.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Residential' },
    ],
    basePath: '/buy/residential',
  },
  'flats-apartments': {
    propertyType: 2,
    lookingSubcatType: 1,
    activeType: 'buy',
    activeSubcat: '1',
    badge: 'Buy Residential',
    title: 'Flats & Apartments for Sale in',
    highlight: 'Alwar',
    metaTitle: 'Flats & Apartments for Sale in Alwar',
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
    metaTitle: 'Independent Villas & Houses for Sale in Alwar',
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
    metaTitle: 'Residential Plots for Sale in Alwar',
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
    metaTitle: 'Commercial Shops, Offices & Showrooms for Sale in Alwar',
    metaDescription:
      'Discover verified commercial shops, offices, and showrooms for sale in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Commercial Spaces' },
    ],
    basePath: '/buy/commercial-spaces',
  },
  'shops-showrooms': {
    propertyType: 2,
    lookingSubcatType: 6,
    activeType: 'buy',
    activeSubcat: '6',
    badge: 'Commercial Sale',
    title: 'Shops & Showrooms for Sale in',
    highlight: 'Alwar',
    metaTitle: 'Commercial Shops & Showrooms for Sale in Alwar',
    metaDescription:
      'Find verified retail shops and commercial showrooms for sale in prime Alwar markets.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Shops & Showrooms' },
    ],
    basePath: '/buy/shops-showrooms',
  },
  industrial: {
    propertyType: 2,
    lookingType: 4,
    activeType: 'buy',
    activeCategory: '4',
    badge: 'Industrial & RIICO',
    title: 'Industrial Plots, Warehouses & Factories in',
    highlight: 'Alwar & RIICO',
    metaTitle: 'Industrial Plots, Warehouses & Factories for Sale in Alwar & RIICO',
    metaDescription:
      'Explore verified RIICO industrial plots, warehouses, cold storages, and factories in Alwar, MIA, Tapukara, Neemrana, and Bhiwadi.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Industrial & Warehouses' },
    ],
    basePath: '/buy/industrial',
  },
  'agricultural-land': {
    propertyType: 2,
    lookingType: 3,
    activeType: 'buy',
    activeCategory: '3',
    badge: 'Agri & Farmhouses',
    title: 'Agricultural Land & Farmhouses in',
    highlight: 'Alwar',
    metaTitle: 'Agricultural Land & Farmhouses for Sale in Alwar',
    metaDescription:
      'Discover verified agricultural land, fertile farm plots, and farmhouses in Kishangarh Bas, Tijara, Ramgarh, and Alwar district.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Buy', href: '/buy' },
      { label: 'Agri Land & Farmhouses' },
    ],
    basePath: '/buy/agricultural-land',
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
    metaTitle: '2 & 3 BHK Flats for Rent in Alwar',
    metaDescription:
      'Rent verified 1, 2 & 3 BHK flats and apartments for families and working professionals in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Rent', href: '/rent' },
      { label: 'Flats & Apartments' },
    ],
    basePath: '/rent/flats-apartments',
  },
  'independent-houses': {
    propertyType: 1,
    lookingSubcatType: 2,
    activeType: 'rent',
    activeSubcat: '2',
    badge: 'Rent Residential',
    title: 'Independent Houses & Villas for Rent in',
    highlight: 'Alwar',
    metaTitle: 'Independent Houses & Villas for Rent in Alwar',
    metaDescription:
      'Rent verified independent houses, duplexes, and villas for families in Alwar.',
    breadcrumbs: [
      { label: 'Home', href: '/' },
      { label: 'Rent', href: '/rent' },
      { label: 'Houses & Villas' },
    ],
    basePath: '/rent/independent-houses',
  },
  'shops-offices': {
    propertyType: 1,
    lookingType: 2,
    activeType: 'rent',
    activeCategory: '2',
    badge: 'Commercial Rent',
    title: 'Shops & Offices for Rent in',
    highlight: 'Alwar',
    metaTitle: 'Commercial Shops & Offices for Rent in Alwar',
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
    metaTitle: 'Industrial Warehouses & Godowns for Rent in Alwar & RIICO',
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
    pgAudience: 'boys_girls',
    activeType: 'pg',
    badge: 'PG & Co-Living',
    title: 'Boys & Girls PG in',
    highlight: 'Alwar',
    metaTitle: 'Boys & Girls PG Accommodations in Alwar',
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
    pgAudience: 'working_professionals',
    activeType: 'pg',
    badge: 'PG & Co-Living',
    title: 'Working Professionals PG in',
    highlight: 'Alwar',
    metaTitle: 'PG for Working Professionals in Alwar',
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

export interface NavLinkGroup {
  group: string;
  href: string;
  items: { label: string; href: string }[];
}

export const BUY_NAV_GROUPS: NavLinkGroup[] = [
  {
    group: 'Residential',
    href: '/buy?category=1',
    items: [
      { label: 'All Residential', href: '/buy?category=1' },
      { label: 'Apartment / Flat', href: '/buy?category=1&subcat=1' },
      { label: 'Independent House / Villa', href: '/buy?category=1&subcat=2' },
      { label: 'Residential Plot / Land', href: '/buy?category=1&subcat=3' },
    ],
  },
  {
    group: 'Commercial',
    href: '/buy?category=2',
    items: [
      { label: 'All Commercial', href: '/buy?category=2' },
      { label: 'Commercial Shop / Showroom', href: '/buy?category=2&subcat=5' },
      { label: 'Commercial Office / Space', href: '/buy?category=2&subcat=6' },
      { label: 'Commercial Plot / Land', href: '/buy?category=2&subcat=7' },
    ],
  },
  {
    group: 'Agriculture',
    href: '/buy?category=3',
    items: [
      { label: 'Agriculture Land', href: '/buy?category=3&subcat=8' },
      { label: 'Farmhouse', href: '/buy?category=3&subcat=9' },
    ],
  },
  {
    group: 'Industrial',
    href: '/buy?category=4',
    items: [
      { label: 'Industrial Plot', href: '/buy?category=4&subcat=10' },
      { label: 'Warehouse / Cold Storage', href: '/buy?category=4&subcat=12' },
      { label: 'Factory', href: '/buy?category=4&subcat=13' },
    ],
  },
];

export const BUY_NAV_LINKS = BUY_NAV_GROUPS.flatMap((g) => g.items);

export const RENT_NAV_GROUPS: NavLinkGroup[] = [
  {
    group: 'Residential',
    href: '/rent?category=1',
    items: [
      { label: 'All Residential', href: '/rent?category=1' },
      { label: 'Apartment / Flat', href: '/rent?category=1&subcat=1' },
      { label: 'Independent House / Villa', href: '/rent?category=1&subcat=2' },
      { label: 'Residential Plot / Land', href: '/rent?category=1&subcat=3' },
    ],
  },
  {
    group: 'Commercial',
    href: '/rent?category=2',
    items: [
      { label: 'All Commercial', href: '/rent?category=2' },
      { label: 'Commercial Shop / Showroom', href: '/rent?category=2&subcat=5' },
      { label: 'Commercial Office / Space', href: '/rent?category=2&subcat=6' },
      { label: 'Commercial Plot / Land', href: '/rent?category=2&subcat=7' },
    ],
  },
  {
    group: 'Agriculture',
    href: '/rent?category=3',
    items: [
      { label: 'Agriculture Land', href: '/rent?category=3&subcat=8' },
      { label: 'Farmhouse', href: '/rent?category=3&subcat=9' },
    ],
  },
  {
    group: 'Industrial',
    href: '/rent?category=4',
    items: [
      { label: 'Industrial Plot', href: '/rent?category=4&subcat=10' },
      { label: 'Warehouse / Cold Storage', href: '/rent?category=4&subcat=12' },
      { label: 'Factory', href: '/rent?category=4&subcat=13' },
    ],
  },
  {
    group: 'PG / Co-Living',
    href: '/pg',
    items: [
      { label: 'All PG / Co-Living', href: '/pg' },
      { label: 'Boys & Girls PG', href: PG_CATEGORY_PRESETS['boys-girls'].basePath },
      { label: 'Working Professionals', href: PG_CATEGORY_PRESETS['working-professionals'].basePath },
    ],
  },
];

export const RENT_NAV_LINKS = RENT_NAV_GROUPS.flatMap((g) => g.items);

export const PG_NAV_LINKS = [
  { label: 'Boys & Girls PG', href: PG_CATEGORY_PRESETS['boys-girls'].basePath },
  { label: 'Working Professionals', href: PG_CATEGORY_PRESETS['working-professionals'].basePath },
];

export const HOMEPAGE_CATEGORY_TILES = [
  { label: 'Residential', href: BUY_CATEGORY_PRESETS.residential.basePath, iconKey: 'residential' as const },
  { label: 'Commercial', href: BUY_CATEGORY_PRESETS['commercial-spaces'].basePath, iconKey: 'commercial' as const },
  { label: 'Plots & Land', href: BUY_CATEGORY_PRESETS['residential-plots'].basePath, iconKey: 'plots' as const },
  { label: 'Projects', href: '/projects', iconKey: 'projects' as const },
  { label: 'PG', href: '/pg', iconKey: 'pg' as const },
  { label: 'Shops', href: BUY_CATEGORY_PRESETS['shops-showrooms'].basePath, iconKey: 'shops' as const },
  { label: 'Industrial', href: BUY_CATEGORY_PRESETS.industrial.basePath, iconKey: 'industrial' as const },
  { label: 'Agri / Farm', href: BUY_CATEGORY_PRESETS['agricultural-land'].basePath, iconKey: 'agri' as const },
];
