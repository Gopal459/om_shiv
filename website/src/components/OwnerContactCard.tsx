'use client';

import React, { useState } from 'react';
import { Lock, MessageCircle, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/contactConfig';

interface OwnerContactCardProps {
  ownerDisplayTitle: string;
  contactButtonLabel: string;
  verified: boolean;
  hideOwnerPhone?: boolean;
  ownerPhone?: string | null;
  ownerPhoneMasked?: string | null;
  ownerPhoneVisibility?: 'FREE' | 'PAID' | 'HIDDEN';
  showBrochureButton: boolean;
  propertyTitle: string;
  propertyCode: string;
}

export const OwnerContactCard: React.FC<OwnerContactCardProps> = ({
  ownerDisplayTitle,
  contactButtonLabel,
  verified,
  hideOwnerPhone,
  ownerPhone,
  ownerPhoneMasked,
  ownerPhoneVisibility = 'HIDDEN',
  showBrochureButton,
  propertyTitle,
  propertyCode,
}) => {
  const [revealed, setRevealed] = useState(false);

  const effectiveMode = hideOwnerPhone ? 'HIDDEN' : ownerPhoneVisibility;
  const telHref = ownerPhone ? `tel:${ownerPhone.replace(/\s+/g, '')}` : null;

  return (
    <div className="mt-5 p-4 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-11 h-11 rounded-full bg-[#D7191F]/10 text-[#D7191F] flex items-center justify-center shrink-0">
          <UserRound className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-extrabold text-slate-900">{ownerDisplayTitle}</span>
            {verified && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                <ShieldCheck className="w-3 h-3" />
                Verified
              </span>
            )}
          </div>
          {effectiveMode === 'FREE' && ownerPhone ? (
            revealed ? (
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                <a
                  href={telHref || '#'}
                  className="inline-flex items-center gap-1.5 text-sm font-extrabold text-emerald-700 hover:underline"
                >
                  <Phone className="w-3.5 h-3.5" />
                  {ownerPhone}
                </a>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Free Direct Call
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Direct owner number available free — click to view &amp; call
              </p>
            )
          ) : effectiveMode === 'PAID' ? (
            <p className="text-xs text-amber-700 mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3 h-3 shrink-0" />
              <span>
                {ownerPhoneMasked ? `${ownerPhoneMasked} • ` : ''}
                Paid unlock or enquire via Propira
              </span>
            </p>
          ) : (
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {hideOwnerPhone
                ? 'Phone number protected — connect directly via Propira'
                : 'Available for site visit & direct price discussion via Propira'}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center flex-wrap gap-2 shrink-0">
        {effectiveMode === 'FREE' && ownerPhone ? (
          revealed ? (
            <a
              href={telHref || '#'}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              Call {ownerPhone}
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-sm transition-colors cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              View Phone Number (Free)
            </button>
          )
        ) : effectiveMode === 'PAID' ? (
          <a
            href="#inquiry-form?request=unlock_number"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold shadow-sm transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            Unlock Number (Paid)
          </a>
        ) : (
          <a
            href="#inquiry-form?request=contact"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D7191F] hover:bg-[#B51419] text-white text-xs font-extrabold shadow-sm transition-colors"
          >
            <Phone className="w-3.5 h-3.5" />
            {contactButtonLabel}
          </a>
        )}

        {showBrochureButton && (
          <a
            href="#inquiry-form?request=brochure"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-xs transition-colors"
          >
            Request Floor Plan / Brochure
          </a>
        )}

        <a
          href={buildWhatsAppUrl(
            `Hi, I am interested in ${propertyTitle} (${propertyCode}) on Propira.`
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#128C4A] hover:bg-[#0E703B] text-white text-xs font-extrabold shadow-sm transition-colors"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          WhatsApp
        </a>
      </div>
    </div>
  );
};
