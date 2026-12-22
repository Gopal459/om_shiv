import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Bath,
  BedDouble,
  Building2,
  Calendar,
  CheckCircle2,
  Compass,
  Layers,
  MapPin,
  Maximize2,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Tag,
  UserRound,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { InquiryForm } from '@/components/InquiryForm';
import { EnquiryFormModal } from '@/components/EnquiryFormModal';
import { buildWhatsAppUrl } from '@/lib/contactConfig';
import { PropertyCard } from '@/components/PropertyCard';
import { PropertyImageSlider } from '@/components/PropertyImageSlider';
import { PropertyPhotoActions } from '@/components/PropertyPhotoActions';
import { BackToResultsButton } from '@/components/BackToResultsButton';
import { VerificationBadge } from '@/components/VerificationBadge';
import { RecordRecentlyViewed } from '@/components/RecordRecentlyViewed';
import {
  fetchPublicLocalityRates,
  fetchPublicPropertiesPaged,
  fetchPublicPropertyBySlug,
  formatInrPrice,
} from '@/lib/api';

export const dynamic = 'force-dynamic';

const FACING_LABELS: Record<number, string> = {
  1: 'East',
  2: 'West',
  3: 'North',
  4: 'South',
  5: 'North-East',
  6: 'North-West',
  7: 'South-East',
  8: 'South-West',
};

const OWNERSHIP_LABELS: Record<number, string> = {
  1: 'Agreement',
  2: 'Registry',
  3: 'Society Patta',
  4: 'Agriculture Patta',
  5: 'UIT',
  6: 'RHB',
  7: 'RIICO',
  8: 'Registry by Builder',
  9: 'Other',
};

const POSSESSION_LABELS: Record<number, string> = {
  1: 'Ready to Move',
  2: 'Under Construction',
};

const SOURCE_LABELS: Record<number, string> = {
  1: 'Agent / Broker',
  2: 'Owner',
  3: 'Builder / Developer',
};

const TRANSACTION_LABELS: Record<number, string> = {
  1: 'Resale',
  2: 'New Property',
};

const LOOKING_TYPE_LABELS: Record<number, string> = {
  1: 'Residential',
  2: 'Commercial',
  3: 'Agricultural',
  4: 'Industrial',
};

