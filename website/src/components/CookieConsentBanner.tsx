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
      className="fixed bottom-14 md:bottom-4 left-3 right-3 sm:left-6 sm:right-auto sm:max-w-xl z-50 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-lg px-3.5 py-2.5 animate-fade-up"
    >
      {showCustomize && (
        <div className="space-y-2 pb-3 mb-2.5 border-b border-slate-100">
          <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50">
            <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Essential Cookies (Always On)
            </span>
          </div>
          <label className="flex items-center justify-between px-2 py-1 text-xs cursor-pointer">
            <span className="font-semibold text-slate-700">Analytics Cookies</span>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#CE0000]"
            />
          </label>
          <label className="flex items-center justify-between px-2 py-1 text-xs cursor-pointer">
            <span className="font-semibold text-slate-700">Advertising Cookies</span>
            <input
              type="checkbox"
              checked={ads}
              onChange={(e) => setAds(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#CE0000]"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-700">
          <Cookie className="w-4 h-4 text-[#CE0000] shrink-0" />
          <span className="font-medium">We use essential cookies to keep Propira running smoothly.</span>
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
          >
            <SlidersHorizontal className="w-3 h-3" />
            Settings
          </button>
          {showCustomize ? (
            <button
              type="button"
              onClick={handleSaveCustom}
              className="px-3 py-1 rounded-lg bg-[#CE0000] hover:bg-[#A60000] text-white text-[11px] font-bold cursor-pointer"
            >
              Save
            </button>
          ) : (
            <button
              type="button"
              onClick={handleAcceptAll}
              className="px-3 py-1 rounded-lg bg-[#CE0000] hover:bg-[#A60000] text-white text-[11px] font-bold cursor-pointer"
            >
              Accept
            </button>
          )}
          <button
            type="button"
            onClick={handleRejectNonEssential}
            aria-label="Close cookie banner"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default CookieConsentBanner;
