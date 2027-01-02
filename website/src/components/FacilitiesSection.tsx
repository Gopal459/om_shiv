'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileSignature,
  Hammer,
  HardHat,
  Loader2,
  PaintBucket,
  Palette,
  Phone,
  Ruler,
  Sparkles,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { API_BASE, resolveImageUrl, submitWebsiteInquiry } from '@/lib/api';
import { PROPIRA_PHONE_DISPLAY, PROPIRA_PHONE_E164 } from '@/lib/contactConfig';
import { useAuth } from '@/context/AuthContext';
import { ConsentCheckboxes } from '@/components/ConsentCheckboxes';

interface FacilityItem {
  id: string;
  label: string;
  imageUrl?: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  bgTint: string;
}

const ICON_MAP: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string; bg: string }> = {
  'file-signature': { icon: FileSignature, color: 'text-[#D7191F]', bg: 'bg-red-50' },
  compass: { icon: Compass, color: 'text-amber-600', bg: 'bg-amber-50' },
  ruler: { icon: Ruler, color: 'text-[#D7191F]', bg: 'bg-rose-50' },
  palette: { icon: Palette, color: 'text-purple-600', bg: 'bg-purple-50' },
  'hard-hat': { icon: HardHat, color: 'text-amber-700', bg: 'bg-yellow-50' },
  zap: { icon: Zap, color: 'text-orange-600', bg: 'bg-orange-50' },
  wrench: { icon: Wrench, color: 'text-sky-600', bg: 'bg-sky-50' },
  hammer: { icon: Hammer, color: 'text-emerald-700', bg: 'bg-emerald-50' },
  'paint-bucket': { icon: PaintBucket, color: 'text-pink-600', bg: 'bg-pink-50' },
  sparkles: { icon: Sparkles, color: 'text-teal-600', bg: 'bg-teal-50' },
};

const FACILITIES: FacilityItem[] = [
  {
    id: 'rent-agreement',
    label: 'Rent Agreement',
    icon: FileSignature,
    iconColor: 'text-[#D7191F]',
    bgTint: 'bg-red-50',
  },
  {
    id: 'vastu-expert',
    label: 'Vastu Expert',
    icon: Compass,
    iconColor: 'text-amber-600',
    bgTint: 'bg-amber-50',
  },
  {
    id: 'architects',
    label: 'Architects',
    icon: Ruler,
    iconColor: 'text-[#D7191F]',
    bgTint: 'bg-rose-50',
  },
  {
    id: 'interior-designer',
    label: 'Interior Designer',
    icon: Palette,
    iconColor: 'text-purple-600',
    bgTint: 'bg-purple-50',
  },
  {
    id: 'civil-contractor',
    label: 'Civil Contractor',
    icon: HardHat,
    iconColor: 'text-amber-700',
    bgTint: 'bg-yellow-50',
  },
  {
    id: 'electrician',
    label: 'Electrician',
    icon: Zap,
    iconColor: 'text-orange-600',
    bgTint: 'bg-orange-50',
  },
  {
    id: 'plumber',
    label: 'Plumber',
    icon: Wrench,
    iconColor: 'text-sky-600',
    bgTint: 'bg-sky-50',
  },
  {
    id: 'carpenter',
    label: 'Carpenter',
    icon: Hammer,
    iconColor: 'text-emerald-700',
    bgTint: 'bg-emerald-50',
  },
  {
    id: 'painter',
    label: 'Painter',
    icon: PaintBucket,
    iconColor: 'text-pink-600',
    bgTint: 'bg-pink-50',
  },
  {
    id: 'deep-cleaning',
    label: 'Home Cleaning',
    icon: Sparkles,
    iconColor: 'text-teal-600',
    bgTint: 'bg-teal-50',
  },
];

