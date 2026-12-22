'use client';

import React, { useState } from 'react';
import { Check, Heart, Share2 } from 'lucide-react';
import { useWishlist } from '@/context/WishlistContext';

export const PropertyPhotoActions: React.FC<{
  propertyId: number;
  title: string;
}> = ({ propertyId, title }) => {
  const { isWishlisted, toggleWishlist } = useWishlist();
  const liked = isWishlisted(propertyId);
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // user cancelled or unsupported; fallback to clipboard
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard && url) {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-2">
      <button
        type="button"
        onClick={handleShare}
        aria-label="Share property"
        title="Share property"
        className="w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-800 shadow-md flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
      >
        {copied ? (
          <Check className="w-4 h-4 text-[#128C4A]" />
        ) : (
          <Share2 className="w-4 h-4" />
        )}
      </button>
      <button
        type="button"
        onClick={() => toggleWishlist(propertyId)}
        aria-label="Save property"
        title={liked ? 'Remove from saved' : 'Save property'}
        className="w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-800 shadow-md flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
      >
        <Heart
          className={`w-4 h-4 ${liked ? 'fill-[#D7191F] text-[#D7191F]' : 'text-slate-700'}`}
        />
      </button>
    </div>
  );
};
