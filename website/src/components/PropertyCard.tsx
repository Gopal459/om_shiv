'use client';

import React from 'react';
import Link from 'next/link';
import { Bath, BedDouble, Heart, MapPin, Maximize2 } from 'lucide-react';
import type { PublicProperty } from '@/types/website';
import { formatInrPrice } from '@/lib/api';
import { useWishlist } from '@/context/WishlistContext';

interface PropertyCardProps {
  property: PublicProperty;
}

export const PropertyCard: React.FC<PropertyCardProps> = ({ property }) => {
  const { isWishlisted, toggleWishlist } = useWishlist();
  const liked = isWishlisted(property.property_id);

  const badge =
    property.badge ||
    (property.property_type === 1
      ? 'For Rent'
      : property.property_type === 3
        ? 'PG / Co-Living'
        : 'For Sale');

  const badgeClass =
    badge === 'For Rent'
      ? 'bg-[#F04B42] text-white'
      : badge === 'Project'
        ? 'bg-[#4F46E5] text-white'
        : 'bg-[#291BB0] text-white';

  return (
    <article className="group bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 flex flex-col">
      {/* Image */}
      <div className="relative h-48 bg-slate-100 overflow-hidden">
        <Link href={`/properties/${property.slug}`} className="block w-full h-full">
          <img
            src={property.imageUrl || '/images/prop-apartment.svg'}
            alt={property.title}
            onError={(e) => {
              e.currentTarget.src = '/images/prop-apartment.svg';
            }}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        </Link>
        <span
          className={`absolute top-3 left-3 px-2.5 py-0.5 rounded-md text-[11px] font-bold shadow-sm ${badgeClass}`}
        >
          {badge}
        </span>
        {property.is_associate_listing && (
          <span className="absolute bottom-3 left-3 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-400 text-slate-950 shadow-sm">
            Associate Listing
          </span>
        )}
        <button
          type="button"
          onClick={() => toggleWishlist(property.property_id)}
          aria-label="Save to wishlist"
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/95 hover:bg-white hover:scale-110 active:scale-95 shadow-sm flex items-center justify-center transition-all cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 ${liked ? 'fill-[#F04B42] text-[#F04B42]' : 'text-slate-600'}`}
          />
        </button>
      </div>

      {/* Body */}
      <Link href={`/properties/${property.slug}`} className="p-4 flex-1 flex flex-col">
        <div className="flex items-baseline gap-1.5">
          <span className="text-base font-extrabold text-slate-900">
            {formatInrPrice(property.expected_price)}
          </span>
          {property.priceSuffix && (
            <span className="text-xs font-medium text-slate-500">{property.priceSuffix}</span>
          )}
        </div>

        <h3 className="mt-1 text-sm font-bold text-slate-900 group-hover:text-[#291BB0] truncate">
          {property.project_name || property.title}
        </h3>

        <p className="mt-1 text-xs text-slate-500 flex items-center gap-1 truncate">
          <MapPin className="w-3.5 h-3.5 text-[#F04B42] shrink-0" />
          <span className="truncate">{property.location || 'Alwar, Rajasthan'}</span>
        </p>

        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-600">
          {property.noof_bhk > 0 && (
            <span className="inline-flex items-center gap-1">
              <BedDouble className="w-3.5 h-3.5 text-slate-400" />
              {property.noof_bhk} Beds
            </span>
          )}
          {property.baathroom > 0 && (
            <span className="inline-flex items-center gap-1">
              <Bath className="w-3.5 h-3.5 text-slate-400" />
              {property.baathroom} Baths
            </span>
          )}
          {property.area && property.area !== '0' && (
            <span className="inline-flex items-center gap-1">
              <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
              {property.area} {property.area_unit_label}
            </span>
          )}
        </div>
      </Link>
    </article>
  );
};
