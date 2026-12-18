'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Frown,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  Meh,
  Pencil,
  Smartphone,
  Smile,
} from 'lucide-react';
import { submitFeedback, verifyFeedbackOtp } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

type RatingOption = 'Awesome' | 'Good' | 'Needs Improvement';

const RATINGS: {
  value: RatingOption;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}[] = [
  { value: 'Awesome', icon: Smile, accent: 'text-emerald-500' },
  { value: 'Good', icon: Meh, accent: 'text-amber-500' },
  { value: 'Needs Improvement', icon: Frown, accent: 'text-[#D7191F]' },
];

export const FeedbackWizard: React.FC = () => {
  const { user, token } = useAuth();
  const loggedInMobile = (user?.mobile || '').replace(/\D/g, '').slice(-10);
  const isLoggedIn = Boolean(user && token && /^[0-9]{10}$/.test(loggedInMobile));
  const [rating, setRating] = useState<RatingOption | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (!user) return;
    if (!mobile && user.mobile) {
      setMobile(user.mobile.replace(/\D/g, '').slice(-10));
    }
    if (!email && user.email) {
      setEmail(user.email);
    }
  }, [user, mobile, email]);
  const [message, setMessage] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [thankYouMessage, setThankYouMessage] = useState(
    'Thank you for sharing your feedback with us.'
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMsg) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [errorMsg]);

  const handleSelectRating = (val: RatingOption) => {
    setRating(val);
    setStep(2);
    setErrorMsg(null);
  };

  const handleSubmitDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMobile = (isLoggedIn ? loggedInMobile : mobile).replace(/\D/g, '');
    if (!isLoggedIn) {
      if (!/^[6-9][0-9]{9}$/.test(cleanMobile)) {
        setErrorMsg('Please enter a valid 10-digit Indian mobile number.');
        return;
      }
      if (!email.trim()) {
        setErrorMsg('Email is required.');
        return;
      }
    }
    if (!message.trim()) {
      setErrorMsg('Please enter your feedback message.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await submitFeedback(
        {
          rating: rating || 'Good',
          email: email.trim() || undefined,
          mobile: cleanMobile || undefined,
          message: message.trim(),
        },
        isLoggedIn ? token : null
      );
      setMobile(res.mobile || cleanMobile);
      if (res.verified || res.status === 'verified') {
        if (res.message) setThankYouMessage(res.message);
        setDevOtpHint(null);
        setOtp('');
        setStep(4);
      } else {
        setDevOtpHint(res.dev_otp || null);
        setOtp('');
        setStep(3);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit feedback right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = otp.replace(/\D/g, '');
    if (!/^[0-9]{3}$/.test(cleanOtp)) {
      setErrorMsg('Please enter the exact 3-digit OTP.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await verifyFeedbackOtp({
        mobile,
        otp: cleanOtp,
      });
      if (res.message) setThankYouMessage(res.message);
      setStep(4);
      setOtp('');
      setDevOtpHint(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid OTP');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-fade-up max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200/90 shadow-xl overflow-hidden">
      {/* Header Bar */}
      <div className="bg-[#1E1E1E] text-white px-6 py-3.5 flex items-center justify-between">
        <span className="text-base font-extrabold tracking-wide">Feedback</span>
        {step === 2 && (
          <button
            type="button"
            onClick={() => setStep(1)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Change ({rating})
          </button>
        )}
        {step === 3 && (
          <button
            type="button"
            onClick={() => {
              setStep(2);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Edit Details
          </button>
        )}
      </div>

      {/* Step 1: Experience Rating */}
      {step === 1 && (
        <div className="p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-6 flex flex-col items-center text-center space-y-4">
            <div className="w-20 h-20 rounded-full bg-amber-50 border border-amber-200/70 flex items-center justify-center animate-float-slow">
              <MapPin className="w-9 h-9 text-[#D7191F]" />
            </div>
            <p className="text-sm sm:text-base text-slate-700 leading-snug">
              Hey, how was your <strong className="text-slate-900">experience on Propira.com?</strong>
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
                      ? 'bg-[#D7191F]/5 border-[#D7191F] text-[#D7191F]'
                      : 'bg-[#F7F7F8] border-slate-200/70 text-slate-700 hover:border-[#D7191F]/40'
                  }`}
                >
                  <span className="flex items-center gap-3 text-sm font-bold">
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                        isSelected ? 'border-[#D7191F]' : 'border-slate-400'
                      }`}
                    >
                      {isSelected && <span className="w-2 h-2 rounded-full bg-[#D7191F]" />}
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

      {/* Step 2: Feedback Details (Send first, then thank; skip mobile/email/OTP when logged in) */}
      {step === 2 && (
        <form onSubmit={handleSubmitDetails} noValidate className="p-6 sm:p-8 space-y-4 animate-fade-up">
          <div className="flex flex-col items-center text-center space-y-2 pb-2">
            <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200/70 flex items-center justify-center">
              <MapPin className="w-7 h-7 text-[#D7191F]" />
            </div>
            <p className="text-base font-bold text-slate-900">
              Tell us more about your experience
            </p>
            <p className="text-xs text-slate-500">
              Selected rating: <strong className="text-slate-800">{rating}</strong>
              {isLoggedIn && (
                <>
                  {' · '}Signed in as{' '}
                  <strong className="text-slate-800">
                    {user?.name && !user.name.startsWith('Propira User')
                      ? user.name
                      : `+91 ${loggedInMobile}`}
                  </strong>
                </>
              )}
            </p>
          </div>

          {!isLoggedIn && (
            <>
              <div className="relative">
                <input
                  type="tel"
                  maxLength={10}
                  value={mobile}
                  onChange={(e) => {
                    setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="10-Digit Mobile Number *"
                  className="w-full px-4 py-3 pr-10 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]"
                />
                <Smartphone className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5 pointer-events-none" />
              </div>

              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Email *"
                  className="w-full px-4 py-3 pr-10 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]"
                />
                <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5 pointer-events-none" />
              </div>
            </>
          )}

          <div className="relative">
            <textarea
              rows={3}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Share what worked well or what we can improve... *"
              className="w-full px-4 py-3 pr-10 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F] resize-none"
            />
            <Pencil className="w-4 h-4 text-slate-400 absolute right-3.5 top-3.5 pointer-events-none" />
          </div>

          {errorMsg && (
            <div ref={errorRef} role="alert" className="text-xs font-medium text-[#D7191F] bg-red-50 p-3 rounded-xl">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold shadow-md transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting
              ? isLoggedIn
                ? 'Submitting Feedback...'
                : 'Sending OTP...'
              : isLoggedIn
                ? 'Submit Feedback'
                : 'Submit & Send OTP'}
          </button>
        </form>
      )}

      {/* Step 3: 3-Digit OTP Verification */}
      {step === 3 && (
        <form onSubmit={handleVerifyOtp} className="p-6 sm:p-8 space-y-4 animate-fade-up">
          <div className="text-center space-y-2 pb-1">
            <div className="w-14 h-14 rounded-full bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center mx-auto">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">Verify Mobile Number</h2>
            <p className="text-xs text-slate-600">
              Enter the 3-digit OTP sent to <strong>+91 {mobile}</strong> to publish your feedback.
            </p>
            {devOtpHint && (
              <p className="inline-block px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                Dev Mode OTP: {devOtpHint}
              </p>
            )}
          </div>

          <div className="max-w-xs mx-auto">
            <input
              type="text"
              inputMode="numeric"
              maxLength={3}
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 3))}
              placeholder="Enter 3-digit OTP"
              className="w-full px-4 py-3 text-center text-lg font-extrabold tracking-[0.4em] border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/25 focus:border-[#D7191F]"
            />
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-[#D7191F] bg-red-50 p-3 rounded-xl text-center">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-sm font-extrabold shadow-md transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? 'Verifying...' : 'Verify OTP & Submit Feedback'}
          </button>
        </form>
      )}

      {/* Step 4: Verified Thank You */}
      {step === 4 && (
        <div className="p-8 sm:p-10 text-center space-y-4 animate-fade-up">
          <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Thank you for your feedback!</h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            {thankYouMessage}
          </p>
          <button
            type="button"
            onClick={() => {
              setRating(null);
              setMobile('');
              setEmail('');
              setMessage('');
              setOtp('');
              setErrorMsg(null);
              setStep(1);
            }}
            className="px-5 py-2.5 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-bold cursor-pointer"
          >
            Submit Another Feedback
          </button>
        </div>
      )}
    </div>
  );
};
