export type ListingBadge = 'For Sale' | 'For Rent' | 'PG' | 'Project';
export type ProjectBadge = 'Featured' | 'New Launch' | 'Coming Soon' | 'Ready to Move';

export interface PublicProperty {
  property_id: number;
  propertyid_no: string;
  slug: string;
  title: string;
  property_type: number; // 1=Rent, 2=Buy/Sell, 3=PG
  looking_type: number; // 1=Residential, 2=Commercial, 3=Agricultural, 4=Industrial
  looking_type_label?: string;
  looking_subcat_type: number;
  subcat_label?: string;
  project_name: string | null;
  location: string | null;
  sublocality_address: string | null;
  nearby_area: string | null;
  location_lat?: string | null;
  location_long?: string | null;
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
  owner_phone?: string | null;
  owner_phone_masked?: string | null;
  owner_phone_visibility?: 'FREE' | 'PAID' | 'HIDDEN';
  hide_images?: boolean;
  is_associate_listing?: boolean;
  images: string | null;
  amenities: string | null;
  created_date: string | null;
  modified_date?: string | null;
  description?: string | null;
  facing?: number;
  property_ownership?: number;
  transaction_type?: number;
  source_type?: number;
  pincode?: string;
  street_no?: string | null;
  super_area?: string | null;
  carpet_area?: string | null;
  constructed_area?: string | null;
  noof_floors?: number;
  constructed_floors?: number;
  property_which_floors?: string;
  construction_age?: string;
  garage_parking?: string;
  flooring?: number;
  corner?: number;
  boundary?: number;
  clu?: number;
  room?: number;
  kitchen?: number;
  office?: number;
  toilet?: number;
  shade?: string | null;
  machinery_plant?: string | null;
  priceper_unitvalue?: number;
  extra_charge_apply?: number;
  whichpart_torent?: number;
  floor_torent?: number;
  rentalallow_forid?: string;
  security_deposit?: string | null;
  maintenance_per_month?: string | null;
  available_from?: string | null;
  pets_allowed?: string | null;
  non_veg_allowed?: string | null;
  width_facing_road?: string;
  plot_front?: string | null;
  plot_depth?: string | null;
  plot_size?: string | null;
  feature_furnished?: number;
  furnished_type?: string;
  featurepowerbackup?: number;
  feature_watersupply?: number;
  feature_lift?: number;
  feature_park?: number;
  feature_ownparking?: number;
  feature_visitparking?: number;
  feature_intercomfac?: number;
  feature_clubhosue?: number;
  feature_swimming?: number;
  feature_fitness?: number;
  feature_gatedcomm?: number;
  feature_security?: number;
  feature_electricityconnection?: number;
  nearby_atm?: number;
  nearby_shoppingmall?: number;
  nearby_hospital?: number;
  nearby_school?: number;
  nearby_multiplex?: number;
  nearby_departmental?: number;
  video?: string | null;
  verified_status?: number;
  document_submit?: number;
  document_approve_date?: string | null;
  verification_description?: string | null;
  // UI display helpers
  badge?: ListingBadge;
  imageUrl?: string;
  imageUrls?: string[];
  priceSuffix?: string;
  price_per_sqft?: number | null;
  price_per_gaj?: number | null;
  price_per_bigha?: number | null;
}

export interface LocalityRateItem {
  locality: string;
  avg_per_sqft: number;
  avg_per_gaj: number;
  min_price: number;
  max_price: number;
  listing_count: number;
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

export interface PublicAdBanner {
  id: number;
  title: string;
  imageUrl: string;
  redirectUrl: string;
  openInNewTab: boolean;
  sortOrder: number;
}
