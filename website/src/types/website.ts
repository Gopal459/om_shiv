export type ListingBadge = 'For Sale' | 'For Rent' | 'PG / Co-Living' | 'Project';
export type ProjectBadge = 'Featured' | 'New Launch' | 'Coming Soon' | 'Ready to Move';

export interface PublicProperty {
  property_id: number;
  propertyid_no: string;
  slug: string;
  title: string;
  property_type: number; // 1=Rent, 2=Buy/Sell, 3=PG
  looking_type: number; // 1=Residential, 2=Commercial, 3=Agricultural, 4=Industrial
  looking_subcat_type: number;
  project_name: string | null;
  location: string | null;
  sublocality_address: string | null;
  nearby_area: string | null;
  noof_bhk: number;
  baathroom: number;
  balcony?: number;
  area: string;
  area_unit_label: string;
  expected_price: number;
  price_negociable: number;
  possession_status: number;
  is_exclusive: number;
  hide_owner_phone?: boolean;
  is_associate_listing?: boolean;
  images: string | null;
  amenities: string | null;
  created_date: string | null;
  description?: string | null;
  facing?: number;
  property_ownership?: number;
  width_facing_road?: string;
  feature_furnished?: number;
  furnished_type?: string;
  featurepowerbackup?: number;
  feature_watersupply?: number;
  feature_lift?: number;
  feature_park?: number;
  feature_ownparking?: number;
  feature_gatedcomm?: number;
  feature_security?: number;
  // UI display helpers
  badge?: ListingBadge;
  imageUrl?: string;
  priceSuffix?: string;
}

export interface PublicProject {
  id: number;
  slug: string;
  name: string;
  locality: string;
  badge: ProjectBadge;
  description: string;
  config: string;
  areaRange: string;
  statusText: string;
  startingPrice: string;
  imageUrl: string;
  isPrimary?: boolean;
}

export interface PublicTestimonial {
  id: number;
  name: string;
  role: string;
  location: string;
  quote: string;
  rating: number;
  avatarUrl: string;
}

export interface PublicBlog {
  blog_id: number;
  title: string;
  title_hindi?: string;
  slug: string;
  excerpt: string;
  content?: string;
  content_hindi?: string;
  category_name: string;
  tags?: string[];
  views?: number;
  published_at: string;
  read_time: string;
  featured_image: string;
  author_name?: string;
}
