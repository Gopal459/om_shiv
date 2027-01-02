'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Building2, CheckCircle2, Loader2, Mail, MapPin, Phone, Send, User } from 'lucide-react';
import { submitWebsiteInquiry } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

export const FranchiseeRequestForm: React.FC = () => {
  const { user } = useAuth();
  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [city, setCity] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const hasAutoPrefilledRef = useRef(false);

  useEffect(() => {
    if (!user || hasAutoPrefilledRef.current) return;
    hasAutoPrefilledRef.current = true;
    if (user.name && !user.name.startsWith('Propira User')) {
      setOwnerName((prev) => prev || user.name);
    }
    if (user.mobile) {
      setMobile((prev) => prev || user.mobile!.replace(/\D/g, '').slice(-10));
    }
    if (user.email) {
      setEmail((prev) => prev || user.email!);
    }
  }, [user]);
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSuccessMsg(null);
    setErrorMsg(null);

    try {
      await submitWebsiteInquiry({
        inquiry_type: 'FRANCHISEE_REQUEST',
        full_name: ownerName.trim(),
        mobile: mobile.trim(),
        email: email.trim() || undefined,
        details: {
          company_name: companyName.trim(),
          owner_name: ownerName.trim(),
          city: city.trim(),
          experience_years: experienceYears.trim(),
          office_address: officeAddress.trim(),
        },
      });
      setSuccessMsg(
        'Franchisee application submitted! Our Propira partnership desk will contact you within 24 hours.'
      );
      setCompanyName('');
      setOwnerName('');
      setCity('');
      setExperienceYears('');
      setOfficeAddress('');
      setMobile('');
      setEmail('');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to submit request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-lg p-6 sm:p-8 w-full">
      <div className="border-b border-slate-100 pb-5 mb-6">
        <span className="inline-block px-3 py-1 rounded-full bg-[#D7191F]/10 text-[#D7191F] text-[11px] font-extrabold uppercase tracking-wider">
          Partner Application
        </span>
        <h2 className="mt-2.5 text-2xl font-extrabold text-slate-900">
          Apply for <span className="text-[#D7191F]">Propira.com</span> Franchisee
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Fill in your firm and contact details below. Fields marked with * are mandatory.
        </p>
      </div>

      {successMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="py-8 px-5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center space-y-4 animate-fade-up"
        >
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-600" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-xl font-extrabold text-slate-900">Thank You!</h3>
            <p className="text-xs sm:text-sm font-semibold text-emerald-900 max-w-md mx-auto">
              {successMsg}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSuccessMsg(null);
              setErrorMsg(null);
            }}
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors cursor-pointer"
          >
            Submit Another Application
          </button>
        </div>
      ) : (
      <>
      {errorMsg && (
        <div className="mb-5 p-4 rounded-2xl bg-red-50 border border-red-200 text-[#D7191F] text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Company / Firm Name <span className="text-[#D7191F]">*</span>
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Sharma Realtors Pvt. Ltd."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F7F7F8]/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F] transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Owner / Director Name <span className="text-[#D7191F]">*</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Rajesh Sharma"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F7F7F8]/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F] transition-all"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Target City / Zone <span className="text-[#D7191F]">*</span>
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Alwar, Bhiwadi, Neemrana"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F7F7F8]/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F] transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Real Estate Experience <span className="text-[#D7191F]">*</span>
            </label>
            <div className="flex items-stretch rounded-xl border border-slate-200 bg-[#F7F7F8]/70 overflow-hidden focus-within:bg-white focus-within:ring-2 focus-within:ring-[#D7191F]/20 focus-within:border-[#D7191F] transition-all">
              <input
                type="number"
                min={0}
                required
                value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)}
                placeholder="e.g. 5"
                className="w-full px-4 py-2.5 text-sm bg-transparent focus:outline-none"
              />
              <span className="px-4 bg-[#D7191F] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                Years
              </span>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            Office Address <span className="text-[#D7191F]">*</span>
          </label>
          <textarea
            rows={3}
            required
            value={officeAddress}
            onChange={(e) => setOfficeAddress(e.target.value)}
            placeholder="Full office address with landmark & pincode..."
            className="w-full px-4 py-2.5 text-sm bg-[#F7F7F8]/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F] resize-none transition-all"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Mobile Number <span className="text-[#D7191F]">*</span>
            </label>
            <div className="flex items-stretch rounded-xl border border-slate-200 bg-[#F7F7F8]/70 overflow-hidden focus-within:bg-white focus-within:ring-2 focus-within:ring-[#D7191F]/20 focus-within:border-[#D7191F] transition-all">
              <span className="px-3.5 bg-slate-100 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 shrink-0">
                <Phone className="w-3.5 h-3.5 text-[#D7191F]" />
                +91
              </span>
              <input
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="98765 43210"
                className="w-full px-3.5 py-2.5 text-sm bg-transparent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Business Email <span className="text-[#D7191F]">*</span>
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contact@yourfirm.com"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#F7F7F8]/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F] transition-all"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-3 sm:py-3.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs sm:text-sm font-extrabold shadow-md hover:shadow-lg transition-all disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <Send className="w-4 h-4 shrink-0" />
          )}
          <span>{submitting ? 'Submitting Application...' : 'Submit Franchisee Application'}</span>
        </button>
      </form>
      </>
      )}
    </div>
  );
};
