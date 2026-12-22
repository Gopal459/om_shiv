import {
  DUMMY_BLOGS,
  DUMMY_FEATURED_PROPERTIES,
  DUMMY_LATEST_PROPERTIES,
  DUMMY_PROJECTS,
  DUMMY_TESTIMONIALS,
} from '@/data/dummyData';
import { getReferralCodeCookie, getSavedUtmParams } from '@/lib/utm';
import type {
  ListingBadge,
  PublicAdBanner,
  PublicBlog,
  PublicProject,
  PublicProperty,
  PublicTestimonial,
} from '@/types/website';

const configuredApiBase = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');

// On the server (SSR/ISR) fetch needs an absolute URL. In the browser we fall
// back to same-origin relative URLs so Next.js rewrites can proxy /v1 and
// /uploads to the backend. This keeps enquiries working regardless of which
// host/IP the site is opened from (previously hardcoded 127.0.0.1 caused
// "Failed to fetch" whenever the backend was not on the viewer's machine).
export const API_BASE =
  configuredApiBase || (typeof window === 'undefined' ? 'http://127.0.0.1:8000' : '');

export function formatInrPrice(price: number): string {
  if (!price || price <= 0) return 'Price on Request';
  if (price >= 10_000_000) {
    const cr = Number((price / 10_000_000).toFixed(2));
    return `₹${cr} Cr`;
  }
  if (price >= 100_000) {
    const l = Number((price / 100_000).toFixed(2));
    return `₹${l} L`;
  }
  return `₹${Math.round(price).toLocaleString('en-IN')}`;
}

export function stripHtmlAndTruncate(raw?: string | null, maxLen = 90): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trim()}…`;
}

export function formatPossessionDate(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIdx = Number(isoMatch[2]) - 1;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${months[monthIdx]} ${year}`;
    }
  }
  return trimmed;
}

function normalizeSingleImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/uploads/')) {
    return `${API_BASE}${trimmed}`;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return `${API_BASE}/${trimmed.replace(/^\/+/, '')}`;
}

export function resolveImageUrls(raw?: string | null, fallback = '/images/prop-apartment.svg'): string[] {
  if (!raw) return [fallback];
  const trimmed = raw.trim();
  let list: string[] = [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        list = parsed.filter((u): u is string => typeof u === 'string').map((u) => u.trim());
      }
    } catch {
      list = [];
    }
  } else {
    list = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  const normalized = list.map(normalizeSingleImageUrl).filter(Boolean);
  return normalized.length > 0 ? normalized : [fallback];
}

export function resolveImageUrl(raw?: string | null, fallback = '/images/prop-apartment.svg'): string {
  return resolveImageUrls(raw, fallback)[0];
}

function enrichProperty(item: PublicProperty, idx: number): PublicProperty {
  const badge: ListingBadge =
    item.badge ||
    (item.property_type === 1
      ? 'For Rent'
      : item.property_type === 3
        ? 'PG / Co-Living'
        : 'For Sale');
  const defaultImgs = [
    '/images/prop-villa-scheme3.svg',
    '/images/prop-apartment.svg',
    '/images/prop-plot.svg',
    '/images/project-alwar-greens.svg',
    '/images/prop-commercial.svg',
  ];
  const fallbackImg = defaultImgs[idx % defaultImgs.length];
  if (item.hide_images) {
    return {
      ...item,
      badge,
      priceSuffix: item.priceSuffix ?? (item.property_type === 1 || item.property_type === 3 ? '/ month' : ''),
      imageUrl: undefined,
      imageUrls: [],
    };
  }
  const resolvedUrls =
    item.imageUrls && item.imageUrls.length > 0
      ? item.imageUrls
      : item.imageUrl
        ? [item.imageUrl]
        : resolveImageUrls(item.images, fallbackImg);
  return {
    ...item,
    badge,
    priceSuffix: item.priceSuffix ?? (item.property_type === 1 || item.property_type === 3 ? '/ month' : ''),
    imageUrl: resolvedUrls[0],
    imageUrls: resolvedUrls,
  };
}

