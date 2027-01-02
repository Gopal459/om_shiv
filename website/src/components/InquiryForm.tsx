'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { submitCallback, submitLeadIntake, submitWebsiteInquiry } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { ConsentCheckboxes } from '@/components/ConsentCheckboxes';

interface InquiryFormProps {
  mode: 'property_lead' | 'list_property' | 'service' | 'contact';
  title: string;
  subtitle?: string;
  propertyId?: number;
  propertyCode?: string;
  propertyTitle?: string;
  defaultInquiryType?: string;
  initialRequest?: string | null;
  isModal?: boolean;
  onClose?: () => void;
}

export const InquiryForm: React.FC<InquiryFormProps> = ({
  mode,
  title,
  subtitle,
  propertyId,
  propertyCode,
  propertyTitle,
  defaultInquiryType = 'CONTACT_US',
  initialRequest = null,
  isModal = false,
  onClose,
}) => {
  const { user } = useAuth();
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [prefillTag, setPrefillTag] = useState<string | null>(null);
  const hasAutoPrefilledUser = useRef(false);

  useEffect(() => {
    if (!user || hasAutoPrefilledUser.current) return;
    hasAutoPrefilledUser.current = true;
    if (user.name && !user.name.startsWith('Propira User')) {
      setFullName((prev) => prev || user.name);
    }
    if (user.mobile) {
      setMobile((prev) => prev || user.mobile!.replace(/\D/g, '').slice(-10));
    }
    if (user.email) {
      setEmail((prev) => prev || user.email!);
    }
  }, [user]);
  const [locality, setLocality] = useState('');
  const [propertyCategory, setPropertyCategory] = useState('Residential Villa / Flat');
  const [transactionType, setTransactionType] = useState('Sell');
  const [expectedPrice, setExpectedPrice] = useState('');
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
  const successRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // T-12: Auto-prefill inquiry message when triggered by Brochure / Floor Plan / Photo request links
  useEffect(() => {
    const applyPrefillFromKind = (rawKind: string | null) => {
      if (!rawKind) return;
      const kind = rawKind.toLowerCase();
      const label = propertyTitle || propertyCode || 'this property';
      const codeSuffix = propertyCode && propertyTitle ? ` (${propertyCode})` : '';
      if (kind === 'brochure' || kind === 'floorplan') {
        setMessage(`Please share the Floor Plan & Brochure for ${label}${codeSuffix}.`);
        setPrefillTag('Floor Plan / Brochure Request');
      } else if (kind === 'photos') {
        setMessage(`Please share photos for ${label}${codeSuffix}.`);
        setPrefillTag('Photo Request');
      } else if (kind === 'contact') {
        setMessage(`I am interested in ${label}${codeSuffix}. Please call me back with details.`);
        setPrefillTag('Callback Request');
      } else {
        return;
      }
      setTimeout(() => {
        if (!isModal) {
          const el = document.getElementById('inquiry-form');
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        nameInputRef.current?.focus();
      }, 60);
    };

    if (initialRequest) {
      applyPrefillFromKind(initialRequest);
      return;
    }

    const syncFromLocation = () => {
      if (typeof window === 'undefined') return;
      const hash = window.location.hash || '';
      const qIdx = hash.indexOf('?');
      if (qIdx !== -1) {
        const params = new URLSearchParams(hash.slice(qIdx + 1));
        applyPrefillFromKind(params.get('request'));
        return;
      }
      const searchParams = new URLSearchParams(window.location.search);
      applyPrefillFromKind(searchParams.get('request'));
    };

    const onCustomPrefill = (ev: Event) => {
      const detail = (ev as CustomEvent<{ request?: string }>).detail;
      applyPrefillFromKind(detail?.request || null);
    };

    syncFromLocation();
    window.addEventListener('hashchange', syncFromLocation);
    window.addEventListener('propira:prefill-inquiry', onCustomPrefill as EventListener);
    return () => {
      window.removeEventListener('hashchange', syncFromLocation);
      window.removeEventListener('propira:prefill-inquiry', onCustomPrefill as EventListener);
    };
  }, [propertyTitle, propertyCode, initialRequest, isModal]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNameError(null);
    setMobileError(null);
    setTermsError(null);

    if (!fullName.trim()) {
      setNameError('Please enter your full name.');
      nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nameInputRef.current?.focus();
      return;
    }

    const rawMob = mobile.trim();
    if (/[a-zA-Z]/.test(rawMob)) {
      setMobileError('Please enter a valid 10-digit Indian mobile number starting with 6–9 (digits only).');
      mobileInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      mobileInputRef.current?.focus();
      return;
    }
    let mobDigits = rawMob.replace(/\D/g, '');
    if (mobDigits.startsWith('0') && mobDigits.length === 11) mobDigits = mobDigits.slice(1);
    if (mobDigits.startsWith('91') && mobDigits.length === 12) mobDigits = mobDigits.slice(2);
    if (!/^[6-9]\d{9}$/.test(mobDigits)) {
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
      if (mode === 'property_lead') {
        const refMatch =
          typeof document !== 'undefined'
            ? document.cookie.match(/(?:^|;\s*)am_ref=([^;]+)/)
            : null;
        const refCode = refMatch ? decodeURIComponent(refMatch[1]) : undefined;

        // Submit sequentially so /intake/lead commits before /intake/callback links to the same lead (no duplicate leads)
        await submitLeadIntake({
          source: refCode ? 'WEB_REF_LINK' : 'Propira_PROPERTY_DETAIL',
          full_name: fullName.trim(),
          mobile: mobile.trim(),
          email: email.trim() || undefined,
          lead_type: 'BUYER',
          related_listing_id: propertyCode,
          preferred_locality: locality.trim() || undefined,
          referral_code: refCode,
          terms_accepted: termsAccepted,
          marketing_consent: marketingConsent,
        });
        await submitCallback({
          name: fullName.trim(),
          mobile_number: mobile.trim(),
          property_id: propertyId,
          property_code: propertyCode,
          message: message.trim() || `Interested in ${propertyTitle || propertyCode || 'property'}`,
          terms_accepted: termsAccepted,
          marketing_consent: marketingConsent,
        });
        setSuccessMsg('Thank you! Our Propira property expert will call you shortly.');
      } else if (mode === 'list_property') {
        await submitWebsiteInquiry({
          inquiry_type: 'OWNER_LISTING',
          full_name: fullName.trim(),
          mobile: mobile.trim(),
          email: email.trim() || undefined,
          terms_accepted: termsAccepted,
          marketing_consent: marketingConsent,
          details: {
            transaction_type: transactionType,
            property_category: propertyCategory,
            locality: locality.trim(),
            expected_price: expectedPrice.trim(),
            description: message.trim(),
          },
        });
        setSuccessMsg('Property submitted! Our verification team will contact you within 24 hours.');
      } else {
        await submitWebsiteInquiry({
          inquiry_type: defaultInquiryType,
          full_name: fullName.trim(),
          mobile: mobile.trim(),
          email: email.trim() || undefined,
          terms_accepted: termsAccepted,
          marketing_consent: marketingConsent,
          details: {
            locality: locality.trim() || undefined,
            message: message.trim(),
          },
        });
        setSuccessMsg('Inquiry received! Our team will get back to you shortly.');
      }

      setFullName('');
      setMobile('');
      setEmail('');
      setLocality('');
      setExpectedPrice('');
      setMessage('');
      setTermsAccepted(false);
      setMarketingConsent(false);
      if (isModal && onClose) {
        if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = window.setTimeout(() => {
          onClose();
        }, 2500);
      } else {
        setTimeout(() => {
          successRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 50);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
      <h2 className="text-lg font-extrabold text-slate-900">{title}</h2>
      {subtitle && <p className="mt-1 text-[13px] text-slate-600">{subtitle}</p>}

      {successMsg ? (
        <div
          ref={successRef}
          role="status"
          aria-live="polite"
          className="mt-5 py-6 px-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center space-y-4 animate-fade-up"
        >
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg font-extrabold text-slate-900">Thank You!</h3>
            <p className="text-xs sm:text-sm font-semibold text-emerald-900">{successMsg}</p>
            <p className="text-xs text-slate-600">
              We have recorded your request and our Alwar advisor will reach out shortly.
            </p>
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
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors cursor-pointer"
          >
            {isModal && onClose ? 'Done' : 'Submit Another Request'}
          </button>
        </div>
      ) : (
      <>
      {prefillTag && (
        <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-[11px] font-bold text-[#D7191F]">
          Prefilled: {prefillTag}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
        <div>
          <label className="block text-[13px] font-semibold text-slate-800 mb-1">Full Name *</label>
          <input
            ref={nameInputRef}
            type="text"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (nameError) setNameError(null);
            }}
            placeholder="e.g. Ramesh Sharma"
            aria-invalid={Boolean(nameError)}
            className={`w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border rounded-xl focus:outline-none focus:ring-2 ${
              nameError
                ? 'border-[#D7191F] bg-red-50/40 focus:ring-[#D7191F]/30'
                : 'border-slate-200 focus:ring-[#D7191F]/25'
            }`}
          />
          {nameError && (
            <p role="alert" className="mt-1.5 text-xs font-semibold text-[#D7191F]">
              {nameError}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[13px] font-semibold text-slate-800 mb-1">Mobile Number *</label>
            <input
              ref={mobileInputRef}
              type="tel"
              required
              value={mobile}
              onChange={(e) => {
                setMobile(e.target.value);
                if (mobileError) setMobileError(null);
              }}
              placeholder="10-digit mobile"
              aria-invalid={Boolean(mobileError)}
              className={`w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border rounded-xl focus:outline-none focus:ring-2 ${
                mobileError
                  ? 'border-[#D7191F] bg-red-50/40 focus:ring-[#D7191F]/30'
                  : 'border-slate-200 focus:ring-[#D7191F]/25'
              }`}
            />
            {mobileError && (
              <p role="alert" className="mt-1.5 text-xs font-semibold text-[#D7191F]">
                {mobileError}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email (Optional)</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
            />
          </div>
        </div>

        {mode === 'list_property' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Want to</label>
                <select
                  value={transactionType}
                  onChange={(e) => setTransactionType(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                >
                  <option value="Sell">Sell Property</option>
                  <option value="Rent">Rent Out Property</option>
                  <option value="PG">List PG</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Property Type</label>
                <select
                  value={propertyCategory}
                  onChange={(e) => setPropertyCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                >
                  <option value="Residential Villa / Flat">Residential Villa / Flat</option>
                  <option value="Residential Plot / Land">Residential Plot / Land</option>
                  <option value="Commercial Shop / Office">Commercial Shop / Office</option>
                  <option value="Industrial / Warehouse">Industrial / Warehouse</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Locality in Alwar *</label>
                <input
                  type="text"
                  required
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="e.g. Scheme No. 3, Tapukara"
                  className="w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Price (₹)</label>
                <input
                  type="text"
                  value={expectedPrice}
                  onChange={(e) => setExpectedPrice(e.target.value)}
                  placeholder="e.g. 55 Lakh"
                  className="w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25"
                />
              </div>
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Message / Requirements</label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Share your preferred visit time, budget or property details..."
            className="w-full px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-500 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 resize-none"
          />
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
          />
          {termsError && (
            <p role="alert" className="mt-1.5 text-xs font-semibold text-[#D7191F]">
              {termsError}
            </p>
          )}
        </div>

        {errorMsg && (
          <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#D7191F] text-xs font-medium">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="btn-primary w-full shadow-sm"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {submitting ? 'Submitting...' : 'Submit Request'}
        </button>
      </form>
      </>
      )}
    </div>
  );
};
