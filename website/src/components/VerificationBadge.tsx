'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, Info, ShieldCheck, X } from 'lucide-react';

interface VerificationBadgeProps {
  verifiedStatus?: number;
  documentSubmit?: number;
  documentApproveDate?: string | null;
  modifiedDate?: string | null;
  verificationDescription?: string | null;
}

function formatDateLabel(raw?: string | null): string | null {
  if (!raw) return null;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  verifiedStatus = 0,
  documentSubmit = 0,
  documentApproveDate,
  modifiedDate,
  verificationDescription,
}) => {
  const [open, setOpen] = useState(false);
  const isVerified = verifiedStatus === 1;
  const docsChecked = isVerified || documentSubmit === 1;
  const verifiedDateText = isVerified
    ? formatDateLabel(documentApproveDate) || formatDateLabel(modifiedDate) || 'Verified by Propira Team'
    : 'Pending verification';

  return (
    <div className="relative inline-block mt-1 text-left">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
          isVerified
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
            : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
        }`}
      >
        {isVerified ? (
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Info className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{isVerified ? 'Verified by Propira.com' : 'Owner Declared'}</span>
      </button>

      {open && (
        <div className="absolute right-0 sm:right-0 left-0 sm:left-auto top-full mt-2 z-30 w-72 max-w-[90vw] bg-white rounded-2xl border border-slate-200 shadow-xl p-4 space-y-3 text-left">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                {isVerified ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Propira Verification Record</span>
                  </>
                ) : (
                  <>
                    <Info className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Owner Declared Listing</span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isVerified ? `Checked on ${verifiedDateText}` : 'Submitted by owner — full verification pending'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close verification details"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <ul className="space-y-1.5 text-[11px] border-t border-slate-100 pt-2.5">
            <li className="flex items-center justify-between gap-2">
              <span className="text-slate-600 font-medium">Owner ID &amp; Phone</span>
              <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isVerified ? 'Verified' : 'OTP Checked'}
              </span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span className="text-slate-600 font-medium">Site Visit</span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  isVerified ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {isVerified ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                  </>
                ) : (
                  <>
                    <Clock className="w-3.5 h-3.5" /> Pending
                  </>
                )}
              </span>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span className="text-slate-600 font-medium">Documents</span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  docsChecked ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {docsChecked ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> {isVerified ? 'Verified' : 'Submitted'}
                  </>
                ) : (
                  <>
                    <Clock className="w-3.5 h-3.5" /> Pending
                  </>
                )}
              </span>
            </li>
          </ul>

          {verificationDescription && (
            <p className="text-[11px] text-slate-600 bg-slate-50 rounded-xl p-2.5 border border-slate-100">
              {verificationDescription}
            </p>
          )}

          <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[10px]">
            <span className="text-slate-400">Title check done on confirmed deals</span>
            <Link
              href="/deal-verification"
              className="font-bold text-[#CE0000] hover:underline whitespace-nowrap"
            >
              Learn more →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