export interface PublicPropertiesQuery {
  property_type?: number;
  looking_type?: number;
  looking_types?: number[];
  looking_subcat_type?: number;
  looking_subcat_types?: number[];
  transaction_type?: number;
  source_type?: number;
  bhk?: number;
  furnished_type?: string;
  pg_gender?: number;
  pg_room_type?: number;
  pg_food_option?: number;
  pg_audience?: string;
  min_price?: number;
  max_price?: number;
  city?: string;
  featured?: boolean;
  search?: string;
  sort?: 'featured' | 'newest' | 'price_asc' | 'price_desc';
  limit?: number;
  offset?: number;
}

export async function fetchPublicPropertiesPaged(
  params?: PublicPropertiesQuery
): Promise<{ total: number; items: PublicProperty[] }> {
  try {
    const qs = new URLSearchParams();
    if (params?.property_type) qs.set('property_type', String(params.property_type));
    if (params?.looking_types && params.looking_types.length > 0) {
      qs.set('looking_types', params.looking_types.join(','));
    } else if (params?.looking_type) {
      qs.set('looking_type', String(params.looking_type));
    }
    if (params?.looking_subcat_types && params.looking_subcat_types.length > 0) {
      qs.set('looking_subcat_types', params.looking_subcat_types.join(','));
    } else if (params?.looking_subcat_type) {
      qs.set('looking_subcat_type', String(params.looking_subcat_type));
    }
    if (params?.transaction_type) qs.set('transaction_type', String(params.transaction_type));
    if (params?.source_type) qs.set('source_type', String(params.source_type));
    if (params?.bhk) qs.set('bhk', String(params.bhk));
    if (params?.furnished_type) qs.set('furnished_type', params.furnished_type);
    if (params?.pg_gender) qs.set('pg_gender', String(params.pg_gender));
    if (params?.pg_room_type) qs.set('pg_room_type', String(params.pg_room_type));
    if (params?.pg_food_option) qs.set('pg_food_option', String(params.pg_food_option));
    if (params?.pg_audience) qs.set('pg_audience', params.pg_audience);
    if (params?.min_price != null) qs.set('min_price', String(params.min_price));
    if (params?.max_price != null) qs.set('max_price', String(params.max_price));
    if (params?.city) qs.set('city', params.city);
    if (params?.featured) qs.set('featured', 'true');
    if (params?.search) qs.set('search', params.search);
    if (params?.sort) qs.set('sort', params.sort);
    qs.set('limit', String(params?.limit ?? 12));
    qs.set('offset', String(params?.offset ?? 0));

    const res = await fetch(`${API_BASE}/v1/public/properties?${qs.toString()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      const rawItems: PublicProperty[] = Array.isArray(data?.items) ? data.items : [];
      return {
        total: Number(data?.total ?? rawItems.length),
        items: rawItems.map((it, idx) => enrichProperty(it, idx + (params?.offset ?? 0))),
      };
    }
  } catch {
    // Graceful fallback below
  }
  return { total: 0, items: [] };
}

export interface AISearchUnderstoodState {
  intent_type?: string | null;
  location?: string | null;
  property_type?: string | null;
  bedrooms?: number | null;
  budget_min?: number | null;
  budget_max?: number | null;
  area?: string | null;
  purpose?: string | null;
  preferences?: string[];
}

export interface AISearchResponse {
  success: boolean;
  intent?: string;
  query: string;
  understood?: AISearchUnderstoodState;
  parsed_filters: Record<string, any>;
  confidence_score: number;
  clarification_needed: boolean;
  clarifying_question?: string | null;
  assistant_message?: string;
  missing_fields?: string[];
  next_question?: string | null;
  suggestions?: string[];
  suggested_chips: string[];
  ready_for_search?: boolean;
  redirect_url?: string | null;
  action_label?: string | null;
  relaxation_applied: boolean;
  relaxation_reason?: string | null;
  cache_hit: boolean;
  fast_path: boolean;
  response_text: string;
  total_found: number;
  items: PublicProperty[];
}

export async function aiSearchProperties(payload: {
  query: string;
  tab?: string;
  previous_filters?: Record<string, any> | null;
  search_state?: AISearchUnderstoodState | null;
  history?: { role: 'user' | 'assistant'; content: string }[];
  language?: string;
}): Promise<AISearchResponse | null> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/ai-search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawItems: PublicProperty[] = Array.isArray(data?.items) ? data.items : [];
    return {
      ...data,
      items: rawItems.map((it, idx) => enrichProperty(it, idx)),
    };
  } catch {
    return null;
  }
}

export async function aiSearchPropertiesStream(
  payload: {
    query: string;
    tab?: string;
    previous_filters?: Record<string, any> | null;
    search_state?: AISearchUnderstoodState | null;
    history?: { role: 'user' | 'assistant'; content: string }[];
    language?: string;
  },
  callbacks: {
    onMeta?: (meta: Partial<AISearchResponse>) => void;
    onDelta?: (chunk: string) => void;
    onDone?: (res: AISearchResponse | null) => void;
  }
): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/ai-search/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
    });
    if (!res.ok || !res.body) return false;

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const part of parts) {
        const line = part
          .split('\n')
          .find((l) => l.startsWith('data:'));
        if (!line) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const evt = JSON.parse(jsonStr);
          if (evt.type === 'meta') {
            const rawItems: PublicProperty[] = Array.isArray(evt.items) ? evt.items : [];
            callbacks.onMeta?.({
              ...evt,
              items: rawItems.map((it, idx) => enrichProperty(it, idx)),
            });
          } else if (evt.type === 'delta' && evt.content) {
            callbacks.onDelta?.(String(evt.content));
          } else if (evt.type === 'done') {
            if (evt.result) {
              const rawItems: PublicProperty[] = Array.isArray(evt.result.items) ? evt.result.items : [];
              callbacks.onDone?.({
                ...evt.result,
                items: rawItems.map((it, idx) => enrichProperty(it, idx)),
              });
            } else {
              callbacks.onDone?.(null);
            }
          }
        } catch {
          // Ignore malformed partial chunk
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

export interface AIDocsSource {
  document_id: number;
  document_title: string;
  filename: string;
  category: string;
  department?: string | null;
  subject?: string | null;
  issue_date?: string | null;
  effective_date?: string | null;
  source_url?: string | null;
  rule_status?: string;
  score: number;
  snippet: string;
}

export interface GuidePortalLink {
  code: string;
  name: string;
  department: string;
  url: string;
  mode: 'LIVE_LINK_C' | 'MANUAL_D' | string;
  description: string;
}

export interface AIDocsChatResponse {
  success: boolean;
  query: string;
  answer: string;
  sources: AIDocsSource[];
  official_live_links?: GuidePortalLink[];
  manual_team_links?: GuidePortalLink[];
  verified_match?: boolean;
  unanswered_query_id?: number | null;
  suggestions: string[];
  cache_hit: boolean;
  latency_ms: number;
}

export async function askDocumentAI(payload: {
  query: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
  top_k?: number;
}): Promise<AIDocsChatResponse | null> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/ai-docs-chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function askDocumentAIStream(
  payload: {
    query: string;
    history?: { role: 'user' | 'assistant'; content: string }[];
    top_k?: number;
  },
  callbacks: {
    onMeta?: (meta: {
      sources?: AIDocsSource[];
      official_live_links?: GuidePortalLink[];
      manual_team_links?: GuidePortalLink[];
    }) => void;
    onDelta?: (chunk: string) => void;
    onDone?: (finalRes: Partial<AIDocsChatResponse>) => void;
  }
): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/ai-docs-chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
    });
    if (!res.ok || !res.body) return false;

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const part of parts) {
        const line = part
          .split('\n')
          .find((l) => l.startsWith('data:'));
        if (!line) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const evt = JSON.parse(jsonStr);
          if (evt.type === 'meta') {
            callbacks.onMeta?.(evt);
          } else if (evt.type === 'delta' && evt.content) {
            callbacks.onDelta?.(String(evt.content));
          } else if (evt.type === 'done') {
            callbacks.onDone?.(evt);
          }
        } catch {
          // Ignore partial/malformed SSE chunk
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function escalateGuideQueryToTeam(payload: {
  query: string;
  unanswered_query_id?: number | null;
  user_name?: string;
  user_phone?: string;
}): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/guide-escalate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchPublicProperties(params?: PublicPropertiesQuery): Promise<PublicProperty[]> {
  try {
    const paged = await fetchPublicPropertiesPaged(params);
    if (paged.items.length > 0) {
      return paged.items;
    }
  } catch {
    // Graceful fallback to dummy data when backend is unreachable
  }

  // Filter dummy items to match query parameters
  const combined = params?.featured
    ? DUMMY_FEATURED_PROPERTIES
    : [...DUMMY_FEATURED_PROPERTIES, ...DUMMY_LATEST_PROPERTIES];

  return combined.filter((p) => {
    if (params?.property_type && p.property_type !== params.property_type) return false;
    if (params?.looking_type && p.looking_type !== params.looking_type) return false;
    if (params?.looking_subcat_type && p.looking_subcat_type !== params.looking_subcat_type) return false;
    if (params?.search) {
      const q = params.search.toLowerCase();
      const hay = `${p.title} ${p.project_name || ''} ${p.location || ''} ${p.nearby_area || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export async function fetchPublicPropertiesByIds(ids: number[]): Promise<PublicProperty[]> {
  if (!ids || ids.length === 0) return [];
  const uniqueIds = Array.from(new Set(ids.filter((n) => Number.isFinite(n) && n > 0)));
  if (uniqueIds.length === 0) return [];

  let liveItems: PublicProperty[] = [];
  try {
    const qs = new URLSearchParams({
      ids: uniqueIds.join(','),
      limit: String(Math.min(50, Math.max(12, uniqueIds.length))),
    });
    const res = await fetch(`${API_BASE}/v1/public/properties?${qs.toString()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      const items: PublicProperty[] = Array.isArray(data?.items) ? data.items : [];
      liveItems = items.map((it, idx) => enrichProperty(it, idx));
    }
  } catch {
    // Graceful fallback below
  }

  const foundIds = new Set(liveItems.map((p) => p.property_id));
  const combinedDummy = [...DUMMY_FEATURED_PROPERTIES, ...DUMMY_LATEST_PROPERTIES];
  const dummyMatches = combinedDummy.filter(
    (p) => uniqueIds.includes(p.property_id) && !foundIds.has(p.property_id)
  );
  return [...liveItems, ...dummyMatches];
}

export async function fetchPublicPropertyBySlug(slug: string): Promise<PublicProperty | null> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/properties/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      return enrichProperty(data as PublicProperty, 0);
    }
  } catch {
    // fallback
  }
  const allDummy = [...DUMMY_FEATURED_PROPERTIES, ...DUMMY_LATEST_PROPERTIES];
  return (
    allDummy.find((p) => p.slug === slug || p.propertyid_no === slug || String(p.property_id) === slug) ||
    null
  );
}

export interface PublicProjectDetail extends PublicProject {
  rera_number?: string;
  launching_date?: string;
  possession_date?: string;
  builder_name?: string;
  builder_mobile?: string;
  builder_est_year?: string;
  builder_total_projects?: number;
  about_builder?: string;
  total_area?: string;
  total_units?: number;
  no_of_bhk?: number;
  category?: string;
  property_type?: string;
  location_lat?: string;
  location_long?: string;
  updated_at?: string;
  flors_data?: { name: string; size?: string; unit?: string; price?: string; image?: string }[];
  specifications?: Record<string, string>;
  nearby_facilities?: string[];
  reference_images?: string[];
  brochre_image?: string;
}

function mapBackendProject(p: any): PublicProjectDetail {
  const refs = Array.isArray(p.reference_images) ? p.reference_images.map((u: string) => resolveImageUrl(u)) : [];
  const flors = Array.isArray(p.flors_data)
    ? p.flors_data.map((fp: any) => ({
        ...fp,
        image: fp.image ? resolveImageUrl(fp.image) : '',
      }))
    : [];
  const priceFrom = Number(p.price_from || 0);
  const priceTo = Number(p.price_to || 0);
  const priceText =
    priceFrom > 0 && priceTo > priceFrom
      ? `${formatInrPrice(priceFrom)} - ${formatInrPrice(priceTo)}`
      : priceFrom > 0
        ? `Starting ${formatInrPrice(priceFrom)}`
        : 'Price on Request';

  const configText =
    flors.length > 0
      ? flors.map((f: any) => f.name).slice(0, 2).join(', ')
      : `${p.no_of_bhk || 1} BHK ${p.property_type || 'Residences'}`;

  return {
    id: p.project_id,
    slug: p.project_slug,
    name: p.project_name,
    locality: [p.location, p.city].filter(Boolean).join(', '),
    badge: p.segment === 2 ? 'New Launch' : 'Featured',
    startingPrice: priceText,
    config: configText,
    areaRange: p.min_size && p.max_size ? `${p.min_size} - ${p.max_size} Sq.Ft` : p.total_area || 'Multiple Sizes',
    statusText: p.possession_status || 'Under Construction',
    description: p.about_project || `${p.category || 'Residential'} project in ${p.location || 'Alwar'}.`,
    imageUrl: refs[0] || '/images/prop-apartment.svg',
    rera_number: p.rera_number || undefined,
    launching_date: p.launching_date || undefined,
    possession_date: p.possession_date || undefined,
    builder_name: p.builder_name || undefined,
    builder_mobile: p.builder_mobile || undefined,
    builder_est_year: p.builder_est_year || undefined,
    builder_total_projects: p.builder_total_projects || 0,
    about_builder: p.about_builder || undefined,
    total_area: p.total_area || undefined,
    total_units: p.total_units || 0,
    no_of_bhk: p.no_of_bhk || 1,
    category: p.category || 'Residential',
    property_type: p.property_type || 'Apartment / Flat',
    location_lat: p.location_lat || undefined,
    location_long: p.location_long || undefined,
    updated_at: p.updated_at || p.created_at || undefined,
    flors_data: flors,
    specifications: p.specifications || {},
    nearby_facilities: Array.isArray(p.nearby_facilities) ? p.nearby_facilities : [],
    reference_images: refs.length > 0 ? refs : ['/images/prop-apartment.svg'],
    brochre_image: p.brochre_image ? resolveImageUrl(p.brochre_image) : undefined,
  };
}

export async function fetchPublicProjects(search?: string): Promise<PublicProjectDetail[]> {
  try {
    const qs = new URLSearchParams({ limit: '24' });
    if (search && search.trim()) qs.set('search', search.trim());
    const res = await fetch(`${API_BASE}/v1/public/projects?${qs.toString()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      if (items.length > 0) {
        return items.map(mapBackendProject);
      }
    }
  } catch {
    // fallback below
  }
  return DUMMY_PROJECTS.map((d) => ({ ...d, reference_images: [d.imageUrl] }));
}

export async function fetchPublicProjectBySlug(slug: string): Promise<PublicProjectDetail | null> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/projects/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.project_id) return mapBackendProject(data);
    }
  } catch {
    // fallback below
  }
  const dummy = DUMMY_PROJECTS.find((p) => p.slug === slug || String(p.id) === slug);
  return dummy ? { ...dummy, reference_images: [dummy.imageUrl] } : null;
}

export async function submitProjectLead(payload: {
  project_id: number;
  contact_name: string;
  phone_code?: string;
  contact_mobile: string;
  contact_email?: string;
  terms_accepted?: boolean;
  marketing_consent?: boolean;
  referral_code?: string;
}): Promise<{ enquiry_id: number; lead_id: number; lead_code: string; message: string }> {
  const utm = getSavedUtmParams();
  const refCode = payload.referral_code || getReferralCodeCookie();
  const res = await fetch(`${API_BASE}/v1/public/projects/lead`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone_code: '+91',
      ...utm,
      ...(refCode ? { referral_code: refCode } : {}),
      ...payload,
    }),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Could not submit project enquiry.'));
  return res.json();
}

