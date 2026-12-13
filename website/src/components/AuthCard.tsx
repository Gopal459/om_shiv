'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Loader2, MessageCircle } from 'lucide-react';
import { API_BASE, parseApiError } from '@/lib/api';
import { useAuth, type WebsiteUser } from '@/context/AuthContext';

interface AuthCardProps {
  initialMode?: 'login' | 'signup';
  redirectTo?: string;
}

export const AuthCard: React.FC<AuthCardProps> = ({
  redirectTo = '/dashboard',
}) => {
  const router = useRouter();
  const { loginSuccess } = useAuth();

  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = window.setTimeout(() => setResendIn((v) => v - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendIn]);

  const finishAuth = (user: WebsiteUser, token: string) => {
    loginSuccess(user, token);
    router.push(redirectTo);
  };

  const handleSendWhatsAppOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = mobile
      .replace(/\D/g, '')
      .replace(/^91(?=\d{10}$)/, '')
      .replace(/^0(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/public/auth/whatsapp-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: digits,
          mode: 'login',
          terms_accepted: true,
        }),
      });
      if (!res.ok) throw new Error(await parseApiError(res, 'Could not send WhatsApp OTP.'));
      const data = await res.json();
      setDevOtpHint(data.dev_otp || null);
      setStep('otp');
      setResendIn(30);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send WhatsApp OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const digits = mobile
        .replace(/\D/g, '')
        .replace(/^91(?=\d{10}$)/, '')
        .replace(/^0(?=\d{10}$)/, '');
      const res = await fetch(`${API_BASE}/v1/public/auth/whatsapp-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: digits,
          otp: otp.trim(),
          terms_accepted: true,
        }),
      });
      if (!res.ok) throw new Error(await parseApiError(res, 'Invalid OTP. Please try again.'));
      const data = await res.json();
      finishAuth(data.user, data.token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setSocialLoading(true);
    try {
      const redirectUri = `${window.location.origin}/auth/callback`;
      const res = await fetch(
        `${API_BASE}/v1/public/auth/oauth/google/start?redirect_uri=${encodeURIComponent(redirectUri)}`
      );
      if (!res.ok) throw new Error(await parseApiError(res, 'Could not start Google login.'));
      const data = await res.json();
      if (!data.configured || !data.auth_url) {
        throw new Error(data.detail || 'Google OAuth is not configured yet.');
      }
      sessionStorage.setItem('propira_oauth_provider', 'google');
      sessionStorage.setItem('propira_oauth_next', redirectTo);
      window.location.href = data.auth_url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to connect right now.');
      setSocialLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm w-full max-w-md p-6 space-y-4">
      {/* Logo */}
      <div className="flex justify-center">
        <img
          src="/images/logo1.webp"
          alt="Propira.com"
          className="h-9 w-auto object-contain"
        />
      </div>

      {/* Title */}
      <h1 className="text-2xl font-bold text-slate-900 text-center">
        Log in or sign up
      </h1>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-[#D7191F]">
          {error}
        </div>
      )}

      {step === 'phone' ? (
        <form onSubmit={handleSendWhatsAppOtp} className="space-y-3">
          <div className="h-12 flex items-stretch rounded-xl border border-slate-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-[#D7191F]/20 focus-within:border-[#D7191F]">
            <span className="px-3.5 bg-[#F7F7F8] border-r border-slate-200 text-sm font-semibold text-slate-700 flex items-center">
              +91
            </span>
            <input
              type="tel"
              required
              maxLength={10}
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="Enter 10-digit WhatsApp number"
              className="w-full px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <MessageCircle className="w-4 h-4" />
            )}
            <span>{loading ? 'Sending OTP...' : 'Get OTP on WhatsApp'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-3">
          <div className="p-3 rounded-xl bg-[#F7F7F8] border border-slate-200 text-xs text-slate-700 space-y-1">
            <div className="font-semibold flex items-center gap-1.5 text-[#128C4A]">
              <CheckCircle2 className="w-4 h-4" />
              OTP sent on WhatsApp (+91 {mobile})
            </div>
            {devOtpHint && (
              <div className="text-xs text-slate-600">
                Test OTP:{' '}
                <span className="font-bold tracking-widest text-[#D7191F]">
                  {devOtpHint}
                </span>
              </div>
            )}
          </div>

          <input
            type="text"
            required
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            placeholder="Enter 6-digit OTP"
            className="w-full h-12 px-4 text-center text-base font-bold tracking-[0.3em] border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D7191F]/20 focus:border-[#D7191F]"
          />

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRight className="w-4 h-4" />
            )}
            <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
          </button>

          <div className="flex items-center justify-between text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStep('phone')}
              className="text-slate-600 hover:text-[#D7191F] cursor-pointer"
            >
              Change Number
            </button>
            <button
              type="button"
              disabled={resendIn > 0}
              onClick={(e) => handleSendWhatsAppOtp(e as unknown as React.FormEvent)}
              className="text-[#D7191F] disabled:text-slate-400 cursor-pointer"
            >
              {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend OTP'}
            </button>
          </div>
        </form>
      )}

      {/* Divider */}
      <div className="relative flex items-center">
        <div className="flex-1 border-t border-slate-200" />
        <span className="px-3 text-xs font-semibold text-slate-500">or</span>
        <div className="flex-1 border-t border-slate-200" />
      </div>

      {/* Continue with Google */}
      <button
        type="button"
        disabled={socialLoading}
        onClick={handleGoogleLogin}
        className="w-full h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center gap-2.5 text-[15px] font-semibold text-slate-800 transition-colors cursor-pointer disabled:opacity-60"
      >
        {socialLoading ? (
          <Loader2 className="w-4 h-4 animate-spin text-[#D7191F]" />
        ) : (
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.5 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
            />
          </svg>
        )}
        <span>Continue with Google</span>
      </button>

      {/* Terms Line */}
      <p className="text-xs text-slate-500 text-center leading-relaxed">
        By continuing, you agree to Propira&apos;s{' '}
        <Link href="/terms-of-use" className="text-[#D7191F] font-semibold hover:underline">
          Terms of Use
        </Link>{' '}
        and{' '}
        <Link href="/privacy-policy" className="text-[#D7191F] font-semibold hover:underline">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
};
