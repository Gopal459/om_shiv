'use client';

import React, { useState } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { submitProjectLead } from '@/lib/api';

export const ProjectEnquiryForm: React.FC<{ projectId: number; projectName: string }> = ({
  projectId,
  projectName,
}) => {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = mobile.replace(/\D/g, '').slice(0, 10);
    if (!/^[0-9]{10}$/.test(digits)) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    setSubmitting(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await submitProjectLead({
        project_id: projectId,
        contact_name: name.trim(),
        contact_mobile: digits,
        contact_email: email.trim() || undefined,
      });
      setSuccessMsg(res.message);
      setName('');
      setMobile('');
      setEmail('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit project enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-md space-y-4">
      <div>
        <span className="inline-block px-3 py-1 rounded-full bg-[#F04B42]/10 text-[#F04B42] text-[11px] font-extrabold uppercase tracking-wider">
          Direct Builder Desk
        </span>
        <h2 className="mt-2 text-lg font-extrabold text-slate-900">
          Enquire for {projectName}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Get floor plans, price sheet, and free site visit directly from the builder team.
        </p>
      </div>

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#F04B42] text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your Full Name *"
          className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/20 focus:border-[#291BB0]"
        />
        <div className="flex items-stretch border border-slate-200 rounded-xl overflow-hidden">
          <span className="px-3 bg-slate-50 border-r border-slate-200 text-xs font-bold text-slate-700 flex items-center">
            +91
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
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email Address (Optional)"
          className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/20 focus:border-[#291BB0]"
        />
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-extrabold shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {submitting ? 'Submitting...' : 'Request Brochure & Callback'}
        </button>
      </form>
    </div>
  );
};
