'use client';

import React, { useState } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { submitWebsiteInquiry } from '@/lib/api';

export const FranchiseeRequestForm: React.FC = () => {
  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [city, setCity] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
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
        'Franchisee application submitted! Our AlwarMap partnership desk will contact you within 24 hours.'
      );
      setCompanyName('');
      setOwnerName('');
      setCity('');
      setExperienceYears('');
      setOfficeAddress('');
      setMobile('');
      setEmail('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-fade-up delay-150 bg-white rounded-2xl border border-slate-200/90 shadow-xl p-6 sm:p-8 max-w-xl mx-auto">
      <div className="text-center mb-6">
        <span className="inline-block px-3 py-1 rounded-full bg-[#291BB0]/10 text-[#291BB0] text-[11px] font-extrabold uppercase tracking-wider">
          Partner Application
        </span>
        <h2 className="mt-2 text-xl font-extrabold text-slate-900">
          Apply for <span className="text-[#F04B42]">AlwarMap.com</span> Franchisee
        </h2>
      </div>

      {successMsg && (
        <div className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#F04B42] text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="text"
          required
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          placeholder="Company / Firm Name *"
          className="w-full px-4 py-3 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0]"
        />

        <input
          type="text"
          required
          value={ownerName}
          onChange={(e) => setOwnerName(e.target.value)}
          placeholder="Name of Owner / Director *"
          className="w-full px-4 py-3 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0]"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Enter City *"
            className="w-full px-4 py-3 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0]"
          />
          <div className="flex items-stretch rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-[#291BB0]/25 focus-within:border-[#291BB0]">
            <input
              type="number"
              min={0}
              required
              value={experienceYears}
              onChange={(e) => setExperienceYears(e.target.value)}
              placeholder="Experience *"
              className="w-full px-4 py-3 text-sm focus:outline-none"
            />
            <span className="px-4 bg-[#F04B42] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
              Years
            </span>
          </div>
        </div>

        <textarea
          rows={3}
          required
          value={officeAddress}
          onChange={(e) => setOfficeAddress(e.target.value)}
          placeholder="Office Address *"
          className="w-full px-4 py-3 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0] resize-none"
        />

        <div className="flex items-stretch rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-[#291BB0]/25 focus-within:border-[#291BB0]">
          <span className="px-4 bg-[#F5F6FB] border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-center shrink-0">
            +91
          </span>
          <input
            type="tel"
            required
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="Enter Mobile Number Here *"
            className="w-full px-4 py-3 text-sm focus:outline-none"
          />
        </div>

        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email *"
          className="w-full px-4 py-3 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0]"
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-extrabold shadow-md hover:shadow-lg transition-all disabled:opacity-60 cursor-pointer"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {submitting ? 'Submitting...' : 'Submit'}
        </button>
      </form>
    </div>
  );
};
