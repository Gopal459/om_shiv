'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck, UserRound, Zap } from 'lucide-react';
import { submitProjectLead } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { ConsentCheckboxes } from '@/components/ConsentCheckboxes';

export const ProjectEnquiryForm: React.FC<{
  projectId: number;
  projectName: string;
  builderName?: string;
  builderMobile?: string;
}> = ({ projectId, projectName, builderName, builderMobile }) => {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    if (!name && user.name && !user.name.startsWith('Propira User')) {
      setName(user.name);
    }
    if (!mobile && user.mobile) {
      setMobile(user.mobile.replace(/\D/g, '').slice(-10));
    }
    if (!email && user.email) {
      setEmail(user.email);
    }
  }, [user, name, mobile, email]);

  const contactLabel = builderMobile
    ? `+91 ${builderMobile}`
    : 'Verified Developer Desk';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = mobile.replace(/\D/g, '').slice(0, 10);
    if (!/^[0-9]{10}$/.test(digits)) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!termsAccepted) {
      setErrorMsg('Please agree to the Terms of Use and Privacy Policy to continue.');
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

      const res = await submitProjectLead({
        project_id: projectId,
        contact_name: name.trim(),
        contact_mobile: digits,
        contact_email: email.trim() || undefined,
        terms_accepted: termsAccepted,
        marketing_consent: marketingConsent,
        ...(refCode ? { referral_code: refCode } : {}),
      });
      setSuccessMsg(res.message);
      setName('');
      setMobile('');
      setEmail('');
      setTermsAccepted(false);
      setMarketingConsent(false);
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

        <p className="text-xs font-bold text-slate-700">Please share your contact</p>

        {successMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#E11D2E] text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter Your Name *"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CE0000]/20 focus:border-[#CE0000]"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter Your Email (Optional)"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CE0000]/20 focus:border-[#CE0000]"
          />
          <div className="flex items-stretch border border-slate-200 rounded-xl overflow-hidden">
            <span className="px-3 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1">
              <span>🇮🇳</span> +91
            </span>
            <input
              type="tel"
              required
              maxLength={10}
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-Digit Mobile *"
              className="w-full px-3.5 py-2.5 text-sm focus:outline-none"
            />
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
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            {submitting ? 'Submitting...' : 'Request Callback / Enquiry'}
          </button>
        </form>
      </div>
    </div>
  );
};
