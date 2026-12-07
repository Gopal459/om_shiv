'use client';

import React, { useEffect, useState } from 'react';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { getCookieConsent, saveCookieConsent } from '@/lib/cookieConsent';

export const CookieConsentBanner: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [ads, setAds] = useState(false);

  useEffect(() => {
    const existing = getCookieConsent();
    if (!existing || !existing.decided) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const handleAcceptAll = () => {
    saveCookieConsent({ analytics: true, ads: true });
    setVisible(false);
  };

  const handleRejectNonEssential = () => {
    saveCookieConsent({ analytics: false, ads: false });
    setVisible(false);
  };

  const handleSaveCustom = () => {
    saveCookieConsent({ analytics, ads });
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Cookie Preferences"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-lg z-50 bg-white border border-slate-200 rounded-2xl shadow-2xl p-5 space-y-4 animate-fade-up"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#291BB0]/10 text-[#291BB0] flex items-center justify-center shrink-0">
            <Cookie className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Cookie Preferences
            </h3>
            <p className="text-[11px] text-slate-500">
              Analytics &amp; Ads cookies stay off unless you choose to enable them.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRejectNonEssential}
          aria-label="Close and reject non-essential cookies"
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {showCustomize && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div>
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Essential Cookies
              </div>
              <div className="text-[11px] text-slate-500">
                Required for login, security &amp; core site features.
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
              Always On
            </span>
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-800">Analytics Cookies</div>
              <div className="text-[11px] text-slate-500">
                Helps us understand search trends &amp; improve AlwarMap.
              </div>
            </div>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#291BB0] focus:ring-[#291BB0]"
            />
          </label>

          <label className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-800">Advertising Cookies</div>
              <div className="text-[11px] text-slate-500">
                Used to show relevant property offers &amp; ads.
              </div>
            </div>
            <input
              type="checkbox"
              checked={ads}
              onChange={(e) => setAds(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#291BB0] focus:ring-[#291BB0]"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={() => setShowCustomize((v) => !v)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          {showCustomize ? 'Hide Options' : 'Customize'}
        </button>

        <button
          type="button"
          onClick={handleRejectNonEssential}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Reject All
        </button>

        {showCustomize ? (
          <button
            type="button"
            onClick={handleSaveCustom}
            className="px-4 py-2 rounded-xl bg-[#291BB0] hover:bg-[#1f138e] text-white text-xs font-extrabold shadow-sm cursor-pointer"
          >
            Save Preferences
          </button>
        ) : (
          <button
            type="button"
            onClick={handleAcceptAll}
            className="px-4 py-2 rounded-xl bg-[#291BB0] hover:bg-[#1f138e] text-white text-xs font-extrabold shadow-sm cursor-pointer"
          >
            Accept All
          </button>
        )}
      </div>
    </div>
  );
};

export default CookieConsentBanner;
