'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  CheckCircle2,
  IndianRupee,
  Loader2,
  Mail,
  Pencil,
  PhoneCall,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { submitCallback } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { ConsentCheckboxes } from '@/components/ConsentCheckboxes';

const PROMISE_ITEMS = [
  { label: 'Assured\nPrivacy', icon: ShieldCheck },
  { label: 'Expert\nConsultation', icon: UserRound },
  { label: 'Free\nSite Visit', icon: Car },
  { label: 'Best\nPrice', icon: IndianRupee },
];

export const FloatingCallbackWidget: React.FC = () => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const termsContainerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const hasAutoPrefilledRef = useRef(false);

  const closePopup = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setOpen(false);
    setSuccessMsg(null);
    setErrorMsg(null);
    setNameError(null);
    setMobileError(null);
    setTermsError(null);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open || !user || hasAutoPrefilledRef.current) return;
    hasAutoPrefilledRef.current = true;
    if (user.name && !user.name.startsWith('Propira User')) {
      setName((prev) => prev || user.name);
    }
    if (user.mobile) {
      setMobile((prev) => prev || user.mobile!.replace(/\D/g, '').slice(-10));
    }
  }, [open, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNameError(null);
    setMobileError(null);
    setTermsError(null);

    if (!name.trim()) {
      setNameError('Please enter your full name.');
      nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nameInputRef.current?.focus();
      return;
    }
    let cleanMobile = mobile.replace(/\D/g, '');
    if (cleanMobile.startsWith('0') && cleanMobile.length === 11) cleanMobile = cleanMobile.slice(1);
    if (cleanMobile.startsWith('91') && cleanMobile.length === 12) cleanMobile = cleanMobile.slice(2);
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setMobileError('Please enter a valid 10-digit Indian mobile number starting with 6–9.');
      mobileInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      mobileInputRef.current?.focus();
      return;
    }
    if (!termsAccepted) {
      setTermsError('Please agree to the Terms of Use and Privacy Policy to continue.');
      termsContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setSubmitting(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const refMatch =
        typeof document !== 'undefined'
          ? document.cookie.match(/(?:^|;\s*)am_ref=([^;]+)/)
          : null;
      const refCode = refMatch ? decodeURIComponent(refMatch[1]) : undefined;
      const noteParts = [message.trim(), refCode ? `[Ref: ${refCode}]` : ''].filter(Boolean);

      const propEl =
        typeof document !== 'undefined'
          ? document.querySelector('[data-propira-property-id]')
          : null;
      const rawPropId = propEl?.getAttribute('data-propira-property-id');
      const rawPropCode = propEl?.getAttribute('data-propira-property-code') || undefined;
      const parsedPropId = rawPropId && Number(rawPropId) > 0 ? Number(rawPropId) : undefined;

      await submitCallback({
        name: name.trim(),
        mobile_number: cleanMobile,
        message: noteParts.join(' ') || undefined,
        property_id: parsedPropId,
        property_code: rawPropCode,
        terms_accepted: termsAccepted,
        marketing_consent: marketingConsent,
      });
      setSuccessMsg('Thank you! Your callback request has been submitted. Our Propira advisor will call you shortly.');
      setName('');
      setMobile('');
      setMessage('');
      setTermsAccepted(false);
      setMarketingConsent(false);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        closePopup();
      }, 2600);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not submit callback request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="hidden md:flex fixed bottom-5 right-5 z-50 flex-col items-end">
      {/* Popup Card */}
      {open && (
        <div
          role="dialog"
          aria-label="Request a Call Back"
          className="mb-3 w-[340px] sm:w-[370px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-visible animate-fade-up"
        >
          {/* Dark Header with Overlapping Circular Logo */}
          <div className="relative bg-gradient-to-r from-[#1E1E1E] via-[#2D2D2D] to-[#4A4A4A] px-4 py-3.5 rounded-t-2xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 -mt-7 rounded-full bg-white border-2 border-[#D7191F]/30 shadow-lg flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                <img
                  src="/images/logo1.webp"
                  alt="Propira"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain"
                />
              </div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
                Request a Call Back
              </h3>
            </div>
            <button
              type="button"
              onClick={closePopup}
              aria-label="Close callback form"
              className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form Body / Thank You State */}
          <div className="p-5 space-y-4">
            {successMsg ? (
              <div
                role="status"
                aria-live="polite"
                className="py-4 px-2 text-center space-y-4 animate-fade-up"
              >
                <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-base font-extrabold text-slate-900">Thank You!</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">{successMsg}</p>
                </div>
                <button
                  type="button"
                  onClick={closePopup}
                  className="w-full py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold shadow-sm transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                {errorMsg && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#D7191F] text-xs font-semibold">
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Full Name *</label>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder="Full Name"
                  aria-invalid={Boolean(nameError)}
                  className={`w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border rounded-xl focus:outline-none focus:ring-2 ${
                    nameError
                      ? 'border-[#D7191F] bg-red-50/40 focus:ring-[#D7191F]/30'
                      : 'border-slate-200 focus:ring-[#D7191F]/20 focus:border-[#D7191F]'
                  }`}
                />
                {nameError && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-[#D7191F]">
                    {nameError}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Mobile Number *</label>
                <div
                  className={`flex items-stretch border rounded-xl overflow-hidden focus-within:ring-2 ${
                    mobileError
                      ? 'border-[#D7191F] bg-red-50/40 focus-within:ring-[#D7191F]/30'
                      : 'border-slate-200 focus-within:ring-[#D7191F]/20 focus-within:border-[#D7191F]'
                  }`}
                >
                  <span className="px-3 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 shrink-0">
                    <span aria-hidden="true">🇮🇳</span>
                    <span>+91</span>
                  </span>
                  <input
                    ref={mobileInputRef}
                    type="tel"
                    value={mobile}
                    onChange={(e) => {
                      setMobile(e.target.value);
                      if (mobileError) setMobileError(null);
                    }}
                    placeholder="Enter Mobile Number"
                    aria-invalid={Boolean(mobileError)}
                    className="w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none bg-transparent"
                  />
                </div>
                {mobileError && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-[#D7191F]">
                    {mobileError}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">Message (Optional)</label>
                <div className="relative">
                  <input
                    type="text"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Type your message (Optional)"
                    className="w-full pl-3.5 pr-9 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F]"
                  />
                  <Pencil className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3.5 pointer-events-none" />
                </div>
              </div>

              {/* Our Promise */}
              <div className="pt-1">
                <p className="text-center text-xs font-extrabold text-slate-700 mb-2">
                  Our Promise
                </p>
                <div className="grid grid-cols-4 border border-dashed border-slate-300 rounded-xl divide-x divide-dashed divide-slate-300 bg-slate-50/50 py-2.5">
                  {PROMISE_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className="px-1.5 flex flex-col items-center justify-start text-center gap-1"
                      >
                        <Icon className="w-4 h-4 text-[#D7191F]" />
                        <span className="text-[10px] leading-tight font-semibold text-slate-600 whitespace-pre-line">
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div ref={termsContainerRef}>
                <ConsentCheckboxes
                  termsAccepted={termsAccepted}
                  onTermsChange={(checked) => {
                    setTermsAccepted(checked);
                    if (checked && termsError) setTermsError(null);
                  }}
                  marketingConsent={marketingConsent}
                  onMarketingChange={setMarketingConsent}
                  compact
                />
                {termsError && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-[#D7191F]">
                    {termsError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Submitting...' : 'Submit'}
              </button>
            </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={() => {
          if (open) {
            closePopup();
          } else {
            hasAutoPrefilledRef.current = false;
            setSuccessMsg(null);
            setErrorMsg(null);
            setOpen(true);
          }
        }}
        aria-label="Request a Call Back"
        title="Request a Call Back"
        className="w-13 h-13 p-2.5 rounded-xl bg-white border-2 border-[#D7191F] text-[#D7191F] shadow-lg hover:shadow-xl hover:scale-105 transition-all flex items-center justify-center cursor-pointer relative"
      >
        {open ? (
          <X className="w-6 h-6" />
        ) : (
          <div className="relative flex items-center justify-center w-7 h-7">
            <PhoneCall className="w-5 h-5" />
            <Mail className="w-3.5 h-3.5 absolute -top-0.5 -right-1 bg-white rounded-xs" />
          </div>
        )}
      </button>
    </div>
  );
};
