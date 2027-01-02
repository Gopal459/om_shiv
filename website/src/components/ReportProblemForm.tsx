'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Send } from 'lucide-react';
import { submitWebsiteInquiry } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

const SUBJECT_OPTIONS = [
  'Incorrect Property Information',
  'Property Already Sold / Rented',
  'Fake / Spam Listing',
  'Pricing Mismatch',
  'Website Technical Issue',
  'Agent / Advisor Feedback',
  'Other',
];

export const ReportProblemForm: React.FC = () => {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const hasAutoPrefilledRef = useRef(false);

  useEffect(() => {
    if (!user || hasAutoPrefilledRef.current) return;
    hasAutoPrefilledRef.current = true;
    if (user.name && !user.name.startsWith('Propira User')) {
      setName((prev) => prev || user.name);
    }
    if (user.mobile) {
      setPhone((prev) => prev || user.mobile!.replace(/\D/g, '').slice(-10));
    }
    if (user.email) {
      setEmail((prev) => prev || user.email!);
    }
  }, [user]);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject) {
      setErrorMsg('Please select a subject.');
      return;
    }
    setSubmitting(true);
    setSuccessMsg(null);
    setErrorMsg(null);

    try {
      await submitWebsiteInquiry({
        inquiry_type: 'PROBLEM_REPORT',
        full_name: name.trim(),
        mobile: phone.trim(),
        email: email.trim() || undefined,
        details: {
          subject,
          message: message.trim(),
        },
      });
      setSuccessMsg(
        'Thank you! Your problem report has been logged. Our Propira quality team will review it shortly.'
      );
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-fade-up bg-white rounded-2xl border border-slate-200/90 shadow-xl p-6 sm:p-8 max-w-xl mx-auto">
      <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
        <div className="w-10 h-10 rounded-xl bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">Send your problem</h2>
          <p className="text-xs text-slate-500">
            Report inaccurate listings, pricing issues, or technical bugs directly to our team.
          </p>
        </div>
      </div>

      {successMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-6 py-6 px-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center space-y-4 animate-fade-up"
        >
          <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg font-extrabold text-slate-900">Thank You!</h3>
            <p className="text-xs sm:text-sm font-semibold text-emerald-900">{successMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSuccessMsg(null);
              setErrorMsg(null);
            }}
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors cursor-pointer"
          >
            Report Another Problem
          </button>
        </div>
      ) : (
      <>
      {errorMsg && (
        <div className="mt-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-[#D7191F] text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter Name"
            className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Email-Id</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter Email Id"
            className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Phone Number *</label>
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Enter Phone Number"
            className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Subject *</label>
          <select
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]"
          >
            <option value="">Select subject</option>
            {SUBJECT_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Message *</label>
          <textarea
            rows={4}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Enter Message"
            className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F] resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold shadow-md hover:shadow-lg transition-all disabled:opacity-60 cursor-pointer"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {submitting ? 'Submitting...' : 'Submit'}
        </button>
      </form>
      </>
      )}
    </div>
  );
};
