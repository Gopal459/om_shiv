'use client';

import React, { useEffect, useState } from 'react';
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
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

  useEffect(() => {
    if (!user) return;
    if (!name && user.name && !user.name.startsWith('Propira User')) {
      setName(user.name);
    }
    if (!mobile && user.mobile) {
      setMobile(user.mobile.replace(/\D/g, '').slice(-10));
    }
  }, [user, name, mobile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMobile = mobile.replace(/\D/g, '');
    if (!name.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (cleanMobile.length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!termsAccepted) {
      setErrorMsg('Please agree to the Terms of Use and Privacy Policy.');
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
      setSuccessMsg('Callback requested! Our Propira advisor will call you shortly.');
      setName('');
      setMobile('');
      setMessage('');
      setTermsAccepted(false);
      setMarketingConsent(false);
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
              onClick={() => setOpen(false)}
              aria-label="Close callback form"
              className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form Body */}
          <div className="p-5 space-y-4">
            {successMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#D7191F] text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full Name"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F]"
              />

              <div className="flex items-stretch border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-[#D7191F]/20 focus-within:border-[#D7191F]">
                <span className="px-3 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 shrink-0">
                  <span aria-hidden="true">🇮🇳</span>
                  <span>+91</span>
                </span>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="Enter Mobile Number"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              <div className="relative">
                <input
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Type your message (Optional)"
                  className="w-full pl-3.5 pr-9 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F]"
                />
                <Pencil className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3.5 pointer-events-none" />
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

              <ConsentCheckboxes
                termsAccepted={termsAccepted}
                onTermsChange={setTermsAccepted}
                marketingConsent={marketingConsent}
                onMarketingChange={setMarketingConsent}
                compact
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting ? 'Submitting...' : 'Submit'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setSuccessMsg(null);
          setErrorMsg(null);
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
