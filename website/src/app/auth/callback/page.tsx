'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/context/AuthContext';
import { API_BASE, parseApiError } from '@/lib/api';

function extractProviderFromState(stateToken: string | null): 'google' | 'facebook' | null {
  if (!stateToken || !stateToken.includes('.')) return null;
  try {
    const b64 = stateToken.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded));
    if (parsed?.provider === 'google' || parsed?.provider === 'facebook') {
      return parsed.provider;
    }
  } catch {
    // ignore
  }
  return null;
}

function OAuthCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { loginSuccess } = useAuth();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Completing secure sign-in...');

  useEffect(() => {
    const errParam = searchParams.get('error') || searchParams.get('error_description');
    const code = searchParams.get('code');
    const state = searchParams.get('state');

    if (errParam) {
      setStatus('error');
      setMessage(`Login cancelled or failed: ${errParam}`);
      return;
    }

    if (!code || !state) {
      setStatus('error');
      setMessage('Missing OAuth authorization code or state.');
      return;
    }

    const storedProvider = sessionStorage.getItem('propira_oauth_provider') as 'google' | 'facebook' | null;
    const provider = extractProviderFromState(state) || storedProvider;
    const nextUrl = sessionStorage.getItem('propira_oauth_next') || '/dashboard';

    if (!provider) {
      setStatus('error');
      setMessage('Could not determine OAuth provider.');
      return;
    }

    const redirectUri = `${window.location.origin}/auth/callback`;

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/v1/public/auth/oauth/${provider}/exchange`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, state, redirect_uri: redirectUri }),
        });
        if (!res.ok) {
          throw new Error(await parseApiError(res, 'Could not complete social login.'));
        }
        const data = await res.json();
        sessionStorage.removeItem('propira_oauth_provider');
        sessionStorage.removeItem('propira_oauth_next');
        loginSuccess(data.user, data.token);
        setStatus('success');
        setMessage('Signed in successfully! Redirecting...');
        setTimeout(() => {
          router.push(nextUrl);
        }, 500);
      } catch (err: unknown) {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Authentication failed.');
      }
    })();
  }, [searchParams, loginSuccess, router]);

  return (
    <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-xl p-8 text-center space-y-4">
      {status === 'loading' && (
        <>
          <Loader2 className="w-10 h-10 animate-spin text-[#CE0000] mx-auto" />
          <h1 className="text-lg font-extrabold text-slate-900">Signing You In</h1>
          <p className="text-xs text-slate-500">{message}</p>
        </>
      )}

      {status === 'success' && (
        <>
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <h1 className="text-lg font-extrabold text-slate-900">Welcome to Propira!</h1>
          <p className="text-xs text-slate-500">{message}</p>
        </>
      )}

      {status === 'error' && (
        <>
          <AlertCircle className="w-10 h-10 text-[#CE0000] mx-auto" />
          <h1 className="text-lg font-extrabold text-slate-900">Sign-In Failed</h1>
          <p className="text-xs text-slate-600">{message}</p>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#CE0000] hover:bg-[#A60000] text-white text-xs font-bold transition-colors"
            >
              Back to Login
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <>
      <Navbar />
      <main className="flex-1 bg-[#F7F7F8] flex items-center justify-center px-4 py-16">
        <Suspense
          fallback={
            <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-xl p-8 text-center space-y-3">
              <Loader2 className="w-10 h-10 animate-spin text-[#CE0000] mx-auto" />
              <p className="text-xs text-slate-500">Preparing sign-in...</p>
            </div>
          }
        >
          <OAuthCallbackInner />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
