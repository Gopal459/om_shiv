'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import { API_BASE, parseApiError } from '@/lib/api';
import { useAuth, type WebsiteUser } from '@/context/AuthContext';
import { ConsentCheckboxes } from '@/components/ConsentCheckboxes';

interface AuthCardProps {
  initialMode?: 'login' | 'signup';
  redirectTo?: string;
}

export const AuthCard: React.FC<AuthCardProps> = ({
  initialMode = 'login',
  redirectTo = '/dashboard',
}) => {
  const router = useRouter();
  const { loginSuccess } = useAuth();

  const [mode] = useState<'login' | 'signup'>(initialMode);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [userRole, setUserRole] = useState<'BUYER' | 'TENANT' | 'OWNER' | 'AGENT' | 'BUILDER'>('BUYER');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<'google' | 'facebook' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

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
    const digits = mobile.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }
    if (mode === 'signup' && !termsAccepted) {
      setError('Please agree to the Terms of Use and Privacy Policy to continue.');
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
          mode,
          full_name: fullName.trim() || undefined,
          user_role: mode === 'signup' ? userRole : undefined,
          terms_accepted: mode === 'signup' ? termsAccepted : true,
          marketing_consent: marketingConsent,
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
      const res = await fetch(`${API_BASE}/v1/public/auth/whatsapp-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: mobile.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, ''),
          otp: otp.trim(),
          full_name: fullName.trim() || undefined,
          email: email.trim() || undefined,
          user_role: mode === 'signup' ? userRole : undefined,
          terms_accepted: mode === 'signup' ? termsAccepted : true,
          marketing_consent: marketingConsent,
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

  const handleSocialLogin = async (provider: 'google' | 'facebook') => {
    setError(null);
    setSocialLoading(provider);
    try {
      const redirectUri = `${window.location.origin}/auth/callback`;
      const res = await fetch(
        `${API_BASE}/v1/public/auth/oauth/${provider}/start?redirect_uri=${encodeURIComponent(redirectUri)}`
      );
      if (!res.ok) throw new Error(await parseApiError(res, 'Could not start social login.'));
      const data = await res.json();
      if (!data.configured || !data.auth_url) {
        throw new Error(
          data.detail ||
            `${provider === 'google' ? 'Google' : 'Facebook'} OAuth is not configured yet.`
        );
      }
      sessionStorage.setItem('propira_oauth_provider', provider);
      sessionStorage.setItem('propira_oauth_next', redirectTo);
      window.location.href = data.auth_url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to connect right now.');
      setSocialLoading(null);
    }
  };

  return (
    <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden w-full max-w-md animate-fade-up">
      {/* Top Royal Indigo Header */}
      <div className="relative bg-gradient-to-br from-[#1E1E1E] via-[#2D2D2D] to-[#4A4A4A] text-white px-6 py-6">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold">
          <MessageCircle className="w-3.5 h-3.5 text-[#E11D2E]" />
          Instant WhatsApp OTP {mode === 'login' ? 'Login' : 'Registration'}
        </div>
        <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight">
          {mode === 'login' ? 'Welcome Back!' : 'Create Your Account'}
        </h1>
        <p className="mt-1 text-xs text-indigo-100/90">
          Manage saved properties, post free listings &amp; track alerts on Propira.com
        </p>

        {/* Dedicated Page Switch Links */}
        <div className="mt-5 grid grid-cols-2 p-1 rounded-xl bg-white/10 backdrop-blur-sm">
          <Link
            href="/login"
            className={`py-2 rounded-lg text-xs font-extrabold text-center transition-all ${
              mode === 'login'
                ? 'bg-white text-[#CE0000] shadow-sm'
                : 'text-indigo-100 hover:text-white'
            }`}
          >
            Login
          </Link>
          <Link
            href="/register"
            className={`py-2 rounded-lg text-xs font-extrabold text-center transition-all ${
              mode === 'signup'
                ? 'bg-white text-[#CE0000] shadow-sm'
                : 'text-indigo-100 hover:text-white'
            }`}
          >
            Register
          </Link>
        </div>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5">
        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-[#E11D2E]">
            {error}
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleSendWhatsAppOtp} className="space-y-3.5">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    I am a <span className="text-[#E11D2E]">*</span>
                  </label>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        { id: 'BUYER', label: 'Buyer' },
                        { id: 'TENANT', label: 'Tenant' },
                        { id: 'OWNER', label: 'Owner' },
                        { id: 'AGENT', label: 'Agent' },
                        { id: 'BUILDER', label: 'Builder' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setUserRole(r.id)}
                        className={`py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          userRole === r.id
                            ? 'border-[#CE0000] bg-[#CE0000] text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name *"
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CE0000]/25 focus:border-[#CE0000]"
                  />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address (Optional)"
                  className="w-full px-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CE0000]/25 focus:border-[#CE0000]"
                />
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Mobile Number (WhatsApp OTP)
              </label>
              <div className="flex items-stretch rounded-xl border border-slate-200 overflow-hidden focus-within:ring-2 focus-within:ring-[#CE0000]/25 focus-within:border-[#CE0000]">
                <span className="px-3.5 bg-[#F7F7F8] border-r border-slate-200 text-xs font-extrabold text-slate-700 flex items-center gap-1">
                  +91
                </span>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="Enter 10-digit WhatsApp number"
                  className="w-full px-3.5 py-2.5 text-sm focus:outline-none"
                />
                <Smartphone className="w-4 h-4 text-slate-400 self-center mr-3 shrink-0" />
              </div>
            </div>

            {mode === 'signup' && (
              <ConsentCheckboxes
                termsAccepted={termsAccepted}
                onTermsChange={setTermsAccepted}
                marketingConsent={marketingConsent}
                onMarketingChange={setMarketingConsent}
                compact
              />
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#E11D2E] hover:bg-[#B80000] text-white text-sm font-extrabold shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
              {loading ? 'Sending OTP...' : 'Send OTP on WhatsApp'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4 animate-fade-up">
            <div className="p-3.5 rounded-xl bg-[#F7F7F8] border border-[#CE0000]/20 text-xs text-slate-800 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-[#CE0000]">
                <CheckCircle2 className="w-4 h-4 text-[#E11D2E]" />
                OTP Sent on WhatsApp (+91 {mobile})
              </div>
              {devOtpHint && (
                <div className="text-[11px] font-semibold text-slate-600">
                  Demo / Local Test OTP:{' '}
                  <span className="font-extrabold tracking-widest text-[#CE0000] bg-white px-2 py-0.5 rounded border border-[#CE0000]/20">
                    {devOtpHint}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Enter 6-Digit WhatsApp OTP
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="• • • • • •"
                className="w-full px-4 py-3 text-center text-lg font-extrabold tracking-[0.4em] border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#CE0000]/30 focus:border-[#CE0000]"
              />
            </div>

            {mode === 'signup' && (
              <ConsentCheckboxes
                termsAccepted={termsAccepted}
                onTermsChange={setTermsAccepted}
                marketingConsent={marketingConsent}
                onMarketingChange={setMarketingConsent}
                compact
              />
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-sm font-extrabold shadow-md transition-all disabled:opacity-60 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              {loading ? 'Verifying...' : 'Verify & Open Dashboard'}
            </button>

            <div className="flex items-center justify-between text-xs font-semibold">
              <button
                type="button"
                onClick={() => setStep('phone')}
                className="text-slate-500 hover:text-[#CE0000] cursor-pointer"
              >
                Change Number
              </button>
              <button
                type="button"
                disabled={resendIn > 0}
                onClick={(e) => handleSendWhatsAppOtp(e as unknown as React.FormEvent)}
                className="text-[#E11D2E] disabled:text-slate-400 cursor-pointer"
              >
                {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend WhatsApp OTP'}
              </button>
            </div>
          </form>
        )}

        {/* Divider */}
        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-slate-200" />
          <span className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Or continue with
          </span>
          <div className="flex-1 border-t border-slate-200" />
        </div>

        {/* Google & Facebook Social Buttons (Logo-harmonized) */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={socialLoading !== null}
            onClick={() => handleSocialLogin('google')}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[#CE0000]/20 bg-[#F7F7F8] hover:bg-white hover:border-[#CE0000] hover:-translate-y-0.5 shadow-sm transition-all text-xs font-bold text-[#1E1E1E] cursor-pointer"
          >
            {socialLoading === 'google' ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#CE0000]" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.5 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
              </svg>
            )}
            Google
          </button>

          <button
            type="button"
            disabled={socialLoading !== null}
            onClick={() => handleSocialLogin('facebook')}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-[#CE0000]/20 bg-[#F7F7F8] hover:bg-[#CE0000] hover:text-white hover:border-[#CE0000] hover:-translate-y-0.5 shadow-sm transition-all text-xs font-bold text-[#1E1E1E] cursor-pointer group"
          >
            {socialLoading === 'facebook' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4 fill-[#CE0000] group-hover:fill-white transition-colors" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.99 3.66 9.12 8.44 9.88v-6.99H7.9v-2.89h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.87h2.78l-.44 2.89h-2.34v6.99C18.34 21.12 22 16.99 22 12z" />
              </svg>
            )}
            Facebook
          </button>
        </div>

        <p className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#CE0000]" />
          100% Secure &amp; Verified Propira Member Access
        </p>
      </div>
    </div>
  );
};