interface PropertyDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PropertyDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const prop = await fetchPublicPropertyBySlug(slug);
  if (!prop) {
    return { title: 'Property No Longer Available' };
  }
  const priceText = formatInrPrice(prop.expected_price);
  const localityText = prop.location || 'Alwar, Rajasthan';
  const title = `${prop.project_name || prop.title} in ${localityText}`;
  const summaryPrefix = `${priceText} • ${localityText}`;
  const description = prop.description
    ? `${summaryPrefix} — ${prop.description}`.slice(0, 220)
    : `${summaryPrefix} — ${prop.title} verified on Propira.com.`;

  const nonSvgImage = !prop.hide_images
    ? [prop.imageUrl, ...(prop.images || [])].find(
        (u) => typeof u === 'string' && u.trim() !== '' && !u.toLowerCase().endsWith('.svg')
      )
    : undefined;
  const ogImageUrl = nonSvgImage || '/images/hero-alwar-palace.jpg';
  const ogImages = [{ url: ogImageUrl, width: 1200, height: 630, alt: title }];

  return {
    title,
    description,
    alternates: { canonical: `/properties/${prop.slug}` },
    openGraph: {
      type: 'website',
      title: `${title} — ${priceText}`,
      description,
      url: `/properties/${prop.slug}`,
      images: ogImages,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} — ${priceText}`,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function PropertyDetailPage({ params }: PropertyDetailPageProps) {
  const { slug } = await params;
  const prop = await fetchPublicPropertyBySlug(slug);
  if (!prop) {
    notFound();
  }

  const colonyName = prop.sublocality_address || (prop.location || '').split(',')[0] || '';
  const [localityRates, similarRes] = await Promise.all([
    prop.property_type === 2 && colonyName
      ? fetchPublicLocalityRates(colonyName)
      : Promise.resolve([]),
    fetchPublicPropertiesPaged({
      property_type: prop.property_type,
      looking_type: prop.looking_type,
      limit: 4,
      offset: 0,
    }).catch(() => ({ items: [], total: 0 })),
  ]);
  const colonyRate = localityRates[0] || null;
  const similarProperties = (similarRes.items || [])
    .filter((p) => p.property_id !== prop.property_id)
    .slice(0, 3);
  const ownerRoleLabel =
    (prop.source_type && SOURCE_LABELS[prop.source_type]) || 'Property Owner';
  const mapQuery =
    prop.location_lat && prop.location_long
      ? `${prop.location_lat},${prop.location_long}`
      : `${prop.location || 'Alwar'}, Rajasthan, India`;
  const mapEmbedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=14&output=embed`;

  const CANONICAL_AMENITY_LABELS: Record<string, string> = {
    water_supply: '24x7 Water Supply',
    'water supply': '24x7 Water Supply',
    '24x7 water supply': '24x7 Water Supply',
    water_storage: 'Water Storage',
    'water storage': 'Water Storage',
    power_backup: 'Power Backup',
    'power backup': 'Power Backup',
    '100% power backup': 'Power Backup',
    lift: 'Lift / Elevator',
    'lift / elevator': 'Lift / Elevator',
    'elevator / lift': 'Lift / Elevator',
    elevator: 'Lift / Elevator',
    park: 'Park / Garden',
    'park / garden': 'Park / Garden',
    'park / green zone': 'Park / Garden',
    own_parking: 'Reserved Parking',
    'own parking': 'Reserved Parking',
    'reserved parking': 'Reserved Parking',
    'covered car parking': 'Reserved Parking',
    visitor_parking: 'Visitor Parking',
    'visitor parking': 'Visitor Parking',
    intercom: 'Intercom Facility',
    'intercom facility': 'Intercom Facility',
    club_house: 'Club House',
    'club house': 'Club House',
    'club house / hall': 'Club House',
    swimming_pool: 'Swimming Pool',
    'swimming pool': 'Swimming Pool',
    gym: 'Gym / Fitness Center',
    'gym / fitness center': 'Gym / Fitness Center',
    'fitness gym center': 'Gym / Fitness Center',
    gated_community: 'Gated Community',
    'gated community': 'Gated Community',
    'gated township': 'Gated Community',
    security: '24x7 Security',
    '24x7 security': '24x7 Security',
    '24x7 security & cctv': '24x7 Security',
    electricity: 'Electricity Connection',
    'electricity connection': 'Electricity Connection',
    'electricity con.': 'Electricity Connection',
  };

  const normalizeAmenityLabel = (rawLabel: string): string => {
    const cleaned = rawLabel.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    const key = cleaned.toLowerCase();
    if (CANONICAL_AMENITY_LABELS[key]) return CANONICAL_AMENITY_LABELS[key];
    // Title-case raw uppercase codes cleanly
    if (cleaned === cleaned.toUpperCase()) {
      return cleaned
        .toLowerCase()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
    }
    return cleaned;
  };

  const parseAmenities = (raw?: string | null): string[] => {
    if (!raw) return [];
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((s) => normalizeAmenityLabel(String(s))).filter(Boolean);
        }
      } catch {}
    }
    return trimmed
      .split(',')
      .map((s) => normalizeAmenityLabel(s))
      .filter(Boolean);
  };

  const featureFlags: { label: string; enabled: boolean }[] = [
    { label: 'Power Backup', enabled: Number(prop.featurepowerbackup) === 1 },
    { label: '24x7 Water Supply', enabled: Number(prop.feature_watersupply) === 1 },
    { label: 'Lift / Elevator', enabled: Number(prop.feature_lift) === 1 },
    { label: 'Park / Garden', enabled: Number(prop.feature_park) === 1 },
    { label: 'Reserved Parking', enabled: Number(prop.feature_ownparking) === 1 },
    { label: 'Visitor Parking', enabled: Number(prop.feature_visitparking) === 1 },
    { label: 'Intercom Facility', enabled: Number(prop.feature_intercomfac) === 1 },
    { label: 'Club House', enabled: Number(prop.feature_clubhosue) === 1 },
    { label: 'Swimming Pool', enabled: Number(prop.feature_swimming) === 1 },
    { label: 'Gym / Fitness Center', enabled: Number(prop.feature_fitness) === 1 },
    { label: 'Gated Community', enabled: Number(prop.feature_gatedcomm) === 1 },
    { label: '24x7 Security', enabled: Number(prop.feature_security) === 1 },
    { label: 'Electricity Connection', enabled: Number(prop.feature_electricityconnection) === 1 },
  ];

  const parsedExplicitAmenities = parseAmenities(prop.amenities);
  const rawAmenitiesMerged =
    parsedExplicitAmenities.length > 0
      ? parsedExplicitAmenities
      : featureFlags.filter((f) => f.enabled).map((f) => f.label);

  const seenAmenityKeys = new Set<string>();
  const amenitiesList: string[] = [];
  for (const label of rawAmenitiesMerged) {
    const k = label.toLowerCase();
    if (!seenAmenityKeys.has(k)) {
      seenAmenityKeys.add(k);
      amenitiesList.push(label);
    }
  }

  const nearbyList: string[] = [
    Number(prop.nearby_atm) === 1 ? 'ATM / Bank' : '',
    Number(prop.nearby_shoppingmall) === 1 ? 'Shopping Mall' : '',
    Number(prop.nearby_hospital) === 1 ? 'Hospital' : '',
    Number(prop.nearby_school) === 1 ? 'School / College' : '',
    Number(prop.nearby_multiplex) === 1 ? 'Multiplex' : '',
    Number(prop.nearby_departmental) === 1 ? 'Departmental Store' : '',
  ].filter(Boolean);

  const isPlotOrLand =
    [3, 7, 8, 11].includes(prop.looking_subcat_type) ||
    prop.looking_type === 3 ||
    /\b(plot|land|bigha|kheti|acre)\b/i.test(prop.subcat_label || '');
  const isAgriLand = prop.looking_subcat_type === 8 || prop.looking_type === 3;
  const pricePerBigha =
    prop.price_per_bigha && prop.price_per_bigha > 0
      ? prop.price_per_bigha
      : prop.price_per_sqft && prop.price_per_sqft > 0
        ? Math.round(prop.price_per_sqft * 27225)
        : null;

  const isPG = prop.property_type === 3;
  const specRows: { label: string; value: string }[] = [
    {
      label: 'Property Category',
      value: isPG
        ? 'PG / Co-Living'
        : [
            prop.looking_type_label || LOOKING_TYPE_LABELS[prop.looking_type] || '',
            prop.subcat_label || '',
          ]
            .filter(Boolean)
            .join(' • '),
    },
    {
      label: 'Listing Type',
      value: prop.property_type === 1 ? 'For Rent' : prop.property_type === 3 ? 'PG / Co-Living' : 'For Sale',
    },
    ...(prop.property_type === 2 && !isPlotOrLand && prop.transaction_type && TRANSACTION_LABELS[prop.transaction_type]
      ? [{ label: 'Transaction Type', value: TRANSACTION_LABELS[prop.transaction_type] }]
      : []),
    ...(!isPG && prop.possession_status && POSSESSION_LABELS[prop.possession_status]
      ? [{ label: 'Possession Status', value: POSSESSION_LABELS[prop.possession_status] }]
      : []),
    ...(!isPG && prop.property_ownership && OWNERSHIP_LABELS[prop.property_ownership]
      ? [{ label: 'Ownership', value: OWNERSHIP_LABELS[prop.property_ownership] }]
      : []),
    ...(!isPlotOrLand && prop.furnished_type && prop.furnished_type !== '0'
      ? [{ label: 'Furnishing', value: prop.furnished_type }]
      : []),
    ...(!isPG && prop.facing && FACING_LABELS[prop.facing]
      ? [{ label: 'Facing', value: FACING_LABELS[prop.facing] }]
      : []),
    ...(!isPG && prop.width_facing_road && prop.width_facing_road !== '0'
      ? [{ label: 'Road Width', value: `${prop.width_facing_road} Ft.` }]
      : []),
    ...(!isPlotOrLand && !isPG && prop.super_area && prop.super_area !== '0'
      ? [{ label: 'Super Area', value: `${prop.super_area} Sq.Ft.` }]
      : []),
    ...(!isPlotOrLand && !isPG && prop.carpet_area && prop.carpet_area !== '0'
      ? [{ label: 'Carpet Area', value: `${prop.carpet_area} Sq.Ft.` }]
      : []),
    ...(!isPlotOrLand && !isPG && prop.constructed_area && prop.constructed_area !== '0'
      ? [{ label: 'Constructed Area', value: `${prop.constructed_area} Sq.Ft.` }]
      : []),
    ...(!isPG && prop.priceper_unitvalue && prop.priceper_unitvalue > 0
      ? [{ label: 'Rate per Unit', value: `${formatInrPrice(prop.priceper_unitvalue)} / ${prop.area_unit_label}` }]
      : []),
    ...(prop.price_negociable === 1
      ? [{ label: 'Price Negotiable', value: 'Yes' }]
      : prop.price_negociable === 2
        ? [{ label: 'Price Negotiable', value: 'Fixed Price' }]
        : []),
    ...(!isPlotOrLand && !isPG && prop.noof_floors && prop.noof_floors > 0
      ? [{ label: 'Total Floors', value: String(prop.noof_floors) }]
      : []),
    ...(!isPlotOrLand && !isPG && prop.property_which_floors && prop.property_which_floors !== '0'
      ? [{ label: 'Property Floor', value: prop.property_which_floors }]
      : []),
    ...(!isPlotOrLand && !isPG && prop.balcony && prop.balcony > 0
      ? [{ label: 'Balconies', value: String(prop.balcony) }]
      : []),
    ...(!isPlotOrLand && !isPG && prop.construction_age && prop.construction_age !== '0'
      ? [{ label: 'Age of Construction', value: prop.construction_age }]
      : []),
    ...(prop.garage_parking && prop.garage_parking !== '0'
      ? [{ label: 'Parking', value: prop.garage_parking }]
      : []),
    ...(!isPG && prop.corner === 1 ? [{ label: 'Corner Property', value: 'Yes' }] : []),
    ...(!isPG && prop.boundary === 1 ? [{ label: 'Boundary Wall', value: 'Yes' }] : []),
    ...(!isPG && prop.clu === 1 ? [{ label: 'CLU Approved', value: 'Yes' }] : []),
    ...(!isPlotOrLand && !isPG && prop.room && prop.room > 0 ? [{ label: 'Rooms', value: String(prop.room) }] : []),
    ...(!isPlotOrLand && !isPG && prop.kitchen && prop.kitchen > 0 ? [{ label: 'Kitchens', value: String(prop.kitchen) }] : []),
    ...(!isPlotOrLand && !isPG && prop.office && prop.office > 0 ? [{ label: 'Office Cabins', value: String(prop.office) }] : []),
    ...(!isPlotOrLand && !isPG && prop.toilet && prop.toilet > 0 ? [{ label: 'Washrooms', value: String(prop.toilet) }] : []),
    ...(!isPG && prop.shade ? [{ label: 'Industrial Shed', value: prop.shade }] : []),
    ...(!isPG && prop.machinery_plant ? [{ label: 'Machinery / Plant', value: prop.machinery_plant }] : []),
    ...((prop.property_type === 1 || prop.property_type === 3) && prop.rentalallow_forid && prop.rentalallow_forid !== '0'
      ? [{ label: 'Preferred Tenants', value: prop.rentalallow_forid }]
      : []),
    ...((prop.property_type === 1 || prop.property_type === 3) && prop.security_deposit
      ? [{ label: 'Security Deposit', value: prop.security_deposit }]
      : []),
    ...((prop.property_type === 1 || prop.property_type === 3) && prop.maintenance_per_month
      ? [{ label: 'Maintenance / Month', value: prop.maintenance_per_month }]
      : []),
    ...((prop.property_type === 1 || prop.property_type === 3) && prop.available_from
      ? [{ label: 'Available From', value: prop.available_from }]
      : []),
    ...((prop.property_type === 1 || prop.property_type === 3) && prop.pets_allowed
      ? [{ label: 'Pets Allowed', value: prop.pets_allowed }]
      : []),
    ...((prop.property_type === 1 || prop.property_type === 3) && prop.non_veg_allowed
      ? [{ label: 'Non-Veg Allowed', value: prop.non_veg_allowed }]
      : []),
    ...(prop.source_type && SOURCE_LABELS[prop.source_type]
      ? [{ label: 'Listed By', value: SOURCE_LABELS[prop.source_type] }]
      : []),
    ...(prop.sublocality_address
      ? [{ label: 'Locality / Colony', value: prop.sublocality_address }]
      : []),
    ...(prop.nearby_area
      ? [{ label: 'Nearby Landmark', value: prop.nearby_area }]
      : []),
    ...(prop.pincode && prop.pincode !== '0'
      ? [{ label: 'Pincode', value: prop.pincode }]
      : []),
  ].filter((row) => row.value);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: prop.project_name || prop.title,
    description: prop.description || prop.title,
    url: `https://Propira.com/properties/${prop.slug}`,
    offers: {
      '@type': 'Offer',
      price: prop.expected_price,
      priceCurrency: 'INR',
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Navbar />
      <main
        className="flex-1 bg-[#F7F7F8] py-8"
        data-propira-property-id={prop.property_id}
        data-propira-property-code={prop.propertyid_no}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BackToResultsButton />
            <RecordRecentlyViewed propertyId={prop.property_id} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Details */}
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="relative aspect-[4/3] w-full bg-slate-100">
                  <PropertyImageSlider
                    images={
                      prop.imageUrls && prop.imageUrls.length > 0
                        ? prop.imageUrls
                        : prop.imageUrl
                          ? [prop.imageUrl]
                          : ['/images/prop-villa-scheme3.svg']
                    }
                    alt={prop.title}
                    hideImages={Boolean(prop.hide_images)}
                    requestPhotosHref="#inquiry-form?request=photos"
                    variant="detail"
                    fallbackSrc="/images/prop-villa-scheme3.svg"
                  />
                  <span className="absolute top-3.5 left-3.5 z-10 px-3 py-1 rounded-lg bg-[#D7191F] text-white text-xs font-semibold shadow-sm">
                    {prop.badge || 'For Sale'}
                  </span>
                  <PropertyPhotoActions
                    propertyId={prop.property_id}
                    title={prop.project_name || prop.title}
                  />
                </div>

                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h1 className="text-[20px] leading-snug font-bold text-slate-900">
                        {prop.project_name || prop.title}
                      </h1>
                      <p className="mt-1 text-sm text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#D7191F]" />
                        {prop.location || 'Alwar, Rajasthan'}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-[24px] leading-tight font-bold text-[#D7191F]">
                        {formatInrPrice(prop.expected_price)}
                        {prop.priceSuffix ? (
                          <span className="text-sm font-normal text-slate-500 ml-1">
                            {prop.priceSuffix}
                          </span>
                        ) : null}
                      </div>
                      {prop.property_type === 2 && isAgriLand && pricePerBigha ? (
                        <div className="text-xs font-semibold text-slate-600 mt-0.5">
                          ₹{pricePerBigha.toLocaleString('en-IN')} / Bigha
                        </div>
                      ) : (
                        prop.property_type === 2 &&
                        prop.price_per_sqft &&
                        prop.price_per_sqft > 0 && (
                          <div className="text-xs font-semibold text-slate-600 mt-0.5">
                            ₹{prop.price_per_sqft.toLocaleString('en-IN')} / Sq.Ft. • ₹
                            {(prop.price_per_gaj || prop.price_per_sqft * 9).toLocaleString('en-IN')} / Gaj
                          </div>
                        )
                      )}
                      {colonyRate && !isAgriLand && (colonyRate.listing_count ?? 0) >= 2 && (
                        <Link
                          href="/locality-rates"
                          className="mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-[#D7191F]/10 text-xs font-semibold text-slate-700 hover:text-[#D7191F] transition-colors"
                        >
                          Colony Avg ({colonyRate.locality}): ₹
                          {colonyRate.avg_per_gaj.toLocaleString('en-IN')}/Gaj
                        </Link>
                      )}
                      {prop.verified_status === 1 && (
                        <div>
                          <VerificationBadge
                            verifiedStatus={prop.verified_status}
                            documentSubmit={prop.document_submit}
                            documentApproveDate={prop.document_approve_date}
                            modifiedDate={prop.modified_date}
                          />
                        </div>
                      )}
                      {prop.is_associate_listing && (
                        <div className="mt-1.5">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                            Associate Listing
                          </span>
                        </div>
                      )}
                      {prop.hide_owner_phone && (
                        <div className="mt-1 text-[11px] font-semibold text-slate-500">
                          Owner phone number hidden — enquire via Propira
                        </div>
                      )}
                      <div className="mt-2">
                        <a
                          href="#inquiry-form"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-xs transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Book Site Visit
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Key Highlights */}
                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3.5 sm:gap-3 p-3.5 sm:p-4 rounded-xl bg-[#F7F7F8]">
                    <div className="flex items-center gap-2 min-w-0">
                      <BedDouble className="w-4 h-4 sm:w-5 sm:h-5 text-[#D7191F] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {!isPlotOrLand && prop.noof_bhk > 0 ? `${prop.noof_bhk} BHK` : prop.subcat_label || 'Open'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {isPlotOrLand ? 'Property Type' : 'Configuration'}
                        </div>
                      </div>
                    </div>
                    {isPlotOrLand ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <Compass className="w-4 h-4 sm:w-5 sm:h-5 text-[#D7191F] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {prop.width_facing_road && prop.width_facing_road !== '0'
                              ? `${prop.width_facing_road} Ft.`
                              : (prop.property_ownership && OWNERSHIP_LABELS[prop.property_ownership]) || 'Clear Title'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {prop.width_facing_road && prop.width_facing_road !== '0' ? 'Road Width' : 'Ownership'}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 min-w-0">
                        <Bath className="w-4 h-4 sm:w-5 sm:h-5 text-[#D7191F] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {prop.baathroom > 0 ? `${prop.baathroom} Baths` : 'Standard'}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">Bathrooms</div>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center gap-2 min-w-0">
                      <Maximize2 className="w-4 h-4 sm:w-5 sm:h-5 text-[#D7191F] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {prop.area && prop.area !== '0'
                            ? `${prop.area} ${prop.area_unit_label}`
                            : prop.super_area && prop.super_area !== '0'
                              ? `${prop.super_area} ${prop.area_unit_label}`
                              : 'On Request'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">Area</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <Compass className="w-4 h-4 sm:w-5 sm:h-5 text-[#D7191F] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {isAgriLand && pricePerBigha
                            ? `₹${pricePerBigha.toLocaleString('en-IN')}/Bigha`
                            : (isPlotOrLand || (prop.area_unit_label || '').toLowerCase().includes('gaj')) &&
                                prop.price_per_gaj &&
                                prop.price_per_gaj > 0
                              ? `₹${prop.price_per_gaj.toLocaleString('en-IN')}/Gaj`
                              : prop.price_per_sqft && prop.price_per_sqft > 0
                                ? `₹${prop.price_per_sqft.toLocaleString('en-IN')}/sq.ft.`
                                : (prop.facing && FACING_LABELS[prop.facing]) ||
                                  (prop.possession_status && POSSESSION_LABELS[prop.possession_status]) ||
                                  'Available'}
                        </div>
                        <div className="text-xs text-slate-600 truncate">
                          {isAgriLand && pricePerBigha
                            ? 'Rate / Bigha'
                            : (isPlotOrLand || (prop.area_unit_label || '').toLowerCase().includes('gaj')) &&
                                prop.price_per_gaj &&
                                prop.price_per_gaj > 0
                              ? 'Rate / Gaj'
                              : prop.price_per_sqft && prop.price_per_sqft > 0
                                ? 'Rate / Sq.Ft.'
                                : prop.facing && FACING_LABELS[prop.facing]
                                  ? 'Facing'
                                  : 'Status'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Owner Card with Contact */}
                  <div className="mt-5 p-4 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center shrink-0">
                        <UserRound className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900">
                            {isPlotOrLand && prop.source_type === 1 ? 'Propira Property Advisor' : ownerRoleLabel}
                          </span>
                          {prop.verified_status === 1 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                              <ShieldCheck className="w-3 h-3" />
                              Verified
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {prop.hide_owner_phone
                            ? 'Phone number protected — connect directly via Propira'
                            : 'Available for site visit & direct price discussion'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center flex-wrap gap-2 shrink-0">
                      <a
                        href="#inquiry-form?request=contact"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-sm transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Contact {isPlotOrLand && prop.source_type === 1 ? 'Advisor' : ownerRoleLabel.split(' ')[0]}
                      </a>
                      {!isPlotOrLand && prop.property_type !== 1 && prop.property_type !== 3 && (
                        <a
                          href="#inquiry-form?request=brochure"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-xs transition-colors"
                        >
                          Request Floor Plan / Brochure
                        </a>
                      )}
                      <a
                        href={buildWhatsAppUrl(
                          `Hi, I am interested in ${prop.project_name || prop.title} (${prop.propertyid_no}) on Propira.`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#128C4A] hover:bg-[#0E703B] text-white text-xs font-extrabold shadow-sm transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    </div>
                  </div>

                  {/* 3.5 Rental Terms Summary (WEB-008: always show deposit/maintenance/available-from on rent pages) */}
                  {prop.property_type === 1 && (
                    <div className="mt-5 p-4 rounded-2xl bg-[#F7F7F8] border border-slate-200/80">
                      <h2 className="text-sm font-extrabold text-slate-900 mb-3">
                        Rental Terms &amp; Availability
                      </h2>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                          <div className="text-slate-600 font-medium">Security Deposit</div>
                          <div className="mt-0.5 font-bold text-slate-900">
                            {prop.security_deposit || 'On Request'}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                          <div className="text-slate-600 font-medium">Maintenance</div>
                          <div className="mt-0.5 font-bold text-slate-900">
                            {prop.maintenance_per_month || 'Included / On Request'}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                          <div className="text-slate-600 font-medium">Available From</div>
                          <div className="mt-0.5 font-bold text-slate-900">
                            {prop.available_from || 'Immediate'}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl p-3 border border-slate-200/70">
                          <div className="text-slate-600 font-medium">Preferred Tenants</div>
                          <div className="mt-0.5 font-bold text-slate-900">
                            {prop.rentalallow_forid && prop.rentalallow_forid !== '0'
                              ? prop.rentalallow_forid
                              : 'Family / Bachelors'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 4. About */}
                  <div className="mt-6">
                    <h2 className="text-base font-extrabold text-slate-900">About This Property</h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                      {prop.description ||
                        `Well-located ${prop.title} in ${prop.location || 'Alwar'} with direct owner/advisor connect and site visit availability through Propira.com.`}
                    </p>
                  </div>

                  {/* 5. Specifications as a 2-column grid */}
                  {specRows.length > 0 && (
                    <div className="mt-6 pt-6 border-t border-slate-100">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#D7191F]" />
                        Property Specifications
                      </h2>
                      <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5">
                        {specRows.map((row) => (
                          <div
                            key={row.label}
                            className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 text-xs"
                          >
                            <dt className="font-medium text-slate-500">{row.label}</dt>
                            <dd className="font-bold text-slate-900 text-right">{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  {/* 6. Amenities */}
                  {amenitiesList.length > 0 && (
                    <div className="mt-6 pt-6 border-t border-slate-100">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#D7191F]" />
                        Amenities &amp; Highlights
                      </h2>
                      <div className="mt-3 grid grid-cols-2 gap-2.5">
                        {amenitiesList.map((am) => (
                          <div
                            key={am}
                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F7F7F8] border border-slate-200/60 text-xs font-semibold text-slate-700"
                          >
                            <CheckCircle2 className="w-4 h-4 text-[#128C4A] shrink-0" />
                            <span className="truncate">{am}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nearby Landmarks */}
                  {nearbyList.length > 0 && (
                    <div className="mt-6 pt-6 border-t border-slate-100">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Tag className="w-4 h-4 text-[#D7191F]" />
                        Nearby Facilities
                      </h2>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {nearbyList.map((nb) => (
                          <span
                            key={nb}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200/70 text-xs font-semibold text-emerald-800"
                          >
                            <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                            {nb}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 7. Map */}
                  <div className="mt-6 pt-6 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-[#D7191F]" />
                        Location Map
                      </h2>
                      <a
                        href={`https://maps.google.com/?q=${encodeURIComponent(mapQuery)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#D7191F] hover:underline"
                      >
                        Open in Google Maps →
                      </a>
                    </div>
                    <div className="rounded-2xl overflow-hidden border border-slate-200 h-64 bg-slate-100">
                      <iframe
                        title={`Map of ${prop.project_name || prop.title}`}
                        src={mapEmbedUrl}
                        loading="lazy"
                        className="w-full h-full border-0"
                      />
                    </div>
                  </div>

                  {/* Listed Date */}
                  {prop.created_date && (
                    <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        Listed on {new Date(prop.created_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5" />
                        Property Code: {prop.propertyid_no}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sticky Lead Inquiry Form */}
            <div id="inquiry-form" className="lg:col-span-4 lg:sticky lg:top-24 lg:self-start scroll-mt-24">
              <InquiryForm
                mode="property_lead"
                title={Number(prop.expected_price) > 0 ? 'Book Site Visit' : 'Book Site Visit / Get Price'}
                subtitle="Connect directly with our verified Alwar property advisor."
                propertyId={prop.property_id}
                propertyCode={prop.propertyid_no}
                propertyTitle={prop.project_name || prop.title}
              />
            </div>
          </div>

          <EnquiryFormModal
            kind="property"
            propertyId={prop.property_id}
            propertyCode={prop.propertyid_no}
            propertyTitle={prop.project_name || prop.title}
            defaultTitle={Number(prop.expected_price) > 0 ? 'Book Site Visit' : 'Book Site Visit / Get Price'}
            subtitle="Connect directly with our verified Alwar property advisor."
          />

          {/* 8. Similar Properties */}
          {similarProperties.length > 0 && (
            <section className="pt-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-slate-900">
                  Similar Properties in Alwar
                </h2>
                <Link
                  href="/properties"
                  className="text-xs font-bold text-[#D7191F] hover:underline"
                >
                  View All →
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {similarProperties.map((sp) => (
                  <PropertyCard key={sp.property_id} property={sp} />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Sticky Contact Bar (Mobile & Tablet) */}
      <div className="fixed bottom-12 md:bottom-0 left-0 right-0 z-30 lg:hidden bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]">
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-[#D7191F] truncate">
            {formatInrPrice(prop.expected_price)}
            {prop.priceSuffix ? (
              <span className="text-[11px] font-medium text-slate-500 ml-1">{prop.priceSuffix}</span>
            ) : null}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {ownerRoleLabel} • {prop.location || 'Alwar'}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="#inquiry-form"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-sm"
          >
            <Phone className="w-3.5 h-3.5" />
            Contact
          </a>
        </div>
      </div>

      <Footer />
    </>
  );
}
