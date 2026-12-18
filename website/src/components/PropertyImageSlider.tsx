'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Camera, Expand, X } from 'lucide-react';

interface PropertyImageSliderProps {
  images: string[];
  alt: string;
  hideImages?: boolean;
  href?: string;
  requestPhotosHref?: string;
  variant?: 'card' | 'detail';
  autoSlideMs?: number;
  fallbackSrc?: string;
}

export const PropertyImageSlider: React.FC<PropertyImageSliderProps> = ({
  images,
  alt,
  hideImages = false,
  href,
  requestPhotosHref,
  variant = 'card',
  autoSlideMs = 3500,
  fallbackSrc = '/images/prop-apartment.svg',
}) => {
  const validImages = images.length > 0 ? images : [fallbackSrc];
  const [currentIdx, setCurrentIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const hasMultiple = !hideImages && validImages.length > 1;

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowLeft') setCurrentIdx((prev) => (prev - 1 + validImages.length) % validImages.length);
      if (e.key === 'ArrowRight') setCurrentIdx((prev) => (prev + 1) % validImages.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, validImages.length]);

  useEffect(() => {
    if (!hasMultiple || paused) return;
    const timer = setInterval(() => {
      setCurrentIdx((prev) => (prev + 1) % validImages.length);
    }, autoSlideMs);
    return () => clearInterval(timer);
  }, [hasMultiple, paused, validImages.length, autoSlideMs]);

  useEffect(() => {
    if (currentIdx >= validImages.length) {
      setCurrentIdx(0);
    }
  }, [validImages.length, currentIdx]);

  if (hideImages) {
    const reqHref = requestPhotosHref || (href ? `${href}#inquiry-form` : '#inquiry-form');
    return (
      <div className="relative w-full h-full overflow-hidden bg-gradient-to-br from-slate-300 via-slate-200 to-slate-300 flex items-center justify-center select-none">
        {/* Blurred architectural backdrop */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.65),transparent_55%),radial-gradient(circle_at_75%_70%,rgba(148,163,184,0.55),transparent_55%)] blur-xl scale-110"
        />
        <div
          aria-hidden="true"
          className="absolute inset-4 rounded-xl bg-slate-400/25 backdrop-blur-md"
        />
        <Link
          href={reqHref}
          className="relative z-10 inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-white/95 hover:bg-white text-slate-800 text-xs sm:text-sm font-semibold shadow-md hover:shadow-lg transition-all cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5 text-[#D7191F]" />
          Request Photos
        </Link>
      </div>
    );
  }

  const goPrev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIdx((prev) => (prev - 1 + validImages.length) % validImages.length);
  };

  const goNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIdx((prev) => (prev + 1) % validImages.length);
  };

  const goTo = (e: React.MouseEvent, idx: number) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentIdx(idx);
  };

  const slideContent = (
    <div className="relative w-full h-full overflow-hidden">
      <div
        className="flex w-full h-full transition-transform duration-500 ease-out"
        style={{ transform: `translateX(-${currentIdx * 100}%)` }}
      >
        {validImages.map((src, idx) => (
          <img
            key={`${src}-${idx}`}
            src={src}
            alt={`${alt} - Photo ${idx + 1}`}
            loading={variant === 'card' ? 'lazy' : 'eager'}
            decoding="async"
            onError={(e) => {
              if (e.currentTarget.src !== window.location.origin + fallbackSrc) {
                e.currentTarget.src = fallbackSrc;
              }
            }}
            onClick={() => {
              if (variant === 'detail') setLightboxOpen(true);
            }}
            className={`w-full h-full object-cover shrink-0 ${
              variant === 'card'
                ? 'group-hover:scale-105 transition-transform duration-500'
                : 'cursor-zoom-in'
            }`}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {href ? (
        <Link href={href} className="block w-full h-full">
          {slideContent}
        </Link>
      ) : (
        slideContent
      )}

      {/* Photo count pill + Fullscreen trigger on detail */}
      {validImages.length > 0 && (
        <span
          className={`absolute z-10 px-2.5 py-1 rounded-lg bg-black/70 text-white font-semibold backdrop-blur-xs ${
            variant === 'detail' ? 'bottom-3.5 right-3.5 text-xs' : 'bottom-3 right-3 text-[11px]'
          }`}
        >
          {variant === 'detail'
            ? `${currentIdx + 1}/${validImages.length}`
            : validImages.length > 1
              ? `${currentIdx + 1}/${validImages.length}`
              : '1/1'}
        </span>
      )}
      {variant === 'detail' && validImages.length > 0 && (
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="absolute z-10 bottom-3.5 left-3.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/70 hover:bg-black/85 text-white text-xs font-semibold backdrop-blur-xs cursor-pointer"
        >
          <Expand className="w-3.5 h-3.5" />
          Fullscreen
        </button>
      )}

      {/* Prev / Next arrows */}
      {hasMultiple && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous photo"
            className={`absolute left-2.5 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-md flex items-center justify-center transition-all cursor-pointer ${
              variant === 'detail'
                ? 'w-9 h-9 opacity-90 hover:scale-105'
                : 'w-8 h-8 opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
            }`}
          >
            <ChevronLeft className={variant === 'detail' ? 'w-5 h-5' : 'w-4 h-4'} />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next photo"
            className={`absolute right-2.5 top-1/2 -translate-y-1/2 z-10 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-md flex items-center justify-center transition-all cursor-pointer ${
              variant === 'detail'
                ? 'w-9 h-9 opacity-90 hover:scale-105'
                : 'w-8 h-8 opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
            }`}
          >
            <ChevronRight className={variant === 'detail' ? 'w-5 h-5' : 'w-4 h-4'} />
          </button>
        </>
      )}

      {/* Dot indicators (cards only; detail uses 1/N counter; 32px accessible tap targets) */}
      {hasMultiple && variant !== 'detail' && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-1.5 z-10 flex items-center px-1 rounded-full bg-black/30 backdrop-blur-xs">
          {validImages.slice(0, 8).map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={(e) => goTo(e, idx)}
              aria-label={`View photo ${idx + 1}`}
              className="min-w-[32px] min-h-[32px] flex items-center justify-center cursor-pointer"
            >
              <span
                className={`block rounded-full transition-all ${
                  idx === currentIdx
                    ? 'w-2.5 h-2.5 bg-[#D7191F] ring-1 ring-white'
                    : 'w-1.5 h-1.5 bg-white/80 hover:bg-white'
                }`}
              />
            </button>
          ))}
        </div>
      )}
      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen && variant === 'detail' && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-xs flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative w-full max-w-5xl flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-white">
              <span className="text-sm font-bold">
                {alt} ({currentIdx + 1} / {validImages.length})
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close fullscreen photo viewer"
                className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative w-full h-[70vh] flex items-center justify-center bg-black/50 rounded-2xl overflow-hidden">
              <img
                src={validImages[currentIdx]}
                alt={`${alt} - Fullscreen ${currentIdx + 1}`}
                onError={(e) => {
                  if (e.currentTarget.src !== window.location.origin + fallbackSrc) {
                    e.currentTarget.src = fallbackSrc;
                  }
                }}
                className="max-h-full max-w-full object-contain"
              />
              {validImages.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous photo"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next photo"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
