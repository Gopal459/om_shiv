'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Bath, BedDouble, GitCompareArrows, Heart, MapPin, Maximize2 } from 'lucide-react';
import type { PublicProperty } from '@/types/website';
import { formatInrPrice, stripHtmlAndTruncate } from '@/lib/api';
import { useWishlist } from '@/context/WishlistContext';
import { usePropertyActivity } from '@/context/PropertyActivityContext';
import { PropertyImageSlider } from '@/components/PropertyImageSlider';

interface PropertyCardProps {
  property: PublicProperty;
}

export const PropertyCard: React.FC<PropertyCardProps> = ({ property }) => {
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { isCompared, toggleCompare } = usePropertyActivity();
  const liked = isWishlisted(property.property_id);
  const compared = isCompared(property.property_id);
  const [tapFeedback, setTapFeedback] = useState<string | null>(null);

  const handleToggleShortlist = () => {
    const nextLiked = !liked;
    toggleWishlist(property.property_id);
    setTapFeedback(nextLiked ? 'Saved!' : 'Removed');
    setTimeout(() => setTapFeedback(null), 1500);
  };

  const badge =
    property.badge ||
    (property.property_type === 1
      ? 'For Rent'
      : property.property_type === 3
        ? 'PG / Co-Living'
        : 'For Sale');

  const badgeClass =
    badge === 'For Rent'
      ? 'bg-[#D7191F] text-white'
      : badge === 'Project'
        ? 'bg-[#D7191F] text-white'
        : 'bg-[#D7191F] text-white';

  return (
    <article className="h-full w-full group bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 flex flex-col">
      {/* Image Slider / Hidden Placeholder */}
      <div className="relative h-48 bg-slate-100 overflow-hidden">
        <PropertyImageSlider
          images={
            property.imageUrls && property.imageUrls.length > 0
              ? property.imageUrls
              : property.imageUrl
                ? [property.imageUrl]
                : []
          }
          alt={property.title}
          hideImages={Boolean(property.hide_images)}
          href={`/properties/${property.slug}`}
          requestPhotosHref={`/properties/${property.slug}#inquiry-form`}
          variant="card"
        />
        <span
          className={`absolute top-3 left-3 z-10 px-2.5 py-0.5 rounded-md text-[11px] font-bold shadow-sm ${badgeClass}`}
        >
          {badge}
        </span>
        {property.is_associate_listing && (
          <span className="absolute bottom-3 left-3 z-10 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-400 text-slate-950 shadow-sm">
            Associate Listing
          </span>
        )}
        <button
          type="button"
          onClick={() => toggleCompare(property.property_id)}
          aria-label="Compare property"
          title={compared ? 'Remove from Compare' : 'Add to Compare'}
          className={`absolute top-3 right-14 z-10 w-9 h-9 rounded-full shadow-sm flex items-center justify-center transition-all cursor-pointer hover:scale-110 active:scale-95 ${
            compared
              ? 'bg-[#D7191F] text-white'
              : 'bg-white/95 hover:bg-white text-slate-600'
          }`}
        >
          <GitCompareArrows className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleToggleShortlist}
          aria-label={liked ? 'Remove from Shortlist' : 'Save to Shortlist'}
          title={liked ? 'Remove from Shortlist' : 'Save to Shortlist'}
          className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/95 hover:bg-white hover:scale-110 active:scale-95 shadow-sm flex items-center justify-center transition-all cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 ${liked ? 'fill-[#D7191F] text-[#D7191F]' : 'text-slate-600'}`}
          />
        </button>
        {tapFeedback && (
          <span className="absolute top-12 right-3 z-20 px-2.5 py-1 rounded-lg bg-slate-900/90 text-white text-[10px] font-bold shadow-md">
            {tapFeedback}
          </span>
        )}
      </div>

      {/* Body */}
      <Link href={`/properties/${property.slug}`} className="p-4 flex-1 flex flex-col">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[20px] leading-tight font-bold text-slate-900">
              {formatInrPrice(property.expected_price)}
            </span>
            {property.property_type === 3 ? (
              <span className="text-xs font-semibold text-slate-600">/bed/mo</span>
            ) : property.priceSuffix ? (
              <span className="text-xs font-medium text-slate-600">{property.priceSuffix}</span>
            ) : null}
          </div>
          {property.property_type === 2 &&
            (property.looking_subcat_type === 8 && property.price_per_bigha && property.price_per_bigha > 0 ? (
              <span className="text-xs font-semibold text-slate-700 shrink-0">
                ₹{property.price_per_bigha.toLocaleString('en-IN')}/Bigha
              </span>
            ) : ([3, 7, 11].includes(Number(property.looking_subcat_type)) ||
                (property.area_unit_label || '').toLowerCase().includes('gaj')) &&
              property.price_per_gaj &&
              property.price_per_gaj > 0 ? (
              <span className="text-xs font-semibold text-slate-700 shrink-0">
                ₹{property.price_per_gaj.toLocaleString('en-IN')}/Gaj
              </span>
            ) : property.price_per_sqft && property.price_per_sqft > 0 ? (
              <span className="text-xs font-semibold text-slate-700 shrink-0">
                ₹{property.price_per_sqft.toLocaleString('en-IN')}/sq.ft.
              </span>
            ) : null)}
        </div>

        <h3 className="mt-1 text-base font-bold text-slate-900 group-hover:text-[#D7191F] truncate">
          {stripHtmlAndTruncate(property.project_name || property.title, 80)}
        </h3>

        <p className="mt-1 text-sm font-medium text-slate-700 flex items-center gap-1 truncate">
          <MapPin className="w-3.5 h-3.5 text-[#D7191F] shrink-0" />
          <span className="truncate">{property.location || 'Alwar, Rajasthan'}</span>
        </p>

        <div className="mt-auto pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-semibold text-slate-700">
          {!([3, 7, 8, 11].includes(Number(property.looking_subcat_type)) || property.looking_type === 3) && property.noof_bhk > 0 && (
            <span className="inline-flex items-center gap-1">
              <BedDouble className="w-3.5 h-3.5 text-slate-500" />
              {property.noof_bhk} Beds
            </span>
          )}
          {!([3, 7, 8, 11].includes(Number(property.looking_subcat_type)) || property.looking_type === 3) && property.baathroom > 0 && (
            <span className="inline-flex items-center gap-1">
              <Bath className="w-3.5 h-3.5 text-slate-500" />
              {property.baathroom} Baths
            </span>
          )}
          {property.area && property.area !== '0' && (
            <span className="inline-flex items-center gap-1">
              <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
              {property.area} {property.area_unit_label}
            </span>
          )}
        </div>

        {property.property_type === 3 && (
          <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5 text-[11px] leading-tight font-semibold">
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800">
              Single / Double / Triple
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900">
              Food Available
            </span>
            {property.security_deposit && (
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900">
                Dep: {property.security_deposit}
              </span>
            )}
          </div>
        )}

        {property.property_type === 1 &&
          (property.security_deposit ||
            (property.rentalallow_forid && property.rentalallow_forid !== '0') ||
            property.available_from ||
            property.pets_allowed ||
            property.non_veg_allowed) && (
            <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5 text-[11px] leading-tight font-semibold">
              {property.security_deposit && (
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                  Dep: {property.security_deposit}
                </span>
              )}
              {property.rentalallow_forid && property.rentalallow_forid !== '0' && (
                <span className="px-2 py-0.5 rounded bg-red-50 text-[#B51419]">
                  {property.rentalallow_forid.includes('Family') && property.rentalallow_forid.includes('Bachelor')
                    ? 'Family / Bachelor'
                    : property.rentalallow_forid}
                </span>
              )}
              {property.available_from && (
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900">
                  Avail: {property.available_from}
                </span>
              )}
              {property.pets_allowed && (
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900">
                  Pets: {property.pets_allowed}
                </span>
              )}
              {property.non_veg_allowed && (
                <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-900">
                  Non-Veg: {property.non_veg_allowed}
                </span>
              )}
            </div>
          )}
      </Link>
    </article>
  );
};
