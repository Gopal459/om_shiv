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
    <div className="space-y-2 pt-0.5">
      <label className={`flex items-start gap-2 ${textSize} text-slate-600 cursor-pointer select-none`}>
        <input
          type="checkbox"
          required
          checked={termsAccepted}
          onChange={(e) => onTermsChange(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#CE0000] focus:ring-[#CE0000] shrink-0"
        />
        <span>
          I agree to the{' '}
          <Link
            href="/terms-of-use"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-semibold text-slate-800 hover:text-[#CE0000] underline underline-offset-2"
          >
            Terms of Use
          </Link>{' '}
          and{' '}
          <Link
            href="/privacy-policy"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="font-semibold text-slate-800 hover:text-[#CE0000] underline underline-offset-2"
          >
            Privacy Policy
          </Link>{' '}
          <span className="text-[#E11D2E]">*</span>
        </span>
      </label>

      <label className={`flex items-start gap-2 ${textSize} text-slate-600 cursor-pointer select-none`}>
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={(e) => onMarketingChange(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#CE0000] focus:ring-[#CE0000] shrink-0"
        />
        <span>
          Send me property updates and offers{' '}
          <span className="text-slate-400">(Optional)</span>
        </span>
      </label>
    </div>
  );
};

export default ConsentCheckboxes;
