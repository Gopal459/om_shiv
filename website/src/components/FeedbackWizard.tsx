'use client';

import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Frown,
  Loader2,
  Mail,
  MapPin,
  Meh,
  Pencil,
  Smartphone,
  Smile,
} from 'lucide-react';
import { submitWebsiteInquiry } from '@/lib/api';

type RatingOption = 'Awesome' | 'Good' | 'Needs Improvement';

const RATINGS: {
  value: RatingOption;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}[] = [
  { value: 'Awesome', icon: Smile, accent: 'text-emerald-500' },
  { value: 'Good', icon: Meh, accent: 'text-amber-500' },
  { value: 'Needs Improvement', icon: Frown, accent: 'text-[#F04B42]' },
];

export const FeedbackWizard: React.FC = () => {
  const [rating, setRating] = useState<RatingOption | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectRating = (val: RatingOption) => {
    setRating(val);
    setStep(2);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await submitWebsiteInquiry({
        inquiry_type: 'FEEDBACK',
        full_name: email.trim() ? email.split('@')[0] : 'Website Visitor',
        mobile: mobile.trim() || '9999999999',
        email: email.trim() || undefined,
        details: {
          rating: rating || 'Good',
          message: message.trim(),
        },
      });
      setStep(3);
      setMobile('');
      setEmail('');
      setMessage('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit feedback right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-fade-up max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200/90 shadow-xl overflow-hidden">
      {/* Header Bar */}
      <div className="bg-[#150D5E] text-white px-6 py-3.5 flex items-center justify-between">
        <span className="text-base font-extrabold tracking-wide">Feedback</span>
        {step === 2 && (
          <button
            type="button"
            onClick={() => setStep(1)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Change ({rating})
          </button>
        )}
      </div>

      {/* Step 1: Experience Rating */}
      {step === 1 && (
        <div className="p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-6 flex flex-col items-center text-center space-y-4">
            <div className="w-20 h-20 rounded-full bg-amber-50 border border-amber-200/70 flex items-center justify-center animate-float-slow">
              <MapPin className="w-9 h-9 text-[#F04B42]" />
            </div>
            <p className="text-sm sm:text-base text-slate-700 leading-snug">
              Hey, how was your <strong className="text-slate-900">experience on AlwarMap.com?</strong>
            </p>
          </div>

          <div className="md:col-span-6 space-y-3">
            {RATINGS.map((r) => {
              const Icon = r.icon;
              const isSelected = rating === r.value;
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => handleSelectRating(r.value)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border transition-all duration-200 cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${
                    isSelected
                      ? 'bg-[#291BB0]/5 border-[#291BB0] text-[#291BB0]'
                      : 'bg-[#F5F6FB] border-slate-200/70 text-slate-700 hover:border-[#291BB0]/40'
                  }`}
                >
                  <span className="flex items-center gap-3 text-sm font-bold">
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        isSelected ? 'border-[#291BB0]' : 'border-slate-400'
                      }`}
                    >
                      {isSelected && <span className="w-2 h-2 rounded-full bg-[#291BB0]" />}
                    </span>
                    {r.value}
                  </span>
                  <Icon className={`w-5 h-5 ${r.accent}`} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 2: Details Form */}
      {step === 2 && (
        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-4 animate-fade-up">
          <div className="flex flex-col items-center text-center space-y-2 pb-2">
            <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200/70 flex items-center justify-center">
              <MapPin className="w-7 h-7 text-[#F04B42]" />
            </div>
            <p className="text-base text-slate-800">
              <strong>Thank you</strong> for your <strong>feedback!</strong>
            </p>
          </div>

          <div className="relative">
            <input
              type="tel"
              required
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="Mobile *"
              className="w-full px-4 py-3 pr-10 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0]"
            />
            <Smartphone className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5 pointer-events-none" />
          </div>

          <div className="relative">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="w-full px-4 py-3 pr-10 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0]"
            />
            <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5 pointer-events-none" />
          </div>

          <div className="relative">
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your message..."
              className="w-full px-4 py-3 pr-10 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#291BB0]/25 focus:border-[#291BB0] resize-none"
            />
            <Pencil className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5 pointer-events-none" />
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-[#F04B42] bg-red-50 p-3 rounded-xl">{errorMsg}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#F04B42] hover:bg-[#D93B32] text-white text-sm font-extrabold shadow-md transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? 'Submitting...' : 'Submit'}
          </button>
        </form>
      )}

      {/* Step 3: Confirmation */}
      {step === 3 && (
        <div className="p-8 sm:p-10 text-center space-y-4 animate-fade-up">
          <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Feedback Submitted!</h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            We truly appreciate your <strong>{rating}</strong> rating. Your feedback helps us make
            AlwarMap.com better for everyone in Alwar.
          </p>
          <button
            type="button"
            onClick={() => {
              setRating(null);
              setStep(1);
            }}
            className="px-5 py-2.5 rounded-xl bg-[#291BB0] hover:bg-[#1E138B] text-white text-xs font-bold cursor-pointer"
          >
            Submit Another Feedback
          </button>
        </div>
      )}
    </div>
  );
};
