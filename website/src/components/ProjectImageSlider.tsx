'use client';

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';

export const ProjectImageSlider: React.FC<{
  projectName: string;
  images: string[];
}> = ({ projectName, images }) => {
  const safeImages = images.length > 0 ? images : ['/images/prop-apartment.svg'];
  const [currentIdx, setCurrentIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const prev = () => setCurrentIdx((i) => (i - 1 + safeImages.length) % safeImages.length);
  const next = () => setCurrentIdx((i) => (i + 1) % safeImages.length);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, safeImages.length]);

  const side1 = safeImages[(currentIdx + 1) % safeImages.length] || safeImages[0];
  const side2 = safeImages[(currentIdx + 2) % safeImages.length] || safeImages[0];

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        {/* Main Slider Image */}
        <div className="md:col-span-8 relative h-72 sm:h-96 rounded-2xl overflow-hidden bg-slate-100 group">
          <img
            src={safeImages[currentIdx]}
            alt={`${projectName} photo ${currentIdx + 1}`}
            onClick={() => setLightboxOpen(true)}
            className="w-full h-full object-cover cursor-pointer transition-transform duration-300 group-hover:scale-[1.02]"
          />

          {safeImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  prev();
                }}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-md flex items-center justify-center cursor-pointer transition-all"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  next();
                }}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-md flex items-center justify-center cursor-pointer transition-all"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
            <span className="px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-bold">
              {currentIdx + 1} / {safeImages.length}
            </span>
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="pointer-events-auto inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
            >
              <Expand className="w-3 h-3" /> View Slider
            </button>
          </div>
        </div>

        {/* Side Thumbnails */}
        <div className="md:col-span-4 grid grid-cols-2 md:grid-cols-1 gap-3">
          <div
            onClick={() => {
              if (safeImages.length > 1) setCurrentIdx((currentIdx + 1) % safeImages.length);
              setLightboxOpen(true);
            }}
            className="h-36 sm:h-[186px] rounded-2xl overflow-hidden bg-slate-100 cursor-pointer group"
          >
            <img
              src={side1}
              alt={`${projectName} preview 2`}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </div>
          <div
            onClick={() => {
              if (safeImages.length > 2) setCurrentIdx((currentIdx + 2) % safeImages.length);
              setLightboxOpen(true);
            }}
            className="h-36 sm:h-[186px] rounded-2xl overflow-hidden bg-slate-100 relative cursor-pointer group"
          >
            <img
              src={side2}
              alt={`${projectName} preview 3`}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            {safeImages.length > 3 && (
              <div className="absolute inset-0 bg-slate-900/50 text-white font-extrabold text-sm flex items-center justify-center">
                +{safeImages.length - 3} More Photos
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox Slider Modal */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative w-full max-w-5xl flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-white">
              <span className="text-sm font-bold">
                {projectName} ({currentIdx + 1} / {safeImages.length})
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close slider"
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative w-full h-[65vh] flex items-center justify-center bg-black/40 rounded-2xl overflow-hidden">
              <img
                src={safeImages[currentIdx]}
                alt={`${projectName} slide ${currentIdx + 1}`}
                className="max-h-full max-w-full object-contain"
              />
              {safeImages.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={prev}
                    aria-label="Previous slide"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={next}
                    aria-label="Next slide"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </>
              )}
            </div>

            {/* Thumbnail Strip */}
            {safeImages.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto max-w-full py-1">
                {safeImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                      idx === currentIdx ? 'border-[#F04B42] scale-105' : 'border-white/20 opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={img} alt={`Thumb ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
