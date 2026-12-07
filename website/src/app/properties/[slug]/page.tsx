import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Bath,
  BedDouble,
  CheckCircle2,
  MapPin,
  Maximize2,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { InquiryForm } from '@/components/InquiryForm';
import { fetchPublicPropertyBySlug, formatInrPrice } from '@/lib/api';

interface PropertyDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PropertyDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const prop = await fetchPublicPropertyBySlug(slug);
  if (!prop) {
    return { title: 'Property Not Found' };
  }
  return {
    title: `${prop.project_name || prop.title} in ${prop.location || 'Alwar'}`,
    description:
      prop.description ||
      `${prop.title} available at ${formatInrPrice(prop.expected_price)} in ${prop.location || 'Alwar, Rajasthan'}.`,
  };
}

export default async function PropertyDetailPage({ params }: PropertyDetailPageProps) {
  const { slug } = await params;
  const prop = await fetchPublicPropertyBySlug(slug);
  if (!prop) notFound();

  const amenitiesList = (prop.amenities || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: prop.project_name || prop.title,
    description: prop.description || prop.title,
    url: `https://alwarmap.com/properties/${prop.slug}`,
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
      <main className="flex-1 bg-[#F5F6FB] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <Link
            href="/properties"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#291BB0] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to All Properties
          </Link>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Details */}
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="relative h-72 sm:h-96 bg-slate-100">
                  <img
                    src={prop.imageUrl || '/images/prop-villa-scheme3.svg'}
                    alt={prop.title}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-4 left-4 px-3 py-1 rounded-lg bg-[#291BB0] text-white text-xs font-bold">
                    {prop.badge || 'For Sale'}
                  </span>
                </div>

                <div className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#291BB0]">
                        {prop.propertyid_no}
                      </span>
                      <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {prop.project_name || prop.title}
                      </h1>
                      <p className="mt-1.5 text-sm text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#F04B42]" />
                        {prop.location || 'Alwar, Rajasthan'}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-2xl font-extrabold text-[#291BB0]">
                        {formatInrPrice(prop.expected_price)}
                        {prop.priceSuffix ? (
                          <span className="text-sm font-medium text-slate-500 ml-1">
                            {prop.priceSuffix}
                          </span>
                        ) : null}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 mt-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verified by AlwarMap.com
                      </span>
                      {prop.is_associate_listing && (
                        <div className="mt-1.5">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                            Associate Listing
                          </span>
                        </div>
                      )}
                      {prop.hide_owner_phone && (
                        <div className="mt-1 text-[11px] font-semibold text-slate-500">
                          Owner phone number hidden — enquire via AlwarMap
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Specs */}
                  <div className="mt-6 grid grid-cols-3 gap-3 p-4 rounded-xl bg-[#F5F6FB]">
                    <div className="flex items-center gap-2">
                      <BedDouble className="w-5 h-5 text-[#291BB0]" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {prop.noof_bhk > 0 ? `${prop.noof_bhk} BHK` : 'Open'}
                        </div>
                        <div className="text-[11px] text-slate-500">Configuration</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Bath className="w-5 h-5 text-[#291BB0]" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {prop.baathroom > 0 ? `${prop.baathroom} Baths` : 'Standard'}
                        </div>
                        <div className="text-[11px] text-slate-500">Bathrooms</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Maximize2 className="w-5 h-5 text-[#291BB0]" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {prop.area} {prop.area_unit_label}
                        </div>
                        <div className="text-[11px] text-slate-500">Super Area</div>
                      </div>
                    </div>
                  </div>

                  {/* Overview */}
                  <div className="mt-6">
                    <h2 className="text-base font-extrabold text-slate-900">Property Overview</h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      {prop.description ||
                        `Well-located ${prop.title} in ${prop.location || 'Alwar'} with verified title documents and immediate site visit availability through AlwarMap.com.`}
                    </p>
                  </div>

                  {/* Amenities */}
                  {amenitiesList.length > 0 && (
                    <div className="mt-6">
                      <h2 className="text-base font-extrabold text-slate-900">Amenities &amp; Highlights</h2>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {amenitiesList.map((am) => (
                          <span
                            key={am}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5F6FB] text-xs font-semibold text-slate-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            {am}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sticky Lead Inquiry Form */}
            <div className="lg:col-span-4 lg:sticky lg:top-20">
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
        </div>
      </main>
      <Footer />
    </>
  );
}
