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

  return (
    <>
      <div className="space-y-3">
        {/* Main Full-Width Slider with Blurred Backdrop (prevents awkward cropping) */}
        <div className="relative h-72 sm:h-[420px] rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-sm group">
          <img
            src={safeImages[currentIdx]}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-40 pointer-events-none"
          />
          <img
            src={safeImages[currentIdx]}
            alt={`${projectName} photo ${currentIdx + 1}`}
            onClick={() => setLightboxOpen(true)}
            className="relative z-[1] w-full h-full object-contain cursor-pointer transition-transform duration-300"
          />

          {safeImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={prev}
                aria-label="Previous photo"
                className="absolute z-10 left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg flex items-center justify-center cursor-pointer transition-all"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={next}
                aria-label="Next photo"
                className="absolute z-10 right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg flex items-center justify-center cursor-pointer transition-all"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          {/* Bottom Controls: Counter, Dots, Fullscreen */}
          <div className="absolute z-10 bottom-3 left-3 right-3 flex items-center justify-between">
            <span className="px-3 py-1 rounded-full bg-slate-900/75 backdrop-blur-xs text-white text-[11px] font-bold">
              {currentIdx + 1} / {safeImages.length}
            </span>

            {safeImages.length > 1 && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/60 backdrop-blur-xs">
                {safeImages.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    aria-label={`Go to slide ${idx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === currentIdx ? 'w-5 bg-[#E11D2E]' : 'w-2 bg-white/60 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/75 hover:bg-slate-900 backdrop-blur-xs text-white text-[11px] font-bold cursor-pointer"
            >
              <Expand className="w-3 h-3" /> Fullscreen
            </button>
          </div>
        </div>

        {/* Clickable Thumbnail Strip */}
        {safeImages.length > 1 && (
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {safeImages.map((img, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={`relative w-24 h-16 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-100 cursor-pointer transition-all ${
                  idx === currentIdx
                    ? 'border-[#E11D2E] ring-2 ring-[#E11D2E]/25'
                    : 'border-slate-200 opacity-75 hover:opacity-100'
                }`}
              >
                <img src={img} alt={`${projectName} thumb ${idx + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}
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

            {safeImages.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto max-w-full py-1">
                {safeImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                      idx === currentIdx ? 'border-[#E11D2E] scale-105' : 'border-white/20 opacity-60 hover:opacity-100'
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