export const FacilitiesSection: React.FC = () => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [facilitiesList, setFacilitiesList] = useState<FacilityItem[]>(FACILITIES);
  const [phoneVisibility, setPhoneVisibility] = useState<'FREE' | 'PAID' | 'HIDDEN'>('FREE');
  const [selected, setSelected] = useState<FacilityItem | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/v1/public/facilities`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.phone_visibility && ['FREE', 'PAID', 'HIDDEN'].includes(data.phone_visibility)) {
          setPhoneVisibility(data.phone_visibility);
        }
        if (Array.isArray(data?.items) && data.items.length > 0) {
          setFacilitiesList(
            data.items.map((it: any) => {
              const meta = ICON_MAP[it.icon_key] || ICON_MAP.sparkles;
              return {
                id: it.slug || String(it.id),
                label: it.label,
                imageUrl: it.imageUrl || it.image_url ? resolveImageUrl(it.imageUrl || it.image_url) : undefined,
                icon: meta.icon,
                iconColor: meta.color,
                bgTint: meta.bg,
              };
            })
          );
        }
      })
      .catch(() => {});
  }, []);
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [locality, setLocality] = useState('');
  const hasAutoPrefilledRef = useRef(false);

  useEffect(() => {
    if (!user || hasAutoPrefilledRef.current) return;
    hasAutoPrefilledRef.current = true;
    if (user.name && !user.name.startsWith('Propira User')) {
      setName((prev) => prev || user.name);
    }
    if (user.mobile) {
      setMobile((prev) => prev || user.mobile!.replace(/\D/g, '').slice(-10));
    }
  }, [user]);
  const [submitting, setSubmitting] = useState(false);
  const [failedImgIds, setFailedImgIds] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const closeModal = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setSelected(null);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const handleBookFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !name.trim() || !mobile.trim()) return;
    if (!termsAccepted) {
      setErrorMsg('Please agree to the Terms of Use and Privacy Policy to continue.');
      return;
    }
    setSubmitting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await submitWebsiteInquiry({
        inquiry_type: 'SERVICE_FACILITY',
        full_name: name.trim(),
        mobile: mobile.trim(),
        terms_accepted: termsAccepted,
        marketing_consent: marketingConsent,
        details: {
          facility: selected.label,
          locality: locality.trim() || 'Alwar',
        },
      });
      setStatusMsg(`Request booked for ${selected.label}! Our verified Alwar partner will call you shortly.`);
      setLocality('');
      setTermsAccepted(false);
      setMarketingConsent(false);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        closeModal();
      }, 2200);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-5">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Facilities for Property
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Trusted home, legal, and construction professionals in Alwar
          </p>
        </div>

        <div className="relative">
          {/* Left Arrow */}
          <button
            type="button"
            onClick={() => scrollByAmount(-1)}
            aria-label="Previous facility"
            className="hidden sm:flex absolute -left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#D7191F] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* Horizontal Scroll Track */}
          <div
            ref={scrollRef}
            className="flex gap-3.5 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-hide py-2 px-0.5"
          >
            {facilitiesList.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelected(item);
                    setStatusMsg(null);
                  }}
                  className="snap-start shrink-0 w-[132px] sm:w-[144px] group bg-white rounded-2xl border border-slate-200/80 hover:border-[#D7191F]/40 p-4 flex flex-col items-center text-center shadow-sm hover:shadow-lg hover:-translate-y-1.5 transition-all duration-300 cursor-pointer"
                >
                  <div
                    className={`w-14 h-14 rounded-2xl ${item.bgTint} flex items-center justify-center mb-3 group-hover:scale-110 transition-transform duration-300 overflow-hidden`}
                  >
                    {item.imageUrl && !failedImgIds[item.id] ? (
                      <img
                        src={item.imageUrl}
                        alt={item.label}
                        loading="lazy"
                        decoding="async"
                        onError={() =>
                          setFailedImgIds((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Icon className={`w-7 h-7 ${item.iconColor}`} />
                    )}
                  </div>
                  <span className="text-xs font-bold text-slate-800 group-hover:text-[#D7191F] leading-snug">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Arrow */}
          <button
            type="button"
            onClick={() => scrollByAmount(1)}
            aria-label="Next facility"
            className="hidden sm:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-lg items-center justify-center text-slate-700 hover:text-[#D7191F] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Book Facility Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden animate-fade-up">
            <div className="flex items-center justify-between px-6 py-4 bg-[#D7191F] text-white">
              <h3 className="text-base font-bold">Book {selected.label}</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={closeModal}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {statusMsg ? (
              <div className="p-6 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-extrabold text-slate-900">Thank You! Request Submitted</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">{statusMsg}</p>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  className="w-full py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
            <form onSubmit={handleBookFacility} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Need a verified <strong>{selected.label}</strong> in Alwar? Share your details for a
                quick callback &amp; quote.
              </p>
              {phoneVisibility === 'FREE' && (
                <a
                  href={`tel:${PROPIRA_PHONE_E164}`}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 transition-colors"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-extrabold">
                    <Phone className="w-4 h-4 text-emerald-600" />
                    Direct Call (Free): {PROPIRA_PHONE_DISPLAY}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700">Call Now →</span>
                </a>
              )}
              {phoneVisibility === 'PAID' && (
                <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                  Direct vendor contact requires a paid plan — submit this form for a Propira callback.
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Amit Sharma"
                  className="w-full px-3.5 py-2.5 text-base border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3.5 py-2.5 text-base border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Locality in Alwar</label>
                <input
                  type="text"
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="e.g. Scheme No. 8, Kala Kuan, Alwar"
                  className="w-full px-3.5 py-2.5 text-base border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                />
              </div>
              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                  {errorMsg}
                </div>
              )}
              <ConsentCheckboxes
                termsAccepted={termsAccepted}
                onTermsChange={setTermsAccepted}
                marketingConsent={marketingConsent}
                onMarketingChange={setMarketingConsent}
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Submitting...' : `Request ${selected.label}`}
              </button>
            </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
