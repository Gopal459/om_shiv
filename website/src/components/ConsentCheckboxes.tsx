'use client';

import React from 'react';
import Link from 'next/link';

interface ConsentCheckboxesProps {
  termsAccepted: boolean;
  onTermsChange: (checked: boolean) => void;
  marketingConsent: boolean;
  onMarketingChange: (checked: boolean) => void;
  compact?: boolean;
}

/**
 * Dual unchecked-by-default consent checkboxes for Enquiry and Signup forms:
 * 1. Mandatory Terms of Use & Privacy Policy acceptance
 * 2. Optional marketing updates & offers consent
 */
export const ConsentCheckboxes: React.FC<ConsentCheckboxesProps> = ({
  termsAccepted,
  onTermsChange,
  marketingConsent,
  onMarketingChange,
  compact = false,
}) => {
  const textSize = compact ? 'text-[11px]' : 'text-xs';

  return (
    <div className="space-y-1.5 pt-0.5">
      <label className={`flex items-start gap-2.5 min-h-[36px] py-1 ${textSize} text-slate-600 cursor-pointer select-none`}>
        <input
          type="checkbox"
          checked={termsAccepted}
          onChange={(e) => onTermsChange(e.target.checked)}
          className="mt-0.5 h-5 w-5 rounded border-slate-300 text-[#D7191F] focus:ring-[#D7191F] shrink-0 cursor-pointer"
        />
        <span className="leading-snug">
          I agree to the{' '}
          <Link
            href="/terms-of-use"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-semibold text-slate-800 hover:text-[#D7191F] underline underline-offset-2"
          >
            Terms of Use
          </Link>{' '}
          and{' '}
          <Link
            href="/privacy-policy"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-semibold text-slate-800 hover:text-[#D7191F] underline underline-offset-2"
          >
            Privacy Policy
          </Link>{' '}
          <span className="text-[#D7191F]">*</span>
        </span>
      </label>

      <label className={`flex items-start gap-2.5 min-h-[36px] py-1 ${textSize} text-slate-600 cursor-pointer select-none`}>
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={(e) => onMarketingChange(e.target.checked)}
          className="mt-0.5 h-5 w-5 rounded border-slate-300 text-[#D7191F] focus:ring-[#D7191F] shrink-0 cursor-pointer"
        />
        <span className="leading-snug">
          Send me property updates and offers{' '}
          <span className="text-slate-400">(Optional)</span>
        </span>
      </label>
    </div>
  );
};

export default ConsentCheckboxes;