export async function fetchPublicTestimonials(): Promise<PublicTestimonial[]> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/testimonials`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      if (items.length > 0) {
        return items.map((t: any) => ({
          id: t.id,
          name: t.name,
          role: t.role || 'Home Buyer',
          location: t.location || 'Alwar',
          quote: t.quote,
          rating: Number(t.rating || 5),
          avatarUrl: t.avatarUrl || t.avatar_url ? resolveImageUrl(t.avatarUrl || t.avatar_url) : '',
        }));
      }
    }
  } catch {
    // Graceful fallback below
  }
  return DUMMY_TESTIMONIALS;
}

function mapBackendBlog(b: any, fallbackImg = '/images/blog-localities.svg'): PublicBlog {
  const rawDate = b.blog_date || b.created_date;
  const formattedDate = rawDate
    ? new Date(rawDate).toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric',
      })
    : 'Jan 2025';
  const resolvedAuthor =
    b.author_details?.name ||
    (b.author_name && !/^\d+$/.test(String(b.author_name).trim()) ? b.author_name : null) ||
    'Propira Editorial';
  const catName =
    (Array.isArray(b.category_names) && b.category_names.length > 0
      ? b.category_names.join(', ')
      : b.category_name) || 'Property Guide';

  return {
    blog_id: b.blog_id ?? 1,
    title: b.blog_title || b.title || 'Alwar Real Estate Insight',
    title_hindi: b.blog_title_hindi || undefined,
    slug: b.slug || `blog-${b.blog_id ?? 1}`,
    excerpt: b.short_description || b.meta_description || 'Read the latest insights from Propira.com.',
    content: b.description || b.short_description || '',
    content_hindi: b.description_hindi || undefined,
    category_name: catName,
    tags: Array.isArray(b.tag_names) ? b.tag_names : undefined,
    views: typeof b.total_view === 'number' ? b.total_view : 2183,
    published_at: formattedDate,
    read_time: '5 min read',
    featured_image: resolveImageUrl(b.image || b.featured_image, fallbackImg),
    author_name: resolvedAuthor,
  };
}

export async function fetchPublicBlogs(limit = 10): Promise<PublicBlog[]> {
  try {
    const res = await fetch(`${API_BASE}/v1/blogs?status=1&limit=${limit}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      if (items.length > 0) {
        return items.map((b: any, idx: number) =>
          mapBackendBlog(b, DUMMY_BLOGS[idx % DUMMY_BLOGS.length].featured_image)
        );
      }
    }
  } catch {
    // fallback
  }
  return DUMMY_BLOGS.slice(0, limit);
}

