'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck, UserRound, Zap } from 'lucide-react';
import { submitProjectLead } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { ConsentCheckboxes } from '@/components/ConsentCheckboxes';

export const ProjectEnquiryForm: React.FC<{
  projectId: number;
  projectName: string;
  builderName?: string;
  builderMobile?: string;
  initialRequest?: string | null;
  isModal?: boolean;
  onClose?: () => void;
}> = ({
  projectId,
  projectName,
  builderName,
  builderMobile,
  initialRequest = null,
  isModal = false,
  onClose,
}) => {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [prefillTag, setPrefillTag] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const termsContainerRef = useRef<HTMLDivElement | null>(null);
  const hasAutoPrefilledRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!user || hasAutoPrefilledRef.current) return;
    hasAutoPrefilledRef.current = true;
    if (user.name && !user.name.startsWith('Propira User')) {
      setName((prev) => prev || user.name);
    }
    if (user.mobile) {
      setMobile((prev) => prev || user.mobile!.replace(/\D/g, '').slice(-10));
    }
    if (user.email) {
      setEmail((prev) => prev || user.email!);
    }
  }, [user]);

  useEffect(() => {
    const applyRequest = (req: string | null) => {
      if (!req) return;
      const kind = req.toLowerCase();
      if (kind === 'brochure' || kind === 'floorplan') {
        setRequestNote(`Please share the full developer PDF brochure & floor plan for ${projectName}.`);
        setPrefillTag('Brochure / Floor Plan Request');
      } else if (kind === 'contact') {
        setRequestNote(`I am interested in ${projectName}. Please call me back with details.`);
        setPrefillTag('Developer Callback Request');
      } else {
        return;
      }
      setTimeout(() => {
        if (!isModal) {
          document.getElementById('contact-seller')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        nameInputRef.current?.focus();
      }, 60);
    };

    if (initialRequest) {
      applyRequest(initialRequest);
      return;
    }

    const syncFromHash = () => {
      if (typeof window === 'undefined') return;
      const hash = window.location.hash || '';
      const qIdx = hash.indexOf('?');
      if (qIdx === -1) return;
      const req = new URLSearchParams(hash.slice(qIdx + 1)).get('request');
      applyRequest(req);
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [projectName, initialRequest, isModal]);

  const contactLabel = builderMobile
    ? `+91 ${builderMobile}`
    : 'Verified Developer Desk';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNameError(null);
    setMobileError(null);
    setTermsError(null);

    if (!name.trim()) {
      setNameError('Please enter your name.');
      nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nameInputRef.current?.focus();
      return;
    }

    const digits = mobile.replace(/\D/g, '').slice(0, 10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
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
    try {
      const refMatch =
        typeof document !== 'undefined'
          ? document.cookie.match(/(?:^|;\s*)am_ref=([^;]+)/)
          : null;
      const refCode = refMatch ? decodeURIComponent(refMatch[1]) : undefined;

      const res = await submitProjectLead({
        project_id: projectId,
        contact_name: name.trim(),
        contact_mobile: digits,
        contact_email: email.trim() || undefined,
        terms_accepted: termsAccepted,
        marketing_consent: marketingConsent,
        ...(refCode ? { referral_code: refCode } : {}),
      });
      setSuccessMsg(res.message || 'Thank you! Our project advisor will call you shortly.');
      setName('');
      setMobile('');
      setEmail('');
      setTermsAccepted(false);
      setMarketingConsent(false);
      if (isModal && onClose) {
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = window.setTimeout(() => {
          onClose();
        }, 2500);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit project enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div id="contact-seller" className="space-y-3 scroll-mt-24">
      <div className="px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
        <Zap className="w-4 h-4 text-amber-500 shrink-0" />
        <span>You have a fine taste. This project is great!</span>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-md space-y-4">
        <h2 className="text-base font-extrabold text-slate-900">Contact Seller</h2>

        <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#F7F7F8]">
          <div className="w-11 h-11 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center shrink-0">
            <UserRound className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-slate-900 truncate">
              {builderName || 'Authorized Developer'}
            </div>
            <div className="text-[11px] font-semibold text-slate-500">Developer</div>
            <div className="text-xs font-mono font-bold text-slate-700">{contactLabel}</div>
          </div>
        </div>

        {successMsg ? (
          <div
            role="status"
            aria-live="polite"
            className="py-5 px-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center space-y-3.5 animate-fade-up"
          >
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-extrabold text-slate-900">Thank You!</h3>
              <p className="text-xs font-semibold text-emerald-900 leading-relaxed">{successMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (closeTimerRef.current) {
                  window.clearTimeout(closeTimerRef.current);
                  closeTimerRef.current = null;
                }
                if (isModal && onClose) {
                  onClose();
                } else {
                  setSuccessMsg(null);
                  setErrorMsg(null);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors cursor-pointer"
            >
              {isModal && onClose ? 'Done' : 'Send Another Enquiry'}
            </button>
          </div>
        ) : (
        <>
        <p className="text-xs font-bold text-slate-700">Please share your contact</p>

        {prefillTag && (
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#D7191F] space-y-0.5">
            <div className="font-bold">Prefilled: {prefillTag}</div>
            {requestNote && <div className="text-[11px] text-slate-700">{requestNote}</div>}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <div>
            <input
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="Enter Your Name *"
              aria-invalid={Boolean(nameError)}
              className={`w-full px-3.5 py-2.5 text-base border rounded-xl focus:outline-none focus:ring-2 ${
                nameError
                  ? 'border-[#D7191F] bg-red-50/40 focus:ring-[#D7191F]/30'
                  : 'border-slate-200 focus:ring-[#D7191F]/20 focus:border-[#D7191F]'
              }`}
            />
            {nameError && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-[#D7191F]">
                {nameError}
              </p>
            )}
          </div>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter Your Email (Optional)"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F]"
          />
          <div>
            <div className={`flex items-stretch border rounded-xl overflow-hidden ${mobileError ? 'border-[#D7191F] bg-red-50/40' : 'border-slate-200'}`}>
              <span className="px-3 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1">
                <span>🇮🇳</span> +91
              </span>
              <input
                ref={mobileInputRef}
                type="tel"
                required
                maxLength={10}
                value={mobile}
                onChange={(e) => {
                  setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                  if (mobileError) setMobileError(null);
                }}
                placeholder="10-Digit Mobile *"
                aria-invalid={Boolean(mobileError)}
                className="w-full px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>
            {mobileError && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-[#D7191F]">
                {mobileError}
              </p>
            )}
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
              <p role="alert" className="mt-1.5 text-xs font-semibold text-[#D7191F]">
                {termsError}
              </p>
            )}
          </div>

          {errorMsg && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#D7191F] text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full shadow-md"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            {submitting ? 'Submitting...' : 'Request Callback / Enquiry'}
          </button>
        </form>
        </>
        )}
      </div>
    </div>
  );
};
