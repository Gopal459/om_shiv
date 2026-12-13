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
import { PropertyCard } from '@/components/PropertyCard';
import { PropertyImageSlider } from '@/components/PropertyImageSlider';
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
    return { title: 'Property No Longer Available | Propira.com' };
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
    return (
      <>
        <Navbar />
        <main className="flex-1 bg-[#F7F7F8] py-16 px-4">
          <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-4">
            <h1 className="text-2xl font-extrabold text-slate-900">
              This Property Is No Longer Available
            </h1>
            <p className="text-sm text-slate-600">
              This listing has been sold, paused, or removed by the owner. Explore similar verified properties in Alwar.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link
                href="/buy"
                className="px-5 py-2.5 rounded-xl bg-[#CE0000] text-white text-xs font-bold"
              >
                Browse Properties for Sale
              </Link>
              <Link
                href="/rent"
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold"
              >
                Browse Rentals
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </>
    );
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

  const parseAmenities = (raw?: string | null): string[] => {
    if (!raw) return [];
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((s) => String(s).replace(/_/g, ' ').trim()).filter(Boolean);
        }
      } catch {}
    }
    return trimmed
      .split(',')
      .map((s) => s.replace(/_/g, ' ').trim())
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

  const amenitiesList = Array.from(
    new Set([
      ...parseAmenities(prop.amenities),
      ...featureFlags.filter((f) => f.enabled).map((f) => f.label),
    ])
  );

  const nearbyList: string[] = [
    Number(prop.nearby_atm) === 1 ? 'ATM / Bank' : '',
    Number(prop.nearby_shoppingmall) === 1 ? 'Shopping Mall' : '',
    Number(prop.nearby_hospital) === 1 ? 'Hospital' : '',
    Number(prop.nearby_school) === 1 ? 'School / College' : '',
    Number(prop.nearby_multiplex) === 1 ? 'Multiplex' : '',
    Number(prop.nearby_departmental) === 1 ? 'Departmental Store' : '',
  ].filter(Boolean);

  const specRows: { label: string; value: string }[] = [
    {
      label: 'Property Category',
      value: [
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
    ...(prop.transaction_type && TRANSACTION_LABELS[prop.transaction_type]
      ? [{ label: 'Transaction Type', value: TRANSACTION_LABELS[prop.transaction_type] }]
      : []),
    ...(prop.possession_status && POSSESSION_LABELS[prop.possession_status]
      ? [{ label: 'Possession Status', value: POSSESSION_LABELS[prop.possession_status] }]
      : []),
    ...(prop.property_ownership && OWNERSHIP_LABELS[prop.property_ownership]
      ? [{ label: 'Ownership', value: OWNERSHIP_LABELS[prop.property_ownership] }]
      : []),
    ...(prop.furnished_type && prop.furnished_type !== '0'
      ? [{ label: 'Furnishing', value: prop.furnished_type }]
      : []),
    ...(prop.facing && FACING_LABELS[prop.facing]
      ? [{ label: 'Facing', value: FACING_LABELS[prop.facing] }]
      : []),
    ...(prop.width_facing_road && prop.width_facing_road !== '0'
      ? [{ label: 'Road Width', value: `${prop.width_facing_road} Ft.` }]
      : []),
    ...(prop.super_area && prop.super_area !== '0'
      ? [{ label: 'Super Area', value: `${prop.super_area} ${prop.area_unit_label}` }]
      : []),
    ...(prop.carpet_area && prop.carpet_area !== '0'
      ? [{ label: 'Carpet Area', value: `${prop.carpet_area} ${prop.area_unit_label}` }]
      : []),
    ...(prop.constructed_area && prop.constructed_area !== '0'
      ? [{ label: 'Constructed Area', value: `${prop.constructed_area} ${prop.area_unit_label}` }]
      : []),
    ...(prop.priceper_unitvalue && prop.priceper_unitvalue > 0
      ? [{ label: 'Rate per Unit', value: `${formatInrPrice(prop.priceper_unitvalue)} / ${prop.area_unit_label}` }]
      : []),
    ...(prop.price_negociable === 1
      ? [{ label: 'Price Negotiable', value: 'Yes' }]
      : prop.price_negociable === 2
        ? [{ label: 'Price Negotiable', value: 'Fixed Price' }]
        : []),
    ...(prop.noof_floors && prop.noof_floors > 0
      ? [{ label: 'Total Floors', value: String(prop.noof_floors) }]
      : []),
    ...(prop.property_which_floors && prop.property_which_floors !== '0'
      ? [{ label: 'Property Floor', value: prop.property_which_floors }]
      : []),
    ...(prop.balcony && prop.balcony > 0
      ? [{ label: 'Balconies', value: String(prop.balcony) }]
      : []),
    ...(prop.construction_age && prop.construction_age !== '0'
      ? [{ label: 'Age of Construction', value: prop.construction_age }]
      : []),
    ...(prop.garage_parking && prop.garage_parking !== '0'
      ? [{ label: 'Parking', value: prop.garage_parking }]
      : []),
    ...(prop.corner === 1 ? [{ label: 'Corner Property', value: 'Yes' }] : []),
    ...(prop.boundary === 1 ? [{ label: 'Boundary Wall', value: 'Yes' }] : []),
    ...(prop.clu === 1 ? [{ label: 'CLU Approved', value: 'Yes' }] : []),
    ...(prop.room && prop.room > 0 ? [{ label: 'Rooms', value: String(prop.room) }] : []),
    ...(prop.kitchen && prop.kitchen > 0 ? [{ label: 'Kitchens', value: String(prop.kitchen) }] : []),
    ...(prop.office && prop.office > 0 ? [{ label: 'Office Cabins', value: String(prop.office) }] : []),
    ...(prop.toilet && prop.toilet > 0 ? [{ label: 'Washrooms', value: String(prop.toilet) }] : []),
    ...(prop.shade ? [{ label: 'Industrial Shed', value: prop.shade }] : []),
    ...(prop.machinery_plant ? [{ label: 'Machinery / Plant', value: prop.machinery_plant }] : []),
    ...(prop.property_type === 1 && prop.rentalallow_forid && prop.rentalallow_forid !== '0'
      ? [{ label: 'Preferred Tenants', value: prop.rentalallow_forid }]
      : []),
    ...(prop.property_type === 1 && prop.security_deposit
      ? [{ label: 'Security Deposit', value: prop.security_deposit }]
      : []),
    ...(prop.property_type === 1 && prop.maintenance_per_month
      ? [{ label: 'Maintenance / Month', value: prop.maintenance_per_month }]
      : []),
    ...(prop.property_type === 1 && prop.available_from
      ? [{ label: 'Available From', value: prop.available_from }]
      : []),
    ...(prop.property_type === 1 && prop.pets_allowed
      ? [{ label: 'Pets Allowed', value: prop.pets_allowed }]
      : []),
    ...(prop.property_type === 1 && prop.non_veg_allowed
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
            <Link
              href="/properties"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#CE0000] hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to All Properties
            </Link>
            <RecordRecentlyViewed propertyId={prop.property_id} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Details */}
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="relative h-72 sm:h-96 bg-slate-100">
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
                    requestPhotosHref="#inquiry-form"
                    variant="detail"
                    fallbackSrc="/images/prop-villa-scheme3.svg"
                  />
                  <span className="absolute top-4 left-4 z-10 px-3 py-1 rounded-lg bg-[#CE0000] text-white text-xs font-bold shadow-sm">
                    {prop.badge || 'For Sale'}
                  </span>
                </div>

                <div className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#CE0000]">
                        {prop.propertyid_no}
                      </span>
                      <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {prop.project_name || prop.title}
                      </h1>
                      <p className="mt-1.5 text-sm text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#E11D2E]" />
                        {prop.location || 'Alwar, Rajasthan'}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-2xl font-extrabold text-[#CE0000]">
                        {formatInrPrice(prop.expected_price)}
                        {prop.priceSuffix ? (
                          <span className="text-sm font-medium text-slate-500 ml-1">
                            {prop.priceSuffix}
                          </span>
                        ) : null}
                      </div>
                      {prop.property_type === 2 && prop.price_per_sqft && prop.price_per_sqft > 0 && (
                        <div className="text-[11px] font-bold text-slate-600 mt-0.5">
                          ₹{prop.price_per_sqft.toLocaleString('en-IN')} / Sq.Ft. • ₹
                          {(prop.price_per_gaj || prop.price_per_sqft * 9).toLocaleString('en-IN')} / Gaj
                        </div>
                      )}
                      {colonyRate && (
                        <Link
                          href="/locality-rates"
                          className="mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-[#CE0000]/10 text-[10px] font-bold text-slate-700 hover:text-[#CE0000] transition-colors"
                        >
                          Colony Avg ({colonyRate.locality}): ₹
                          {colonyRate.avg_per_gaj.toLocaleString('en-IN')}/Gaj
                        </Link>
                      )}
                      <div>
                        <VerificationBadge
                          verifiedStatus={prop.verified_status}
                          documentSubmit={prop.document_submit}
                          documentApproveDate={prop.document_approve_date}
                          modifiedDate={prop.modified_date}
                          verificationDescription={prop.verification_description}
                        />
                      </div>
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
                    </div>
                  </div>

                  {/* Key Highlights */}
                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3.5 sm:gap-3 p-3.5 sm:p-4 rounded-xl bg-[#F7F7F8]">
                    <div className="flex items-center gap-2 min-w-0">
                      <BedDouble className="w-4 h-4 sm:w-5 sm:h-5 text-[#CE0000] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {prop.noof_bhk > 0 ? `${prop.noof_bhk} BHK` : prop.subcat_label || 'Open'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">Configuration</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <Bath className="w-4 h-4 sm:w-5 sm:h-5 text-[#CE0000] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {prop.baathroom > 0 ? `${prop.baathroom} Baths` : 'Standard'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">Bathrooms</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <Maximize2 className="w-4 h-4 sm:w-5 sm:h-5 text-[#CE0000] shrink-0" />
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
                      <Compass className="w-4 h-4 sm:w-5 sm:h-5 text-[#CE0000] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {(prop.facing && FACING_LABELS[prop.facing]) ||
                            (prop.possession_status && POSSESSION_LABELS[prop.possession_status]) ||
                            'Verified'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {prop.facing && FACING_LABELS[prop.facing] ? 'Facing' : 'Status'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Owner Card with Contact */}
                  <div className="mt-5 p-4 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-[#CE0000]/10 text-[#CE0000] flex items-center justify-center shrink-0">
                        <UserRound className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900">
                            {ownerRoleLabel}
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
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href="#inquiry-form"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-extrabold shadow-sm transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Contact {ownerRoleLabel.split(' ')[0]}
                      </a>
                      <a
                        href={`https://wa.me/919929000000?text=${encodeURIComponent(
                          `Hi, I am interested in ${prop.project_name || prop.title} (${prop.propertyid_no}) on Propira.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#1fb857] text-white text-xs font-extrabold shadow-sm transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    </div>
                  </div>

                  {/* 4. About */}
                  <div className="mt-6">
                    <h2 className="text-base font-extrabold text-slate-900">About This Property</h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                      {prop.description ||
                        `Well-located ${prop.title} in ${prop.location || 'Alwar'} with verified title documents and immediate site visit availability through Propira.com.`}
                    </p>
                  </div>

                  {/* 5. Specifications as a 2-column grid */}
                  {specRows.length > 0 && (
                    <div className="mt-6 pt-6 border-t border-slate-100">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#CE0000]" />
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
                        <Sparkles className="w-4 h-4 text-[#CE0000]" />
                        Amenities &amp; Highlights
                      </h2>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {amenitiesList.map((am) => (
                          <span
                            key={am}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F7F7F8] border border-slate-200/60 text-xs font-semibold text-slate-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            {am}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Nearby Landmarks */}
                  {nearbyList.length > 0 && (
                    <div className="mt-6 pt-6 border-t border-slate-100">
                      <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <Tag className="w-4 h-4 text-[#CE0000]" />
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
                        <MapPin className="w-4 h-4 text-[#CE0000]" />
                        Location Map
                      </h2>
                      <a
                        href={`https://maps.google.com/?q=${encodeURIComponent(mapQuery)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#CE0000] hover:underline"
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
                    <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        Listed on {new Date(prop.created_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                      <span className="inline-flex items-center gap-1">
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
                title="Book Site Visit / Get Price"
                subtitle="Connect directly with our verified Alwar property advisor."
                propertyId={prop.property_id}
                propertyCode={prop.propertyid_no}
                propertyTitle={prop.project_name || prop.title}
              />
            </div>
          </div>

          {/* 8. Similar Properties */}
          {similarProperties.length > 0 && (
            <section className="pt-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-slate-900">
                  Similar Properties in Alwar
                </h2>
                <Link
                  href="/properties"
                  className="text-xs font-bold text-[#CE0000] hover:underline"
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
          <div className="text-sm font-extrabold text-[#CE0000] truncate">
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
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-extrabold shadow-sm"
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