export async function fetchPublicBlogBySlug(slug: string): Promise<PublicBlog | null> {
  try {
    const res = await fetch(`${API_BASE}/v1/blogs/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const b = await res.json();
      return mapBackendBlog(b, '/images/blog-localities.svg');
    }
  } catch {
    // fallback
  }
  return DUMMY_BLOGS.find((b) => b.slug === slug || String(b.blog_id) === slug) || null;
}

export async function parseApiError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  const detail = data?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((item: any) => {
        const msg = typeof item?.msg === 'string' ? item.msg.replace(/^Value error,\s*/i, '') : '';
        const field = Array.isArray(item?.loc) ? String(item.loc[item.loc.length - 1] || '') : '';
        if (field === 'owner_mobile' || field === 'mobile') return 'Please enter a valid 10-digit mobile number.';
        if (field === 'expected_price') return 'Please enter a valid price greater than 0.';
        return msg;
      })
      .filter(Boolean);
    if (msgs.length > 0) return msgs.join(' ');
  }
  return fallback;
}

export async function submitLeadIntake(payload: {
  source?: string;
  full_name: string;
  mobile: string;
  email?: string;
  lead_type?: string;
  related_listing_id?: string;
  preferred_locality?: string;
  budget_max?: number;
  referral_code?: string;
  terms_accepted?: boolean;
  marketing_consent?: boolean;
}) {
  const utm = getSavedUtmParams();
  const refCode = payload.referral_code || getReferralCodeCookie();
  const res = await fetch(`${API_BASE}/v1/intake/lead`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: payload.source || 'WEBSITE_INQUIRY',
      preferred_city: 'Alwar',
      ...utm,
      ...(refCode ? { referral_code: refCode } : {}),
      ...payload,
    }),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Could not submit inquiry.'));
  return res.json();
}

export async function submitCallback(payload: {
  name: string;
  mobile_number: string;
  message?: string;
  property_id?: number;
  property_code?: string;
  terms_accepted?: boolean;
  marketing_consent?: boolean;
}) {
  const utm = getSavedUtmParams();
  const res = await fetch(`${API_BASE}/v1/intake/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone_code: '+91', ...utm, ...payload }),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Could not submit callback request.'));
  return res.json();
}

export async function submitWebsiteInquiry(payload: {
  inquiry_type: string;
  full_name: string;
  mobile: string;
  email?: string;
  details?: Record<string, unknown>;
  terms_accepted?: boolean;
  marketing_consent?: boolean;
}) {
  const utm = getSavedUtmParams();
  const res = await fetch(`${API_BASE}/v1/intake/inquiry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...utm, ...payload }),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Could not submit form.'));
  return res.json();
}

export async function submitFeedback(
  payload: {
    rating: string;
    email?: string;
    mobile?: string;
    message: string;
  },
  token?: string | null
): Promise<{ status: string; verified?: boolean; feedback_id: number; mobile: string; message: string; dev_otp?: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/v1/feedback/submit`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Unable to submit feedback right now.'));
  return res.json();
}

export async function verifyFeedbackOtp(payload: {
  mobile: string;
  otp: string;
}): Promise<{ verified: boolean; feedback_id: number; message: string }> {
  const res = await fetch(`${API_BASE}/v1/feedback/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Invalid OTP'));
  return res.json();
}

export interface PublicSitePage {
  id: number;
  slug: string;
  badge: string;
  title: string;
  highlight: string;
  subtitle: string;
  meta_line: string;
  content_html: string;
  is_active: number;
  updated_by: string;
  updated_at: string | null;
}

export async function fetchPublicSitePage(slug: string): Promise<PublicSitePage | null> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/pages/${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as PublicSitePage;
  } catch {
    return null;
  }
}

export async function fetchPublicLocalityRates(
  locality?: string
): Promise<import('@/types/website').LocalityRateItem[]> {
  try {
    const qs = locality ? `?locality=${encodeURIComponent(locality)}` : '';
    const res = await fetch(`${API_BASE}/v1/public/locality-rates${qs}`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}

export interface LiveLocalityItem {
  name: string;
  count: number;
}

export interface LiveLocalitiesResponse {
  localities: LiveLocalityItem[];
  projects: LiveLocalityItem[];
}

let _liveLocalitiesCache: LiveLocalitiesResponse | null = null;
let _liveLocalitiesPromise: Promise<LiveLocalitiesResponse> | null = null;

export async function fetchPublicLiveLocalities(): Promise<LiveLocalitiesResponse> {
  if (_liveLocalitiesCache) return _liveLocalitiesCache;
  if (_liveLocalitiesPromise) return _liveLocalitiesPromise;
  _liveLocalitiesPromise = fetch(`${API_BASE}/v1/public/live-localities`, {
    cache: 'no-store',
  })
    .then(async (res) => {
      if (!res.ok) return { localities: [], projects: [] };
      const data = await res.json();
      const parsed: LiveLocalitiesResponse = {
        localities: Array.isArray(data?.localities) ? data.localities : [],
        projects: Array.isArray(data?.projects) ? data.projects : [],
      };
      if (parsed.localities.length > 0 || parsed.projects.length > 0) {
        _liveLocalitiesCache = parsed;
      }
      return parsed;
    })
    .catch(() => ({ localities: [], projects: [] }))
    .finally(() => {
      _liveLocalitiesPromise = null;
    });
  return _liveLocalitiesPromise;
}

export interface CompareAiItemNote {
  property_id: number;
  title: string;
  location: string;
  pros: string[];
  cons: string[];
}

export interface CompareAiSummaryResponse {
  language: 'en' | 'hi';
  overview: string;
  disclaimer: string;
  items: CompareAiItemNote[];
  spoken_text: string;
}

export interface AddressAutocompleteSuggestion {
  description: string;
  main_text?: string;
  secondary_text?: string;
  place_id?: string;
}

export interface AddressAutocompleteResponse {
  provider: 'google' | 'nominatim' | 'none';
  suggestions: AddressAutocompleteSuggestion[];
}

export async function fetchAddressAutocomplete(
  query: string,
  city?: string,
  signal?: AbortSignal
): Promise<AddressAutocompleteResponse> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { provider: 'none', suggestions: [] };
  }
  try {
    const qs = new URLSearchParams({ q: trimmed });
    if (city && city.trim()) qs.set('city', city.trim());
    const res = await fetch(
      `${API_BASE}/v1/properties/geocode/autocomplete?${qs.toString()}`,
      { cache: 'no-store', signal }
    );
    if (!res.ok) return { provider: 'none', suggestions: [] };
    const data = await res.json();
    return {
      provider:
        data?.provider === 'google' || data?.provider === 'nominatim'
          ? data.provider
          : 'none',
      suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
    };
  } catch {
    return { provider: 'none', suggestions: [] };
  }
}

export async function fetchPublicAdBanners(): Promise<PublicAdBanner[]> {
  try {
    const res = await fetch(`${API_BASE}/v1/public/ad-banners`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      return items
        .filter((b: any) => b && (b.image_url || b.imageUrl))
        .map((b: any) => ({
          id: Number(b.id),
          title: String(b.title || 'Advertisement'),
          imageUrl: resolveImageUrl(b.image_url || b.imageUrl),
          redirectUrl: String(b.redirect_url || '').trim(),
          openInNewTab: Number(b.open_in_new_tab ?? 1) === 1,
          sortOrder: Number(b.sort_order ?? 0),
        }));
    }
  } catch {
    // Graceful fallback when backend is unreachable
  }
  return [];
}

export async function fetchCompareAiSummary(
  propertyIds: number[],
  language: 'en' | 'hi' = 'en'
): Promise<CompareAiSummaryResponse | null> {
  if (propertyIds.length < 2) return null;
  try {
    const res = await fetch(`${API_BASE}/v1/public/compare-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ property_ids: propertyIds.slice(0, 4), language }),
    });
    if (!res.ok) return null;
    return (await res.json()) as CompareAiSummaryResponse;
  } catch {
    return null;
  }
}
